// ElinFoodTrace v2: a lossless, grouped layout for humans.
// The calculation engine continues to use the original, flat runtime record.
const traceOwn = (o,k) => Object.hasOwn(o,k);
const traceObject = o => o!==null && typeof o==='object' && !Array.isArray(o);
const TRACE_STATE_LAYOUT = [
  ['identity',['uid','name']],
  ['clock',['worldTime','days','daysBonus']],
  ['attributes',['attrs','attrOrder']],
  ['status',['isPC','party','faction','factionOrMinion','agent','human','dead']],
  ['foodTraits',['slowFood','heavy','light','north','iron','cannibal','vampire','anorexia']],
  ['special',['godCount','littleCount','cannibalUntil','height','weight','fixedWeight','mutant']]
];
const TRACE_INTERVAL_LAYOUT = [
  ['time',['startWorldTime','endWorldTime','elapsedGameMinutes','elapsedGameDays','elapsedRealSeconds']],
  ['turns',['startTurn','endTurn','turnDelta','normalTurns','forcedTurns','otherTurns','totalTurns','normalRegionTurns','normalLocalTurns']],
  ['hunger',['startHunger','endHunger','netHungerIncrease','trackedNetHungerIncrease','unaccountedNetHunger','hungerAccountingMatches','expectedHungerFromTurns','netHungerPerDay']],
  ['breakdown',['normal','forced','other']],
  ['settings',['startSettings','endSettings']]
];
const TRACE_SOURCE_KEYS=['channel','versionVerified','assemblySha256','assemblyVersion','traceModVersion'];
const TRACE_SAVE_KEYS=['saveId','saveKey','saveCloud'];
const TRACE_CHARACTER_KEYS=['charaUid','charaName'];
const TRACE_NUTRITION_KEYS=['rate','fill','decayed','food','before','after','calls','rng'];
const TRACE_INTERVAL_HEADER=['complete','reason','sessionId','previousLog','previousMealUtc'];
const TRACE_ROOT_KEYS=['schema','utc',...TRACE_CHARACTER_KEYS,...TRACE_SAVE_KEYS,'food','options','before','after','nutrition','mealInterval',...TRACE_SOURCE_KEYS];
const tracePick=(o,keys)=>Object.fromEntries(keys.filter(k=>traceOwn(o,k)).map(k=>[k,o[k]]));
const traceRest=(o,keys)=>Object.fromEntries(Object.entries(o).filter(([k])=>!keys.includes(k)));
const traceMaybeExtra=(o,keys)=>{const extra=traceRest(o,keys);return Object.keys(extra).length?{extra}:{}};
function traceGroup(o,first,layout){
  if(!traceObject(o))throw Error('トレースの状態が不正です');
  const out=tracePick(o,first);
  for(const [group,keys] of layout){const section=tracePick(o,keys);if(Object.keys(section).length)out[group]=section}
  return {...out,...traceMaybeExtra(o,[...first,...layout.flatMap(([,keys])=>keys)])};
}
function traceReadGroup(o,first,layout){
  if(!traceObject(o))throw Error('v2トレースの状態が不正です');
  const entries=Object.entries(tracePick(o,first));
  for(const [group,keys] of layout){
    if(!traceOwn(o,group))continue;
    if(!traceObject(o[group]))throw Error('v2トレースの '+group+' が不正です');
    for(const [k,v] of Object.entries(o[group])){if(!keys.includes(k))throw Error('v2トレースの未知の項目: '+group+'.'+k);entries.push([k,v])}
  }
  if(traceOwn(o,'extra')){
    if(!traceObject(o.extra))throw Error('v2トレースの extra が不正です');
    const known=new Set([...first,...layout.flatMap(([,keys])=>keys)]);
    for(const [k,v] of Object.entries(o.extra)){if(known.has(k))throw Error('v2トレースの重複項目: '+k);entries.push([k,v])}
  }
  const groups=new Set([...first,...layout.map(([key])=>key),'extra']);
  for(const key of Object.keys(o))if(!groups.has(key))throw Error('v2トレースの未知の状態項目: '+key);
  return Object.fromEntries(entries);
}
function traceReadFields(o,keys,label){
  if(!traceObject(o))throw Error('v2トレースの '+label+' が不正です');
  for(const k of Object.keys(o))if(!keys.includes(k))throw Error('v2トレースの未知の項目: '+label+'.'+k);
  return Object.entries(o);
}
const tracePackState = c => traceGroup(c,['hunger'],TRACE_STATE_LAYOUT);
const traceUnpackState = c => traceReadGroup(c,['hunger'],TRACE_STATE_LAYOUT);
const tracePackInterval = m => traceGroup(m,TRACE_INTERVAL_HEADER,TRACE_INTERVAL_LAYOUT);
const traceUnpackInterval = m => traceReadGroup(m,TRACE_INTERVAL_HEADER,TRACE_INTERVAL_LAYOUT);

// Reference encoder used for lossless parity tests and converting v1 samples.
// The MOD uses the same layout; no arithmetic is applied to recorded values.
export function packTraceRecord(r){
  if(r?.schema!=='elin.foodtrace.v1')throw Error('v1トレースが必要です');
  const out={schema:'elin.foodtrace.v2',...tracePick(r,['utc'])};
  for(const [group,keys] of [['character',TRACE_CHARACTER_KEYS],['save',TRACE_SAVE_KEYS]]){
    const values=tracePick(r,keys);if(Object.keys(values).length)out[group]=values;
  }
  Object.assign(out,tracePick(r,['food','options']));
  for(const k of ['before','after'])if(traceOwn(r,k))out[k]=tracePackState(r[k]);
  if(traceOwn(r,'nutrition')){
    const n=r.nutrition,p=tracePick(n,['rate','fill','decayed','food']);
    for(const k of ['before','after'])if(traceOwn(n,k))p[k]=tracePackState(n[k]);
    Object.assign(p,tracePick(n,['calls','rng']),traceMaybeExtra(n,TRACE_NUTRITION_KEYS));out.nutrition=p;
  }
  if(traceOwn(r,'mealInterval'))out.mealInterval=tracePackInterval(r.mealInterval);
  const source=tracePick(r,TRACE_SOURCE_KEYS);if(Object.keys(source).length)out.source=source;
  Object.assign(out,traceMaybeExtra(r,TRACE_ROOT_KEYS));
  return out;
}
export function normalizeTraceRecord(r){
  if(r?.schema==='elin.foodtrace.v1')return r;
  if(r?.schema!=='elin.foodtrace.v2')throw Error('ElinFoodTrace のJSONではありません');
  const entries=[['schema','elin.foodtrace.v1'],...Object.entries(tracePick(r,['utc']))];
  for(const [group,keys] of [['character',TRACE_CHARACTER_KEYS],['save',TRACE_SAVE_KEYS],['source',TRACE_SOURCE_KEYS]]){
    if(traceOwn(r,group))entries.push(...traceReadFields(r[group],keys,group));
  }
  entries.push(...Object.entries(tracePick(r,['food','options'])));
  for(const k of ['before','after'])if(traceOwn(r,k))entries.push([k,traceUnpackState(r[k])]);
  if(traceOwn(r,'nutrition')){
    const n=r.nutrition;
    if(!traceObject(n))throw Error('v2トレースの nutrition が不正です');
    const p=Object.entries(tracePick(n,['rate','fill','decayed','food','calls','rng']));
    for(const k of ['before','after'])if(traceOwn(n,k))p.push([k,traceUnpackState(n[k])]);
    if(traceOwn(n,'extra')){
      if(!traceObject(n.extra))throw Error('v2トレースの nutrition.extra が不正です');
      for(const [k,v] of Object.entries(n.extra)){if(TRACE_NUTRITION_KEYS.includes(k))throw Error('v2トレースの重複項目: nutrition.'+k);p.push([k,v])}
    }
    for(const k of Object.keys(n))if(k!=='extra'&&!TRACE_NUTRITION_KEYS.includes(k))throw Error('v2トレースの未知の項目: nutrition.'+k);
    entries.push(['nutrition',Object.fromEntries(p)]);
  }
  if(traceOwn(r,'mealInterval'))entries.push(['mealInterval',traceUnpackInterval(r.mealInterval)]);
  if(traceOwn(r,'extra')){
    if(!traceObject(r.extra))throw Error('v2トレースの extra が不正です');
    for(const [k,v] of Object.entries(r.extra)){if(TRACE_ROOT_KEYS.includes(k))throw Error('v2トレースの重複項目: '+k);entries.push([k,v])}
  }
  const allowed=['schema','utc','character','save','source','food','options','before','after','nutrition','mealInterval','extra'];
  for(const k of Object.keys(r))if(!allowed.includes(k))throw Error('v2トレースの未知の項目: '+k);
  return Object.fromEntries(entries);
}
