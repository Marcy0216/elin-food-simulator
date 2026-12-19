import assert from 'node:assert/strict';
import {ATTRS,makeDB,makeAnimalFood,matchesSlot,defaultChar,eat,mix,simulate,random,parseCSV,qualityCap,curve,slotsFor,latestNightly,autoMealPolicy,expDenominator,attenuationAt100} from './engine.mjs';
import fixture from './fixture.mjs';
const db=makeDB(fixture,'demo');
const c=()=>({...defaultChar(),human:true,gourmet:3});
assert.equal(defaultChar().human,false);assert.equal(defaultChar().gourmet,0);
const food=(ele,extra={})=>({ele,origin:'other',crafted:false,...extra});
const run=(ele,options={},char=c(),extra={})=>eat(food(ele,extra),char,options,db,random(1));
assert.equal(run({10:40,2:50,70:100},{},defaultChar()).rate,0.75);
let r=run({10:40,2:50,70:100,440:100},{fresh:true,dining:true},c(),{crafted:true});
assert.equal(r.rate,0.875);assert.equal(r.fill,44);assert.equal(r.raw[70],1026);assert.equal(r.gained[70],171);assert.equal(r.temp[70],43);assert.equal(r.char.hunger,40);
assert.equal(run({10:40,70:100}, {}, {...c(),hunger:5}).fill,5);
assert.equal(run({10:40,70:100},{bless:'blessed'}).rate,0.75);
assert.equal(run({10:40,70:100},{bless:'cursed'}).rate,0.25);
assert.equal(run({10:40,70:100},{},{...c(),isPC:false}).rate,1.5);
assert.equal(run({10:40,70:100},{},{...c(),vampire:true}).satiety,4);
assert.equal(run({10:40,70:100,708:1},{},{...c(),cannibal:true}).rate,Math.fround(.65));
assert.equal(run({10:40,70:100},{decayed:true}).raw[70],-300);
assert.equal(run({10:40,70:100},{drink:true},{...c(),hunger:0}).fill,0);
assert.equal(run({10:40,70:100},{drink:true},{...c(),hunger:15}).fill,40);
assert.equal(run({10:90,70:30},{leftover:true},{...c(),hunger:20}).remaining,65);
assert.equal(qualityCap(1,10),-50);assert.equal(qualityCap(10,10),10);
const recipe=db.recipes.find(x=>x.id==='110'),meat=db.thingById._meat;
assert.equal(slotsFor(recipe,3,false).length,2);
let m=mix({recipe,slots:[meat,null],db,gourmet:3,cap:100});
assert.equal(m.nutFactor,85);assert.equal(m.ele[10],24);assert.equal(m.ele[70],30);
let rr=simulate(food({10:40,70:100,440:100}),c(),{},db,{meals:100,seed:5});assert.ok(rr.char.attrs[70].base>20);assert.equal(rr.history.length,100);
assert.deepEqual(rr,simulate(food({10:40,70:100,440:100}),c(),{},db,{meals:100,seed:5}));
assert.equal(parseCSV('id,text\r\n1,"a,b\n""c"""\r\n')[0].text,'a,b\n"c"');
console.log('19 regression assertions passed');
// Source-derived edge cases. These are synthetic, not measurements from the game.
import {effectivePotential,validateRuntimeTrace,nutritionStep,replayRandom,idiv} from './engine.mjs';
assert.equal(effectivePotential(c().attrs[70]),100);
assert.equal(idiv(-9,2),-4);
let high=c();high.attrs[70].base=1;high.attrs[70].vPotential=920;
const highFood={10:10000,70:10000,2:100};
let nt=run(highFood,{channel:'nightly',field:true},high);
assert.equal(nt.gained[70],10000);
assert.equal(nt.char.attrs[70].base,2);assert.equal(nt.char.attrs[70].xp,500);
let god=c();god.attrs[70].vPotential=999;god.attrs[70].sourcePotential=500;god.attrs[70].temp=10;
let rg=run({10:20,758:1},{},god);assert.equal(rg.char.attrs[70].vPotential,1000);assert.equal(effectivePotential(rg.char.attrs[70]),1590);assert.equal(rg.char.godCount,1);
god.godCount=10;assert.equal(run({10:20,758:1},{},god).char.attrs[70].vPotential,999);
let sister=c();sister.littleCount=29;assert.equal(run({10:20,1229:1},{},sister).char.attrs[70].vPotential,21);
let swimmer=c();swimmer.attrs[200].base=20;swimmer.attrs[200].canGainExp=true;let rs=run({10:40,200:100},{},swimmer);
assert.equal(rs.calls.find(x=>x.kind==='exp').id,200);
assert.equal(rs.calls.find(x=>x.chain===true).id,71);
let od=c();od.attrs[70].xp=950;
let ra=run({10:40,70:100,440:100},{},od,{order:[70,440]});
let rb=run({10:40,70:100,440:100},{},od,{order:[440,70]});
assert.notEqual(ra.char.attrs[70].temp,rb.char.attrs[70].temp);
assert.equal(run({10:40,70:100},{},{...c(),hunger:59}).fill,40);
assert.equal(run({10:40,70:100},{},{...c(),hunger:60}).fill,44);
assert.equal(run({10:40,70:100},{decayed:true},{...c(),iron:true}).raw[70],586);
let before=c(), tf=food({10:40,70:100,440:100,700:100},{order:[440,70,700,10]});
let core=nutritionStep(tf,before,{rate:0.5,fill:44,channel:'nightly',replay:true},db,random(1));
const trace={schema:'elin.foodtrace.v1',channel:'nightly',versionVerified:false,nutrition:{food:tf,before,after:core.char,rate:.5,fill:44,decayed:false,rng:core.rolls,calls:core.calls}};
let replay=validateRuntimeTrace(trace,db);assert.equal(replay.mismatches.length,0);assert.equal(replay.complete,false);
// Rarity and purity are non-food-effect elements, even when present in a real meal.
let metaTrace=structuredClone(trace);Object.assign(metaTrace.nutrition.food.ele,{751:-10,759:3});
let metaReplay=validateRuntimeTrace(metaTrace,db);
assert.equal(metaReplay.mismatches.length,0);
assert.ok(!metaReplay.result.events.some(x=>x.includes('未知Element')));
let broken=structuredClone(trace);broken.nutrition.after.attrs[70].xp++;assert.equal(validateRuntimeTrace(broken,db).mismatches[0].key,'xp');
assert.throws(()=>replayRandom([{kind:'float',arg:2,result:0.5}]).float('test'),/乱数トレース不一致/);
assert.throws(()=>validateRuntimeTrace({...trace,channel:'stable'},db),/未知のゲーム版/);
const candidate=(version,channel,slug,releaseDate='2026-12-19')=>({version,channel,slug,releaseDate});
let archive=[candidate('EA 23.9','nightly','EA-23.9'),candidate('EA 23.365 Patch 2','nightly','EA-23.365-patch-2'),candidate('EA 23.999','stable','EA-23.999'),candidate('EA 23.365','nightly','EA-23.365'),candidate('EA 23.365 Patch 10','nightly','EA-23.365-patch-10')];
assert.equal(latestNightly(archive).slug,'EA-23.365-patch-10');
assert.equal(latestNightly(archive.reverse()).slug,'EA-23.365-patch-10');
assert.throws(()=>latestNightly(archive.filter(x=>x.channel==='stable')),/Nightly/);
console.log('Nightly cap, latest archive selection, raw potential, skill parent, processing order, and trace replay tests passed.');

// Automatic eating and level-dependent XP attenuation from Nightly methods.
let levelUpChar=c();levelUpChar.attrs[70].xp=999;
let automaticFood=food({10:100,70:100});
const automatic=simulate(automaticFood,levelUpChar,{},db,{meals:3,seed:1});
assert.equal(automatic.autoMeal.threshold,66);
assert.deepEqual(automatic.history.map(x=>x.hungerBefore),[66,66,66]);
assert.deepEqual(automatic.history.map(x=>x.fill),Array(3).fill(Math.fround(66*Math.fround(1.1))));
assert.deepEqual(automatic.history.map(x=>x.raw[70]),[968,968,968]);
assert.deepEqual(automatic.history.map(x=>x.calls.find(y=>y.id===70).denominator),[600,625,625]);
assert.deepEqual(automatic.history.map(x=>x.gained[70]),[162,155,155]);
assert.deepEqual(automatic.history.map(x=>x.char.attrs[70].base),[21,21,21]);
assert.equal(expDenominator({...levelUpChar.attrs[70],source:5}),725);
assert.equal(attenuationAt100(levelUpChar.attrs[70]),Math.fround(100/600));
// Two traits adding XP to the same attribute in one meal must also see the updated base.
let cha=c();cha.attrs[77].xp=999;
let chaGrowth=simulate(food({10:100,77:100,700:100},{order:[77,700,10]}),cha,{},db,{meals:1,seed:1});
assert.deepEqual(chaGrowth.history[0].calls.filter(x=>x.kind==='exp'&&x.id===77).map(x=>x.denominator),[600,625]);
const party={...c(),isPC:false,party:true,faction:true};
const resident={...c(),isPC:false,party:false,faction:true};
const outsider={...c(),isPC:false,party:false,faction:false};
assert.equal(autoMealPolicy(party).threshold,60);
assert.equal(autoMealPolicy(party,'region').threshold,66);
const partyAuto=simulate(automaticFood,party,{},db,{meals:2});
assert.deepEqual(partyAuto.history.map(x=>x.hungerBefore),[60,60]);
assert.equal(partyAuto.history[0].fill,66);
const partyRegion=simulate(automaticFood,party,{},db,{meals:2,autoMode:'region'});
assert.deepEqual(partyRegion.history.map(x=>x.hungerBefore),[66,66]);
assert.equal(autoMealPolicy(party,'idle').threshold,60);
assert.equal(autoMealPolicy(party,'idle').chance,.1);
assert.equal(autoMealPolicy(resident).threshold,60);
assert.equal(autoMealPolicy(outsider).chance,.01);
assert.equal(autoMealPolicy(resident,'branch').threshold,60);
assert.throws(()=>autoMealPolicy(outsider,'region'),/パーティ/);
let local=simulate(automaticFood,resident,{},db,{meals:2});
assert.deepEqual(local.history.map(x=>x.hungerBefore),[60,60]);
assert.equal(local.history[0].fill,66);
console.log('Auto eating thresholds (66/60), repeated level scaling (600→625), and same-meal trait scaling verified.');

// Animal-origin food: separate source and generated base; SetBase overwrites
// previous generated attribute, material nutrition is added to source value.
const chickenMeat=db.thingById['animal:_meat:chicken'], dragonMeat=db.thingById['animal:_meat:dragon'];
assert.deepEqual(chickenMeat.ele,{10:18,70:46,71:18});
assert.deepEqual(dragonMeat.ele,{10:18,70:142,71:56});
const egg=db.thingById['animal:_egg:chicken'],fert=db.thingById['animal:egg_fertilized:chicken'];
assert.deepEqual(egg.ele,{10:11,70:16,72:12,444:58});
assert.equal(fert.ele[444]-egg.ele[444],20);
assert.equal(db.thingById['animal:_meat:putty_forest'].ele[700],60);
assert.equal(db.thingById['animal:_meat:zombie'].ele[709],1);
assert.equal(db.thingById['animal:_meat:zombie'].ele[73],-20);
assert.equal(db.thingById['animal:_meat:littleOne'].ele[1229],1);
assert.equal(db.thingById['animal:_egg:littleOne'].ele[1229],undefined);
assert.equal(db.thingById['animal:meat_marble:mammoth'].ele[440],80);
assert.equal(db.thingById['animal:_meat:cat'].ele[701],-1);
assert.equal(makeAnimalFood(db,'_meat','dragon',{level:90,rarity:2}).ele[2],95);
assert.equal(makeAnimalFood(db,'_meat','littleOne',{pcFaction:true,rarity:4}).ele[2],undefined);
assert.equal(matchesSlot(chickenMeat,{id:'_meat',cat:false,alternates:[]},db),true);
assert.equal(db.thingById['animal:_meat:bubble_pudding'],undefined);
assert.ok(db.thingById['animal:milk_custard:bubble_pudding']);
console.log('Animal origin generation, material, normal/fertilized egg, inherited traits, quality and slot matching verified.');

// Batch execution and compact history must consume exactly the same RNG and
// produce the same character, totals, first/last details as full history.
import {createSimulationRunner,MAX_MEALS,FULL_HISTORY_LIMIT} from './engine.mjs';
assert.equal(MAX_MEALS,1000000);
for(const [meal,char,opt,minutes] of [
 [food({10:80,2:50,70:600,440:100,76:500}),c(),{},5],
 [food({10:72,70:300,444:220,700:60,708:1},{order:[708,700,444,70,10]}),{...c(),human:true}, {fresh:true}, 100],
 [food({10:49,72:150,74:220,444:40}),c(),{decayed:true},10],
 [food({10:40,70:200,440:70,758:1,1229:1}),c(),{},3],
 [food({10:50,70:150,440:70}),{...c(),isPC:false,party:true},{},9],
]){
 const cfg={meals:513,seed:5,minutes};
 const full=simulate(meal,char,opt,db,{...cfg,retainHistory:true});
 const runner=createSimulationRunner(meal,char,opt,db,{...cfg,retainHistory:false});
 assert.throws(()=>runner.result(),/完了していません/);
 while(!runner.done)runner.advance(17);
 const compact=runner.result();
 assert.equal(compact.completedMeals,513);
 assert.deepEqual(compact.char,full.char);
 assert.deepEqual(compact.totals,full.totals);
 assert.deepEqual(compact.totalGained,full.totalGained);
 assert.deepEqual(compact.events,full.events);
 assert.deepEqual(compact.history,[full.history[0],full.history.at(-1)]);
 assert.equal(compact.historyMode,'first-last');
}
assert.throws(()=>createSimulationRunner(food({10:40}),c(),{},db,{meals:MAX_MEALS+1}),/食事回数/);
const compactLimit=simulate(food({10:40,70:100,440:100}),c(),{},db,{meals:FULL_HISTORY_LIMIT+1});
assert.equal(compactLimit.completedMeals,FULL_HISTORY_LIMIT+1);
assert.equal(compactLimit.history.length,2);
console.log('Batch, compact/full equivalence, 1 million cap, compact history threshold verified.');

// FoodEffect.Proc validFill is capped by hunger before its 1.1 multiplier.
// Satiety is based on the adjusted nutrition, independently of validFill.
const fillCase=run({10:100,70:100},{},{...defaultChar(),hunger:66});
assert.equal(fillCase.fill,Math.fround(66*Math.fround(1.1)));
assert.equal(fillCase.satiety,100);
assert.equal(fillCase.char.hunger,0);
assert.equal(fillCase.trace.find(x=>x.kind==='fillMultiplier').value,1.1);
assert.equal(run({10:100,70:100},{field:true},{...defaultChar(),hunger:66}).fill,110);
assert.equal(run({10:72,70:100},{},{...defaultChar(),hunger:60}).fill,66);
assert.equal(run({10:72,70:100},{},{...defaultChar(),hunger:61}).fill,Math.fround(61*Math.fround(1.1)));
assert.equal(run({10:49,70:100},{decayed:true},{...defaultChar(),hunger:66,iron:true}).fill,Math.fround(49*Math.fround(1.1)));
assert.equal(run({10:49,70:100},{decayed:true},{...defaultChar(),hunger:66,iron:false}).fill,Math.fround(24*Math.fround(1.1)));
console.log('Effective nutrition cap, separate satiety, iron-stomach and fill-multiplier trace verified.');

// Audit regressions: exact day boundaries, membership and manual override.
import {daysBonus,growingAttributes,GROWTH_SAMPLE_LIMIT,createGrowthIntervalRecorder,growthIntervalDeltas} from './engine.mjs';
for(const [days,want] of [[0,100],[99,100],[100,103],[199,103],[200,106],[1000,130],[3300,199],[5000,230],[10000,276]])assert.equal(daysBonus({...c(),days}),want);
assert.equal(daysBonus({...c(),days:10000,factionOrMinion:false}),100);
assert.equal(daysBonus({...c(),days:10000,daysBonus:150}),150);
const day0=run({10:40,70:100},{},{...c(),days:0});
const day1=run({10:40,70:100},{},{...c(),days:1000});
assert.ok(day1.calls[0].beforeRounding>day0.calls[0].beforeRounding);
const graphCase=simulate(food({10:100,70:10000,71:-100}),c(),{},db,{meals:501,seed:1});
assert.deepEqual(growingAttributes(graphCase.growthSeries).map(a=>a.id),[70]);
assert.equal(graphCase.growthSeries.points[0].meal,0);
for(const p of graphCase.growthSeries.points){
 const state=p.meal===0?c():graphCase.history[p.meal-1].char;
 assert.deepEqual(p.values,ATTRS.map(a=>state.attrs[a.id].base));
}
const graphCompact=simulate(food({10:100,70:10000,71:-100}),c(),{},db,{meals:501,seed:1,retainHistory:false});
assert.deepEqual(graphCompact.growthSeries,graphCase.growthSeries);
// N/10 intervals use exact states even when a checkpoint is not in the stride-based growth plot.
assert.deepEqual(graphCompact.growthIntervals,graphCase.growthIntervals);
assert.deepEqual(graphCase.growthIntervals.points.map(p=>p.meal),[0,50,100,150,200,250,300,350,400,450,501]);
for(const p of graphCase.growthIntervals.points){
 const state=p.meal===0?c():graphCase.history[p.meal-1].char;
 assert.deepEqual(p.values,ATTRS.map(a=>state.attrs[a.id].base));
}
const offStride=simulate(food({10:100,70:10000}),c(),{},db,{meals:503,seed:1});
assert.ok(offStride.growthIntervals.points.some(p=>!offStride.growthSeries.points.some(q=>p.meal===q.meal)));
for(const p of offStride.growthIntervals.points){const state=p.meal===0?c():offStride.history[p.meal-1].char;assert.deepEqual(p.values,ATTRS.map(a=>state.attrs[a.id].base));}
const changes=growthIntervalDeltas(graphCase.growthIntervals);
assert.equal(changes.length,10);
assert.deepEqual(ATTRS.map((a,i)=>changes.reduce((sum,p)=>sum+p.values[i],0)),ATTRS.map(a=>graphCase.char.attrs[a.id].base-c().attrs[a.id].base));
for(const meals of [1,3,9,10,11,103,201610,1000000]){
 const intervalRecorder=createGrowthIntervalRecorder(meals,[0]);let reads=0;
 for(let m=1;m<=meals;m++)intervalRecorder.record(m,m===meals,()=>{reads++;return [m]});
 assert.equal(reads,Math.min(10,meals));
 assert.equal(intervalRecorder.points.at(-1).meal,meals);
 assert.deepEqual(intervalRecorder.points.map(p=>p.meal),Array.from({length:Math.min(10,meals)+1},(_,i)=>Math.floor(i*meals/Math.min(10,meals))));
}
const partial=createGrowthIntervalRecorder(100,[0]);
for(let m=1;m<=24;m++)partial.record(m,m===24,()=>[m]);
assert.deepEqual(partial.points.map(p=>p.meal),[0,10,20,24]);
assert.deepEqual(growthIntervalDeltas(partial).map(p=>p.values[0]),[10,10,4]);
console.log('Exact ten-interval growth: full/compact, boundaries not on sampled points, 1/3/9/11/103/201610/1000000 meals, early stop and total verified.');

assert.equal(growingAttributes(simulate(food({10:40}),c(),{},db,{meals:1}).growthSeries).length,0);
assert.ok(compactLimit.growthSeries.points.length<=GROWTH_SAMPLE_LIMIT+1);
assert.equal(compactLimit.growthSeries.points.at(-1).meal,FULL_HISTORY_LIMIT+1);
const blood=food({10:100,70:2,709:1},{id:'bloodsample'});
const bloodResult=eat(blood,c(),{decayed:true},db,random(1));
assert.deepEqual(bloodResult.char.attrs,c().attrs);
assert.equal(bloodResult.fill,0);
assert.deepEqual(bloodResult.calls,[]);
const brokenVerified=structuredClone(broken);brokenVerified.versionVerified=true;
assert.equal(validateRuntimeTrace(brokenVerified,db).complete,false);
console.log('Audit regressions: day bonus, sampled graph exact checkpoints, positive-growth filtering, bloodsample and false-positive completeness.');
const roastedIngredient={...meat,ele:{10:20,762:-20}};
assert.equal(mix({recipe:{...recipe,ele:{},bonus:{}},slots:[roastedIngredient],db}).ele[10],25);
assert.equal(mix({recipe:{...recipe,ele:{},bonus:{}},slots:[{...roastedIngredient,ele:{10:20,762:20}}],db}).ele[10],29);
// Ordinary source food gets material nutrition exactly once; animal regeneration replaces material.
assert.equal(db.thingById._meat.ele[10],18);
assert.equal(db.thingById.carrot.ele[10],11);
assert.equal(makeAnimalFood(db,'_meat','chicken').ele[10],18);
// MixIngredients compares to product.vBase, not combined vBase + vSource.
const sourceTraitRecipe={...recipe,ele:{762:20},bonus:{}};
const weakNegative=mix({recipe:sourceTraitRecipe,slots:[{...meat,ele:{10:20,762:-10}}],db});
assert.equal(weakNegative.ele[762],undefined);
const strongNegative=mix({recipe:sourceTraitRecipe,slots:[{...meat,ele:{10:20,762:-30}}],db});
assert.equal(strongNegative.ele[762],-30);
console.log('Source material and vBase-vSource mixing boundaries verified.');

// Dynamic together-days: start and last meal use exact endpoints, integer day
// interpolation between them, same RNG and states with compact execution.
const dayChar={...defaultChar(),isPC:false,party:true,faction:true,factionOrMinion:true,days:119,daysBonus:null};
const dayCfg={meals:25,seed:3,autoMode:'idle',daysIncrease:169};
const dayFood=food({10:72,70:127,441:60,75:50});
const dayRun=simulate(dayFood,dayChar,{},db,dayCfg);
assert.equal(dayRun.history[0].char.days,119);
assert.equal(dayRun.history.at(-1).char.days,288);
assert.equal(daysBonus(dayRun.history[11].char),103);
assert.equal(daysBonus(dayRun.history[12].char),106);
assert.deepEqual(dayRun.history.map(r=>r.char.days),Array.from({length:25},(_,i)=>119+Math.floor(i*169/24)));
assert.equal(dayRun.char.days,288);
assert.deepEqual(simulate(dayFood,dayChar,{},db,{...dayCfg,retainHistory:false}).char,dayRun.char);
const manualDayRun=simulate(dayFood,{...dayChar,daysBonus:103},{},db,dayCfg);
assert.equal(daysBonus(manualDayRun.char),103);
const singleDayRun=simulate(dayFood,dayChar,{},db,{...dayCfg,meals:1});assert.equal(singleDayRun.char.days,119);
assert.equal(simulate(dayFood,{...dayChar,isPC:true},{},db,{...dayCfg,autoMode:'region'}).char.days,119);
assert.throws(()=>simulate(dayFood,dayChar,{},db,{...dayCfg,daysIncrease:-1}),/範囲外/);
console.log('Dynamic day bonus: observed 103→106% transition, initial/final days, manual override and compact equivalence verified.');

// Meals/day: the first meal is immediate, the Nth occurs (N-1)/rate days later.
// Decimal frequencies, day boundaries, scope, override and compact mode.
const rateCfg={...dayCfg,daysIncrease:0,mealsPerDay:0.142};
const rateRun=simulate(dayFood,dayChar,{},db,rateCfg);
assert.equal(rateRun.char.days,288);
assert.equal(rateRun.history[0].char.days,119);
assert.equal(daysBonus(rateRun.history[11].char),103);
assert.equal(daysBonus(rateRun.history[12].char),106);
assert.deepEqual(rateRun.history.map(r=>r.char.days),Array.from({length:25},(_,i)=>119+Math.floor(i/0.142)));
assert.deepEqual(simulate(dayFood,dayChar,{},db,{...rateCfg,retainHistory:false}).char,rateRun.char);
assert.equal(rateRun.elapsedDays,24/0.142);
const half=simulate(dayFood,dayChar,{},db,{...rateCfg,meals:4,mealsPerDay:2});
assert.deepEqual(half.history.map(r=>r.char.days),[119,119,120,120]);
assert.equal(half.elapsedDays,1.5);
assert.equal(simulate(dayFood,dayChar,{},db,{...rateCfg,meals:8,mealsPerDay:0.07}).char.days,219);
assert.equal(simulate(dayFood,dayChar,{},db,{...rateCfg,meals:1}).elapsedDays,0);
assert.equal(simulate(dayFood,{...dayChar,isPC:true},{},db,{...rateCfg,autoMode:'region'}).char.days,119);
assert.equal(simulate(dayFood,{...dayChar,faction:false,factionOrMinion:false,party:false},{},db,{...rateCfg,autoMode:'idle'}).char.days,119);
assert.equal(daysBonus(simulate(dayFood,{...dayChar,daysBonus:103},{},db,rateCfg).char),103);
assert.equal(simulate(dayFood,dayChar,{},db,{...rateCfg,mealsPerDay:null}).elapsedDays,null);
for(const mealsPerDay of [0,-1,Infinity,NaN])assert.throws(()=>simulate(dayFood,dayChar,{},db,{...rateCfg,mealsPerDay}),/0より大きい/);
assert.throws(()=>simulate(dayFood,dayChar,{},db,{...rateCfg,mealsPerDay:1e-10}),/範囲外/);
console.log('Meals/day: exact decimal day boundaries, fractional rates, elapsed time, scope and compact mode verified.');
