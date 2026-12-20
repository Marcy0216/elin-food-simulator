import {normalizeTraceRecord} from './trace-format.mjs?v=0.9.6';
// Forecast from user-exported ElinFoodTrace records; all meal arithmetic uses engine.mjs.
import {ATTRS, MAX_MEALS, GROWTH_SAMPLE_LIMIT, attributeWithoutLink, daysBonus, eat, random, validateRuntimeTrace, i32, createGrowthIntervalRecorder} from './engine.mjs?v=0.9.6';
const minsPerDay=1440;
const mainIds=ATTRS.map(a=>a.id);
const int32=n=>Number.isInteger(n)&&n>=-2147483648&&n<=2147483647;
const guard=(ok,message)=>{if(!ok)throw Error(message)};
const traceValue=(c,id)=>attributeWithoutLink(c.attrs[id]);
const traceValues=c=>mainIds.map(id=>traceValue(c,id));
export function cleanMealName(name){return String(name??'食事').replace(/<[^>]*>/g,'').replace(/\s*\(UID:[^)]*\)/gi,'').replace(/^[\d,]+品の/,'').trim()}
export function validateForecastRecord(r){
  r=normalizeTraceRecord(r);
  guard(r?.schema==='elin.foodtrace.v1','ElinFoodTrace のJSONではありません');
  guard(r.channel==='nightly','Nightly の記録のみ対応しています');
  guard(typeof r.utc==='string'&&Number.isFinite(Date.parse(r.utc)),'記録日時が不足しています');
  for(const [name,c] of [['食事前',r.before],['食事後',r.after]]){
    guard(c&&typeof c.attrs==='object'&&int32(c.worldTime)&&int32(c.daysBonus)&&int32(c.hunger)&&c.hunger>=0&&c.hunger<=100,name+'の状態が不足・不正です');
    for(const id of mainIds)guard(c.attrs[id],name+'の主能力 '+id+' がありません');
    for(const [id,s] of Object.entries(c.attrs)){
      guard(s&&Object.keys(s).length&&['base','source','vPotential','sourcePotential','minPotential','temp','xp','maxXP'].every(k=>int32(s[k]))&&s.maxXP>0,name+'の能力 '+id+' が不正です');
    }
  }
  guard(r.food&&r.food.ele&&typeof r.food.ele==='object'&&Object.entries(r.food.ele).every(([id,n])=>/^\d+$/.test(id)&&int32(n))&&r.options,'食事の内部値・補正が不足しています');
  guard(Array.isArray(r.food.order)&&Array.isArray(r.food.validTraits),'食事特性の順序・対象が不足しています');
  guard(r.nutrition&&Array.isArray(r.nutrition.rng)&&r.nutrition.before&&r.nutrition.after,'栄養処理のトレースがありません');
  return r;
}
const orderedJson=o=>JSON.stringify(Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b)));
const traceKey=r=>JSON.stringify([r.utc,characterKey(r),r.before.worldTime,r.before.attrs,r.food.id,r.food.ele]);
const charUID=r=>r.before.uid??r.before.charaUid??r.charaUid??null;
const traceSaveKey=r=>r.saveKey??(typeof r.saveId==='string'?(r.saveCloud?'cloud_':'')+r.saveId:null);
function characterKey(r){
  const c=r.before,uid=charUID(r);
  // Older traces omit UID; separate obvious profiles, but same-profile identity cannot be proved.
  const profile=c.isPC?'PC':JSON.stringify([c.height,c.party,c.faction,c.factionOrMinion,mainIds.map(id=>c.attrs[id].source)]);
  return JSON.stringify([r.assemblySha256??r.assemblyVersion??'unknown',traceSaveKey(r),uid===null?profile:'uid:'+uid]);
}
export function groupForecastRecords(records){
  const groups=new Map(), seen=new Set();
  for(const record of records){const r=validateForecastRecord(record),key=traceKey(r);if(seen.has(key))continue;seen.add(key);const group=characterKey(r);if(!groups.has(group))groups.set(group,[]);groups.get(group).push(r)}
  return [...groups.values()].map(records=>{
    records.sort((a,b)=>Date.parse(a.utc)-Date.parse(b.utc)||a.utc.localeCompare(b.utc)||a.before.worldTime-b.before.worldTime);
    const c=records.at(-1).after,uid=charUID(records[0]),name=records[0].before.name??records[0].before.charaName??records[0].charaName,save=traceSaveKey(records[0]);
    return {records,legacy:uid===null,saveKey:save,label:(name|| (c.isPC?'PC':c.party?'仲間':c.faction?'所属NPC':'NPC'))+(uid===null?(c.height?'・身長 '+c.height+'cm':''):'・UID '+uid)+(save?'・'+save:'・セーブ不明')+'・'+cleanMealName(records.at(-1).food.name)+'（'+records.length+'件）'};
  }).sort((a,b)=>b.records.length-a.records.length);
}
function bonusRange(c,bonus){
  // Normal play range: monotonic reference curve. Avoid integer-overflow regimes.
  const max=1000000, value=d=>daysBonus({...c,days:d,daysBonus:null});
  const lower=target=>{let l=0,h=max+1;while(l<h){let m=Math.floor((l+h)/2);if(value(m)<target)l=m+1;else h=m}return l};
  const min=lower(bonus),end=lower(bonus+1)-1;
  return min<=max&&value(min)===bonus&&end>=min&&end<max?[min,end]:null;
}
function dayEstimate(records){
  const last=records.at(-1).after;
  if(last.isPC||!last.factionOrMinion)return null;
  const actual=last.days??last.daysTogether??last.c_daysWithPC;
  if(Number.isInteger(actual)&&actual>=0)return {min:actual,max:actual,value:actual,exact:true};
  // Party members are counted on daily simulation; assume uninterrupted companionship.
  if(!last.party)return null;
  let min=0,max=1000000;
  for(const r of records){const range=bonusRange(r.before,r.before.daysBonus);if(!range)return null;
    const elapsed=Math.floor(last.worldTime/minsPerDay)-Math.floor(r.before.worldTime/minsPerDay);
    min=Math.max(min,range[0]+elapsed);max=Math.min(max,range[1]+elapsed);
  }
  return min<=max?{min,max,value:Math.floor((min+max)/2),exact:false}:null;
}
export function analyzeForecastGroup(group,db){
  const records=group.records,first=records[0],last=records.at(-1),n=records.length;
  guard(n>=2,'同じキャラクターの食事記録を2件以上選択してください。');
  guard(records.every((r,i)=>!i||r.before.worldTime>=records[i-1].after.worldTime),'ゲーム内時刻が逆行しています。別セーブ・巻き戻しが混ざっていないか確認してください。');
  guard(!last.after.dead,'最終記録で死亡しているキャラクターは予測できません。');
  const elapsed=(last.after.worldTime-first.before.worldTime)/minsPerDay;
  const rate=elapsed>0?(n-1)/elapsed:null;
  const points=[{meal:0,values:traceValues(first.before)},...records.map((r,i)=>({meal:i+1,values:traceValues(r.after)}))];
  const mismatch=[],gapMeals=[];
  for(let i=0;i<n;i++){
    const r=records[i];
    try{const v=validateRuntimeTrace(r,db);if(v.mismatches.length||!v.wrapper)mismatch.push({meal:i+1,count:v.mismatches.length||1,reason:v.wrapper?.error||''})}catch(e){mismatch.push({meal:i+1,count:1,reason:e.message})}
    if(i){const prev=records[i-1].after;
      const changed=Object.keys(r.before.attrs).some(id=>{const a=r.before.attrs[id],b=prev.attrs[id];return !b||['base','source','xp','vPotential','sourcePotential','temp'].some(k=>a[k]!==b[k])})||Object.keys(prev.attrs).some(id=>!r.before.attrs[id]);
      if(changed)gapMeals.push(i+1);
    }
  }
  const foods=new Set(records.map(r=>JSON.stringify([r.food.id,orderedJson(r.food.ele),r.food.order,r.food.validTraits,orderedJson(r.options)])));
  const hunger=records.map(r=>r.before.hunger);
  return {records,first,last,elapsed,rate,points,mismatch,gapMeals,foodCount:foods.size,hungerMin:Math.min(...hunger),hungerMax:Math.max(...hunger),estimate:dayEstimate(records),legacy:group.legacy};
}
export function createTraceForecastRunner(analysis,db,{meals=100,rate=analysis.rate,days=null,seed=1,pattern='cycle'}={}){
  guard(Number.isInteger(meals)&&meals>=1&&meals<=MAX_MEALS,'追加食事回数は1～1,000,000回で指定してください');
  guard(rate===null||typeof rate==='number'&&Number.isFinite(rate)&&rate>0,'1日当たりの食事回数は0より大きい値を指定してください');
  guard(days===null||Number.isInteger(days)&&days>=0&&days<=2147483647,'直近の同行日数は0以上の整数を指定してください');
  guard(pattern==='cycle'||pattern==='last','不明な食事パターン');
  const c=structuredClone(analysis.last.after),start=structuredClone(c),baseTime=c.worldTime;
  guard(rate===null||meals/rate<=2147483647-(days??0),'予測の経過日数が範囲外です');
  const eligible=!c.isPC&&c.factionOrMinion;
  const autoDays=eligible&&days!==null;
  if(autoDays){c.days=days;c.daysBonus=null}
  const sequence=pattern==='last'?[analysis.last]:analysis.records;
  const rng=random(seed),stride=Math.ceil(meals/GROWTH_SAMPLE_LIMIT),points=[{meal:0,values:traceValues(c)}],events=new Set();
  const intervalRecorder=createGrowthIntervalRecorder(meals,traceValues(c));
  let completed=0,hungerClamps=0,firstBonus=null,firstHunger=null;
  const done=()=>completed>=meals||c.dead;
  function advance(count=1){
    for(let i=0;i<count&&!done();i++){
      const r=sequence[completed%sequence.length];
      if(rate!==null){
        const raw=baseTime+Math.round((completed+1)/rate*minsPerDay);
        c.worldTime=i32(raw);
        if(raw>2147483647||raw< -2147483648)events.add('ゲーム内時刻の32bit整数範囲を超えています。特殊な時間効果は未検証。');
        if(autoDays)c.days=days+Math.floor(raw/minsPerDay)-Math.floor(baseTime/minsPerDay);
      }
      // A recorded hunger target describes the next eating opportunity, not a decrease between meals.
      if(c.hunger>r.before.hunger)hungerClamps++;
      c.hunger=Math.max(c.hunger,r.before.hunger);
      if(completed===0){firstBonus=daysBonus(c);firstHunger=c.hunger;}
      const res=eat(r.food,c,{...r.options,channel:'nightly'},db,rng,true);
      res.events.forEach(e=>events.add(e));completed++;
      if(completed%stride===0||done())points.push({meal:completed,values:traceValues(c)});
      intervalRecorder.record(completed,done(),()=>traceValues(c));
    }
    return completed;
  }
  function result(){
    if(!done())throw Error('計算は完了していません');
    return {start,char:c,completedMeals:completed,elapsedDays:rate===null?null:completed/rate,firstBonus,lastBonus:daysBonus(c),startDays:autoDays?days:null,endDays:autoDays?c.days:null,firstHunger,hungerClamps,events:[...events],growthSeries:{stride,points},growthIntervals:{requestedMeals:meals,points:intervalRecorder.points}};
  }
  return {advance,result,get completed(){return completed},get done(){return done()},total:meals};
}
