import assert from 'node:assert/strict';
import {ATTRS,makeDB,defaultChar,nutritionStep,eat,random,daysBonus,attributeWithoutLink} from './engine.mjs';
import {groupForecastRecords,analyzeForecastGroup,createTraceForecastRunner,validateForecastRecord} from './trace-model.mjs';
import fixture from './fixture.mjs';
const db=makeDB(fixture,'test');
// Synthetic traces are regenerated from a coherent sequence; no game/user files are shipped.
export function syntheticRecords(n=25,{uid=12,height=190,initialDays=119,startTime=180000,step=7200}={}){
  let c={...defaultChar(),isPC:false,party:true,factionOrMinion:true,uid,height,weight:70,daysBonus:null,dead:false};
  c.attrs[70].source=5;c.attrs[70].base=15;
  const food={id:'synthetic',name:'テスト食',origin:'dish',crafted:false,ele:{10:72,70:100,440:30,2:30},order:[10,70,440,2],validTraits:[70,440,2],showFoodEnc:true};
  const options={fresh:false,dining:false,pcGourmet:0,decayed:false,bless:'normal',field:false,leftover:false,drink:false};
  return Array.from({length:n},(_,i)=>{
    const worldTime=startTime+i*step;
    c.worldTime=worldTime;c.hunger=60+(i%4===0?1:0);
    c.days=initialDays+Math.floor(worldTime/1440)-Math.floor(startTime/1440);
    c.daysBonus=null;c.daysBonus=daysBonus(c);
    const before=structuredClone(c);delete before.days; // Legacy logs contain bonus, not actual days.
    const outer=eat(food,before,{...options,replay:true},db,random(10+i));
    const inner=nutritionStep(food,before,{rate:outer.rate,fill:outer.fill,replay:true},db,random(10+i));
    const after=outer.char;
    c=structuredClone(after);
    return {schema:'elin.foodtrace.v1',channel:'nightly',utc:new Date(Date.UTC(2026,11,19,0,i)).toISOString(),assemblySha256:'synthetic',versionVerified:false,before,food,options,after,nutrition:{food,before,after:inner.char,rate:outer.rate,fill:outer.fill,decayed:false,rng:inner.rolls,calls:inner.calls}};
  });
}
const records=syntheticRecords();
const groups=groupForecastRecords([...records.slice().reverse(),records[0],...syntheticRecords(3,{uid:99,height:210})]);
assert.deepEqual(groups.map(g=>g.records.length),[25,3]);assert.equal(groups[0].legacy,false);
const a=analyzeForecastGroup(groups[0],db);
assert.equal(a.records.length,25);assert.equal(a.rate,0.2);assert.equal(a.elapsed,120);assert.equal(a.mismatch.length,0);assert.equal(a.gapMeals.length,0);
assert.ok(a.estimate.min<=239&&a.estimate.max>=239);
const runner=createTraceForecastRunner(a,db,{meals:100,rate:0.2,days:239,seed:3});
runner.advance(100);const r=runner.result();
assert.deepEqual(r.start,a.last.after);
assert.equal(r.elapsedDays,500);assert.equal(r.endDays,739);
assert.equal(r.growthSeries.points[0].values[0],attributeWithoutLink(a.last.after.attrs[70]));
assert.ok(r.char.attrs[70].base>r.start.attrs[70].base);
assert.equal(r.growthSeries.points.at(-1).meal,100);
assert.ok(r.lastBonus>r.start.daysBonus);
const batched=createTraceForecastRunner(a,db,{meals:100,rate:0.2,days:239,seed:3});while(!batched.done)batched.advance(7);
assert.deepEqual(batched.result(),r);
const longForecast=createTraceForecastRunner(a,db,{meals:503,rate:0.2,days:239,seed:3});longForecast.advance(503);
const exact=longForecast.result().growthIntervals;
assert.equal(exact.points.length,11);assert.equal(exact.points.at(-1).meal,503);
for(const p of exact.points.slice(1)){
 const prefix=createTraceForecastRunner(a,db,{meals:p.meal,rate:0.2,days:239,seed:3});prefix.advance(p.meal);
 assert.deepEqual(p.values,ATTRS.map(attr=>attributeWithoutLink(prefix.result().char.attrs[attr.id])));
}
console.log('Forecast: exact per-interval states and prediction-only boundaries verified.');

const fixed=createTraceForecastRunner(a,db,{meals:1,days:null,rate:null});fixed.advance(1);assert.equal(fixed.result().lastBonus,a.last.after.daysBonus);assert.equal(fixed.result().elapsedDays,null);
assert.throws(()=>createTraceForecastRunner(a,db,{rate:0}),/0より大きい/);
assert.throws(()=>createTraceForecastRunner(a,db,{meals:1000001}),/1,000,000/);
assert.throws(()=>validateForecastRecord({...records[0],channel:'stable'}),/Nightly/);
const gap=structuredClone(records);gap[1].before.attrs[71].xp++;const ag=analyzeForecastGroup({records:gap,legacy:false},db);assert.ok(ag.gapMeals.includes(2));
const rolled=structuredClone(records);rolled[2].before.worldTime=0;assert.throws(()=>analyzeForecastGroup({records:rolled},db),/逆行/);
let old=structuredClone(records);for(const x of old){delete x.before.uid;delete x.after.uid}assert.equal(groupForecastRecords(old)[0].legacy,true);
console.log('Trace forecast: chronological grouping/deduplication, measured frequency, day range, last state, combined base, replay, batching and validation verified.');

// The organized format is only a serialization boundary. Every value remains
// available to the unchanged engine, including different inner/outer hunger.
const {packTraceRecord,normalizeTraceRecord}=await import('./trace-format.mjs');
const withSave=records.map(r=>({...r,saveId:'world_2',saveKey:'world_2',saveCloud:false,charaUid:12,charaName:'テスト',traceModVersion:'0.6.0'}));
const packed=withSave.map(packTraceRecord);
for(let i=0;i<packed.length;i++)assert.deepEqual(normalizeTraceRecord(JSON.parse(JSON.stringify(packed[i]))),withSave[i]);
const mixed=groupForecastRecords([withSave[0],...packed,...packed.map(r=>({...r,save:{...r.save,saveId:'world_3',saveKey:'world_3'}}))]);
assert.equal(mixed.length,2);assert.deepEqual(mixed.map(g=>g.records.length),[25,25]);
assert.equal(mixed[0].records[0].schema,'elin.foodtrace.v1');
const v2Analysis=analyzeForecastGroup(mixed.find(g=>g.saveKey==='world_2'),db);
const v2Runner=createTraceForecastRunner(v2Analysis,db,{meals:100,rate:0.2,days:239,seed:3});
v2Runner.advance(100);assert.deepEqual(v2Runner.result(),r);
const special=structuredClone(withSave[0]);
special.before.extraTest={x:null};
special.nutrition.innerOnly='evidence';
special.topExtra=[0,false,null];
special.mealInterval={complete:true,reason:'ok',sessionId:'test',previousLog:'a.json',startHunger:0,endHunger:60,normalTurns:120,forcedTurns:30,normal:{turns:120},forced:{turns:30},startSettings:{fps:144},endSettings:{fps:null},startWorldTime:12000,endWorldTime:13000,extraTest:{raw:true}};
assert.deepEqual(normalizeTraceRecord(packTraceRecord(special)),special);
const nutritionOnly=structuredClone(special);
for(const k of ['before','after','food','options'])delete nutritionOnly[k];
assert.deepEqual(normalizeTraceRecord(packTraceRecord(nutritionOnly)),nutritionOnly);
assert.throws(()=>normalizeTraceRecord({...packed[0],before:{...packed[0].before,clock:1}}),/clock/);
assert.throws(()=>normalizeTraceRecord({...packed[0],extra:{schema:'wrong'}}),/重複/);
assert.throws(()=>validateForecastRecord({...packed[0],source:{...packed[0].source,channel:'stable'}}),/Nightly/);
console.log('Grouped JSON v2: lossless round-trip, old/new mixed imports, save isolation, standalone nutrition, extra fields, and identical forecast verified.');
