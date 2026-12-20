import {ATTRS,makeDB,parseCSV,get,defaultChar,simulate,createSimulationRunner,MAX_MEALS,FULL_HISTORY_LIMIT,effectivePotential,RULES,latestNightly,autoMealPolicy,attenuationAt100,daysBonus,growingAttributes,growthIntervalDeltas,mealSchedule,attributeWithoutLink} from './engine.mjs?v=0.9.6';
import fixture from './fixture.mjs?v=0.9.6';
import {mealRecovery,mealFrequency,mealHungerThreshold} from './frequency.mjs?v=0.9.6';
import {validateForecastRecord,groupForecastRecords,analyzeForecastGroup,createTraceForecastRunner,cleanMealName} from './trace-model.mjs?v=0.9.6';
const $=id=>document.getElementById(id), val=id=>$(id).value, num=(id,fallback=0)=>{let x=val(id);return x===''?fallback:(Number.isFinite(+x)?Math.trunc(+x):fallback)}, checked=id=>$(id).checked;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), fmt=x=>Number(x??0).toLocaleString('ja-JP',{maximumFractionDigits:3}), signed=x=>x>0?'+'+fmt(x):fmt(x), tone=x=>x>0?'positive':x<0?'negative':'', field=(id,v,min='',max='')=>'<input aria-label="'+esc(id)+'" id="'+esc(id)+'" type="number" value="'+v+'" '+(min!==''?'min="'+min+'"':'')+' '+(max!==''?'max="'+max+'"':'')+'>';
const dataRoot='https://raw.githubusercontent.com/pocke/elin-chara-viewer-data/main/', channel='nightly', rule=RULES.nightly;
let latestVersion=null, dataMode='offline',directSource=null;
const charFields=['base','source','vPotential','sourcePotential','temp','xp','maxXP'];
const attributes=[...ATTRS,{id:200,name:'水泳'},{id:306,name:'信仰'}];
let db=makeDB(fixture,'参照用（オフライン）'),saved=[],current=null,loadToken=0,customSerial=0;
try{saved=JSON.parse(localStorage.getItem('elin.food.saved')||'[]');if(!Array.isArray(saved))saved=[]}catch{}
function persist(){try{localStorage.setItem('elin.food.saved',JSON.stringify(saved))}catch{}}
function validElements(x){if(!x||Array.isArray(x)||typeof x!=='object')throw Error('ElementはJSONオブジェクトにしてください');let o={};for(const[k,v]of Object.entries(x)){let id=db.aliases[k]??Number(k);if(!Number.isInteger(id)||id<0||!Number.isFinite(+v)||!Number.isInteger(+v)||Math.abs(+v)>2147483647)throw Error('不正なElement: '+k);if(+v!==0)o[id]=+v}return o}
function jsonEle(id){let s=val(id).trim();return s?validElements(JSON.parse(s)):null}
function buildInputs(){
 $('directTraits').innerHTML=ATTRS.map(a=>'<tr><td>'+a.name+'</td><td>'+field('food_'+a.id,a.id===70?100:0,-100000,100000)+'</td><td>'+field('pot_'+a.id,a.id===70?100:0,-100000,100000)+'</td></tr>').join('');
 const defaults=defaultChar();
 $('character').innerHTML=attributes.map(a=>'<tr><td>'+a.name+(a.id>77?'（技能）':'')+'</td>'+charFields.map(k=>'<td>'+field('c_'+a.id+'_'+k,defaults.attrs[a.id][k],k==='maxXP'?1:'')+'</td>').join('')+'</tr>').join('');
}
function status(text,isError=false){const el=$('dataStatus');el.hidden=!isError;el.textContent=isError?text:'';el.classList.toggle('error',isError)}
async function fetchText(url){let r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(14000)});if(!r.ok)throw Error('HTTP '+r.status);return r.text()}
export async function loadData(){
 const t=++loadToken;latestVersion=null;dataMode='checking';status('Nightly 最新の公開データを確認中… 直接入力は利用できます。');
 try{
  const keys=['elements'];
  const entry=latestNightly(JSON.parse(await fetchText(dataRoot+'index.json')));
  if(t!==loadToken)return;
  latestVersion=entry.version;
  status('Nightly '+entry.version+' / 公開CSVを取得中…');
  const dir=dataRoot+'v/'+encodeURIComponent(entry.slug)+'/';
  const [meta,...csv]=await Promise.all([fetchText(dir+'meta.json').then(JSON.parse),...keys.map(x=>fetchText(dir+'csv/'+x+'.csv'))]);
  if(t!==loadToken)return;
  if(meta.channel!=='nightly'||meta.version!==entry.version)throw Error('Nightly版情報が一致しません');
  db=makeDB(Object.fromEntries(keys.map((key,i)=>[key,parseCSV(csv[i])])),meta.version);dataMode='remote';
  const newer=meta.version!==rule.dataVersion;
  status(newer?'Nightly '+meta.version+'：計算式は '+rule.name+' のまま（新バージョン未検証）':'',newer);
 }catch(e){if(t!==loadToken)return;dataMode='offline';db=makeDB(fixture,rule.dataVersion+' 固定参照定義');status('Nightly '+(latestVersion?'最新公開版 '+latestVersion+' の取得に失敗':'最新版を確認できません')+' / '+rule.name+' 固定参照定義（直接入力可）',true)}
 refreshDB();
}

function refreshDB(){renderSaved();calculate();if(forecastGroups.length)selectForecastGroup(false)}
function updateAutoModes(){
 const w=val('who'),select=$('autoMode'),old=select.value;
 const choices=[['auto','対象から自動判定']];
 if(w==='pc'||w==='party')choices.push(['region','ワールドマップ移動後の自動食事（66）']);
 if(w!=='pc')choices.push(['idle','通常AI（NPC・60）']);
 if(w==='faction')choices.push(['branch','拠点の不在時処理（住民）']);
 select.innerHTML=choices.map(([k,label])=>'<option value="'+k+'">'+esc(label)+'</option>').join('');
 select.value=choices.some(([k])=>k===old)?old:'auto';
}
function charState(){let c=defaultChar();Object.assign(c,{isPC:val('who')==='pc',party:['pc','party'].includes(val('who')),faction:val('who')!=='npc',factionOrMinion:val('who')!=='npc',human:checked('human'),gourmet:num('eatGourmet'),days:num('days'),daysBonus:val('daysBonus')===''?null:num('daysBonus'),slowFood:num('slowFood'),heavy:num('heavy'),light:num('light'),north:num('north'),cannibal:checked('cannibal'),vampire:checked('vampire'),iron:checked('iron'),anorexia:checked('anorexia'),godCount:num('godCount'),littleCount:num('littleCount'),worldTime:num('worldTime'),cannibalUntil:num('cannibalUntil'),height:num('height'),weight:num('weight'),fixedWeight:checked('fixedWeight'),mutant:checked('mutant'),agent:checked('agent')});for(let a of attributes){let x=c.attrs[a.id];for(let k of charFields)x[k]=num('c_'+a.id+'_'+k,x[k]);x.maxXP=Math.max(1,x.maxXP);x.canGainExp=a.id<80||x.base+x.source>0}return c}
function getMeal(){
  let e={10:num('directNutrition'),2:num('directQuality')*10},display=val('traitUnit')==='display';let transform=x=>display?(x>0?(x-1)*10+5:x<0?(x+1)*10-5:0):x;
  for(let a of ATTRS){let x=transform(num('food_'+a.id)),y=transform(num('pot_'+a.id));if(x)e[a.id]=x;if(y)e[a.id+370]=y}
  if(checked('directHuman'))e[708]=1;if(checked('directUndead'))e[709]=1;if(num('directBlood'))e[710]=num('directBlood');if(num('directCollagen'))e[700]=num('directCollagen');if(num('directCatechin'))e[711]=num('directCatechin');Object.assign(e,jsonEle('directExtra')||{});
  return {id:directSource?.id==='bloodsample'?'bloodsample':'direct',name:directSource?.name||'入力した食事',category:'meal',mode:'food',origin:val('directOrigin'),ele:e,crafted:checked('directCrafted'),showFoodEnc:checked('showFoodEnc'),order:val('elementOrder').trim()?val('elementOrder').split(',').map(x=>Number(x.trim())):undefined,tags:[],bonus:{},rowDetails:[]}
}
const metric=(title,value)=>'<div class="metric"><small>'+title+'</small><strong>'+esc(value)+'</strong></div>';
let pending,runToken=0,calculating=false;
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
function setExportEnabled(enabled){
 for(const id of ['saveMeal','download','exportCase'])$(id).disabled=!enabled;
}
async function calculate(){
 clearTimeout(pending);
 const token=++runToken;calculating=false;current=null;setExportEnabled(false);
 $('calcProgressPanel').hidden=true;$('simOutput').hidden=true;
 try{
 const meal=getMeal(),char=charState(),opt={channel,bless:val('bless'),dining:checked('dining'),fresh:checked('directFresh'),decayed:checked('decayed'),field:checked('field'),leftover:checked('leftover'),drink:val('eatMode')==='drink'||(val('eatMode')==='auto'&&meal.mode==='drink')};
 const requestedMeals=num('meals',1),meals=Math.min(MAX_MEALS,Math.max(1,requestedMeals)),config={meals,seed:num('seed',1),autoMode:val('autoMode'),minutes:num('minutes'),mealsPerDay:val('mealsPerDay')===''?null:Number(val('mealsPerDay'))};
 const policy=autoMealPolicy(char,config.autoMode);char.hunger=policy.threshold;
 const timing=mealSchedule(char,config);
 const showDaysBonus=end=>{$('effectiveDaysBonus').textContent=(char.daysBonus===null?'自動：':'手動：')+fmt(daysBonus(char))+'%'+(end!==timing.startDays&&char.daysBonus===null?' → '+fmt(daysBonus({...char,days:end}))+'%':'')};
 showDaysBonus(timing.daysAt(meals-1));
 let result;
 if(meals>FULL_HISTORY_LIMIT){
   const runner=createSimulationRunner(meal,char,opt,db,config);
   calculating=true;$('calcProgressPanel').hidden=false;$('calcProgressBar').hidden=false;
   $('calcProgressBar').value=0;$('calcAction').textContent='中止';$('calcProgressText').textContent='計算中：0 / '+fmt(meals)+'食';$('warnings').innerHTML='';
   await yieldUI();
   while(!runner.done){
     if(token!==runToken)return;
     const until=performance.now()+24;
     do {runner.advance(128)}while(!runner.done&&performance.now()<until);
     $('calcProgressBar').value=runner.completed/meals*100;
     $('calcProgressText').textContent='計算中：'+fmt(runner.completed)+' / '+fmt(meals)+'食（'+(runner.completed/meals*100).toFixed(1)+'%）';
     if(!runner.done)await yieldUI();
   }
   if(token!==runToken)return;
   result=runner.result();
 }else result=simulate(meal,char,opt,db,config);
 const o=result.history[0], last=result.history.at(-1), warnings=[];
 if(requestedMeals!==meals)warnings.push('食事回数は1～1,000,000回です。'+meals.toLocaleString()+'回として計算しました。');
 showDaysBonus(result.char.days);
 if(opt.drink)warnings.push('飲用は自動食事の対象ではありません。同じ空腹開始条件で手動摂取する参考計算です。');
 if(char.agent)warnings.push('エージェントは自然な空腹増加が起きません。食事可能な空腹状態を仮定しています。');
 if(latestVersion&&latestVersion!==rule.dataVersion)warnings.push('最新の公開Nightlyは '+latestVersion+' です。計算式の更新・検証は未実施のため結果は '+rule.name+' の参考値です。');
 if(dataMode==='offline')warnings.push('最新版データを取得できていません。固定参照定義で計算しています。');
 if(dataMode==='local')warnings.push('ローカルCSVのゲーム版は自動確認できません。Nightly最新版のデータのみ使用してください。');
 if(meal.order&&Object.keys(meal.ele).some(id=>!meal.order.includes(+id)))warnings.push('処理順に未指定のIDは末尾に追加されます。');
 if(attributes.some(a=>char.attrs[a.id].maxXP!==1000))warnings.push('バニラ主能力の必要経験値は1000固定です。変更された値はMOD向けの仮定です。');
 $('warnings').innerHTML=warnings.map(w=>'<div class="notice">'+esc(w)+'</div>').join('');
 $('mealTitle').textContent=meal.name;$('hungerLabel').textContent=policy.label+'　'+policy.threshold+' / 100';
 $('metrics').innerHTML=metric('食事開始空腹度',fmt(o.hungerBefore)+' / 100')+metric('料理の栄養',fmt(get(meal.ele,10)))+metric('有効栄養',fmt(o.fill))+metric('食事効果倍率',fmt(o.rate)+'×')+metric('食事後空腹度',fmt(o.char.hunger))+metric('経験値入力合計',fmt(Object.values(o.raw).reduce((s,x)=>s+x,0)))+metric('食べ残し栄養',fmt(o.remaining));
 $('oneResult').innerHTML=ATTRS.map(a=>{let r=o.raw[a.id]||0,g=o.gained[a.id]||0,t=o.temp[a.id]||0;return '<tr><td>'+a.name+'</td><td>'+fmt(get(meal.ele,a.id))+'</td><td>'+fmt(get(meal.ele,a.id+370))+'</td><td class="'+tone(r)+'">'+signed(r)+'</td><td class="'+tone(g)+'">'+signed(g)+'</td><td class="'+tone(t)+'">'+signed(t)+'</td></tr>'}).join('');
 const line=(l,r)=>'<div class="trace-item"><span>'+esc(l)+'</span><strong>'+esc(r)+'</strong></div>';
 $('trace').innerHTML=(meal.nutFactor!==undefined?line('調理時の栄養係数',meal.nutFactor+'%')+meal.rowDetails.map(x=>line(x.name+' 栄養寄与',fmt(x.nutrition))).join(''):'')+o.trace.map(v=>line(v.name,fmt(v.kind==='fillMultiplier'?v.value:v.rate)+'×')).join('')+line('自動食事の開始条件',policy.condition)+line('食事前の空腹度',fmt(o.hungerBefore))+line('有効栄養',fmt(o.fill))+line('食事特性に掛ける係数',fmt(o.eff))+line('空腹度の減少量（下限適用前）',fmt(o.satiety));
 $('allTraits').innerHTML='<table><thead><tr><th>Element</th><th>ID</th><th>内部値</th></tr></thead><tbody>'+Object.entries(meal.ele).filter(([k,v])=>v!==0).map(([id,v])=>'<tr><td>'+esc(db.elements[id]?.name||'未登録')+'</td><td>'+id+'</td><td>'+fmt(v)+'</td></tr>').join('')+'</tbody></table>';
 $('growthHeading').textContent=result.completedMeals.toLocaleString()+'食後の能力成長';
 $('mealTiming').hidden=result.elapsedDays===null;
 $('mealTiming').textContent=result.elapsedDays===null?'':'初食からの経過日数：約 '+fmt(result.elapsedDays)+' 日'+(!char.isPC&&char.factionOrMinion?' ／ 同行日数：'+fmt(timing.startDays)+' → '+fmt(result.char.days)+' 日':'');
 $('growthResult').innerHTML=attributes.map(a=>{let from=char.attrs[a.id],to=result.char.attrs[a.id],d=to.base-from.base;return '<tr><td>'+a.name+'</td><td>'+fmt(from.base)+'</td><td>'+fmt(to.base)+'</td><td class="'+tone(d)+'">'+signed(d)+'</td><td>'+fmt(effectivePotential(to))+'</td><td>'+fmt(to.xp)+'</td><td>'+fmt(attenuationAt100(from)*100)+'% → '+fmt(attenuationAt100(to)*100)+'%</td><td>'+fmt(o.gained[a.id]||0)+' → '+fmt(last.gained[a.id]||0)+'</td></tr>'}).join('');
 renderGrowthCharts(result.growthSeries);
 renderIntervalCharts(result.growthIntervals);
 $('sideEffects').innerHTML=result.events.length?'<div class="notice">'+result.events.map(esc).join('<br>')+'</div>':'';
 current={meal,char,opt,config,result,version:db.version,logicVersion:rule.name,logicCommit:rule.commit,latestPublicNightly:latestVersion,dataMode};
 calculating=false;$('calcProgressPanel').hidden=true;$('simOutput').hidden=false;drawGrowthCharts(result.growthSeries);drawIntervalCharts(result.growthIntervals);setExportEnabled(true);
 }catch(e){if(token!==runToken)return;calculating=false;$('calcProgressPanel').hidden=true;$('simOutput').hidden=true;$('warnings').innerHTML='<div class="notice">'+esc(e.message)+'</div>';current=null;setExportEnabled(false)}
}
// Small multiples: show only attributes with a positive net increase in base value.
function renderGrowthCharts(series,container='growthBars',prefix='growthChart_'){
 const attrs=growingAttributes(series);
 if(!attrs.length){$(container).innerHTML='<p class="muted small">成長した主能力はありません。</p>';return}
 const first=series.points[0],last=series.points.at(-1);
 $(container).innerHTML='<h3>主能力の成長グラフ</h3><p class="muted small">横軸：食事回数 ／ 縦軸：基礎値'+(series.boundary?'（灰色＝実測、緑色＝予測）':'')+(series.stride>1?'（'+fmt(series.stride)+'食ごとに記録。全食を計算済み）':'')+'</p><div class="growth-grid">'+attrs.map(a=>{
   const i=ATTRS.indexOf(a),start=first.values[i],end=last.values[i];
   return '<article class="growth-card"><div class="growth-card-head"><strong>'+esc(a.name)+'</strong><span class="positive">'+signed(end-start)+'</span></div><p class="muted small">'+fmt(start)+' → '+fmt(end)+'</p><canvas id="'+prefix+a.id+'" aria-label="'+esc(a.name+'の基礎値 '+start+'から'+end+'への変化')+'" role="img"></canvas></article>';
 }).join('')+'</div>';
}
function drawGrowthCharts(series,prefix='growthChart_'){
 for(const a of growingAttributes(series)){
   const canvas=document.getElementById(prefix+a.id);
   if(!canvas?.getContext)continue;
   const ctx=canvas.getContext('2d');if(!ctx)continue;
   const width=Math.max(250,canvas.clientWidth||320),height=160,dpr=Math.min(3,globalThis.devicePixelRatio||1);
   canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.scale(dpr,dpr);
   const i=ATTRS.indexOf(a),ps=series.points,maxMeals=ps.at(-1).meal;
   const vals=ps.map(p=>p.values[i]),lo=Math.min(...vals),hi=Math.max(...vals);
   const range=hi-lo,step=Math.max(1,Math.ceil(range/3)),yMin=Math.floor(lo/step)*step,yMax=Math.max(yMin+step,Math.ceil(hi/step)*step);
   ctx.font='11px system-ui, sans-serif';const left=Math.max(39,ctx.measureText(fmt(yMax)).width+10,ctx.measureText(fmt(yMin)).width+10),right=15,top=10,bottom=28,w=width-left-right,h=height-top-bottom;
   const x=m=>left+m/Math.max(1,maxMeals)*w,y=v=>top+(yMax-v)/(yMax-yMin)*h;
   ctx.lineWidth=1;ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillStyle='#637168';ctx.strokeStyle='#dfe7dd';
   for(let v=yMin;v<=yMax;v+=step){const py=y(v);ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(width-right,py);ctx.stroke();ctx.fillText(fmt(v),left-5,py)}
   ctx.textBaseline='top';ctx.textAlign='left';ctx.fillText('0',left,height-bottom+6);ctx.textAlign='right';ctx.fillText(fmt(maxMeals),width-right,height-bottom+6);
   if(maxMeals>2&&w>185){ctx.textAlign='center';ctx.fillText(fmt(Math.floor(maxMeals/2)),x(Math.floor(maxMeals/2)),height-bottom+6)}
   const plot=(points,color)=>{if(!points.length)return;ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();points.forEach((p,j)=>{if(j===0)ctx.moveTo(x(p.meal),y(p.values[i]));else{if(series.stride===1)ctx.lineTo(x(p.meal),y(points[j-1].values[i]));ctx.lineTo(x(p.meal),y(p.values[i]))}});ctx.stroke()};
   if(series.boundary){plot(ps.filter(p=>p.meal<=series.boundary),'#87958c');plot(ps.filter(p=>p.meal>=series.boundary),'#397b62');ctx.strokeStyle='#aebbb2';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(series.boundary),top);ctx.lineTo(x(series.boundary),top+h);ctx.stroke()}
   else plot(ps,'#397b62');
   ctx.fillStyle='#397b62';ctx.beginPath();ctx.arc(x(maxMeals),y(vals.at(-1)),3,0,Math.PI*2);ctx.fill();
 }
}
// Per-interval increases are exact integer differences, never differences between interpolated graph samples.
function renderIntervalCharts(series,container='growthIntervalBars',prefix='intervalChart_',forecast=false){
 const attrs=growingAttributes(series),intervals=growthIntervalDeltas(series);
 if(!attrs.length||!intervals.length){$(container).innerHTML='';return}
 const planned=series.requestedMeals,completed=series.points.at(-1).meal,k=Math.min(10,planned);
 const lo=Math.floor(planned/k),hi=Math.ceil(planned/k);
 const size=lo===hi?fmt(lo):fmt(lo)+'～'+fmt(hi);
 const description=(forecast?'予測分のみ：':'')+'全体を'+k+'区間に分割（'+size+'食／区間）。各区間の開始と終了の基礎値の差。'+(completed<planned?'途中終了：最終区間は実際の完了食数まで。':'');
 $(container).innerHTML='<h3>'+size+'食あたりの主能力上昇量</h3><p class="muted small">'+esc(description)+' 横軸：累計食事回数 ／ 縦軸：区間の上昇量</p><div class="growth-grid">'+attrs.map(a=>{
   const i=ATTRS.indexOf(a),values=intervals.map(p=>p.values[i]),label=a.name+'の区間上昇量：'+intervals.map((p,j)=>fmt(p.start+1)+'～'+fmt(p.end)+'食目 '+signed(values[j])).join('、');
   return '<article class="growth-card"><div class="growth-card-head"><strong>'+esc(a.name)+'</strong></div><p class="muted small">初回 '+esc(signed(values[0]))+' → 最終 '+esc(signed(values.at(-1)))+'</p><canvas id="'+prefix+a.id+'" aria-label="'+esc(label)+'" role="img"></canvas><p class="muted small interval-readout" id="'+prefix+a.id+'_readout" aria-live="off">'+esc(intervals.map((p,j)=>signed(values[j])).join(' / '))+'</p></article>';
 }).join('')+'</div>';
}
function drawIntervalCharts(series,prefix='intervalChart_'){
 const intervals=growthIntervalDeltas(series);
 for(const a of growingAttributes(series)){
   const canvas=document.getElementById(prefix+a.id);if(!canvas?.getContext||!intervals.length)continue;
   const ctx=canvas.getContext('2d');if(!ctx)continue;
   const width=Math.max(1,canvas.clientWidth||320),height=160,dpr=Math.min(3,globalThis.devicePixelRatio||1);
   canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.scale(dpr,dpr);
   const i=ATTRS.indexOf(a),vals=intervals.map(p=>p.values[i]),maxMeals=intervals.at(-1).end;
   const lo=Math.min(0,...vals),hi=Math.max(0,...vals),step=Math.max(1,Math.ceil((hi-lo)/4));
   const yMin=Math.floor(lo/step)*step,yMax=Math.max(yMin+step,Math.ceil(hi/step)*step);
   ctx.font='11px system-ui, sans-serif';const left=Math.max(31,ctx.measureText(fmt(yMax)).width+10,ctx.measureText(fmt(yMin)).width+10),right=9,top=12,bottom=28,w=Math.max(1,width-left-right),h=height-top-bottom;
   const x=m=>left+m/maxMeals*w,y=v=>top+(yMax-v)/(yMax-yMin)*h;
   ctx.lineWidth=1;ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillStyle='#637168';
   for(let v=yMin;v<=yMax;v+=step){const py=y(v);ctx.strokeStyle=v===0?'#aebbb2':'#dfe7dd';ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(width-right,py);ctx.stroke();ctx.fillText(fmt(v),left-5,py)}
   const mid=intervals[Math.floor((intervals.length-1)/2)].end;
   ctx.textBaseline='top';ctx.textAlign='left';ctx.fillText('0',left,height-bottom+6);ctx.textAlign='right';ctx.fillText(fmt(maxMeals),width-right,height-bottom+6);
   if(mid<maxMeals&&w>150){ctx.textAlign='center';ctx.fillText(fmt(mid),x(mid),height-bottom+6)}
   // The bars span their actual meal intervals; the value is growth within that interval.
   intervals.forEach((p,j)=>{const v=vals[j],x0=x(p.start),x1=x(p.end),gap=Math.min(3,(x1-x0)*.18),y0=y(0),y1=y(v);
     ctx.fillStyle=v<0?'#a65d36':'#397b62';ctx.fillRect(x0+gap/2,Math.min(y0,y1),Math.max(.5,x1-x0-gap),Math.max(1,Math.abs(y1-y0)));
   });
   const readout=$(prefix+a.id+'_readout'),summary=vals.map(signed).join(' / ');
   canvas.onpointermove=event=>{const r=canvas.getBoundingClientRect(),meal=(event.clientX-r.left-left)/w*maxMeals,j=intervals.findIndex(p=>meal>=p.start&&meal<p.end);
     if(readout)readout.textContent=j<0?summary:fmt(intervals[j].start+1)+'～'+fmt(intervals[j].end)+'食目（'+fmt(intervals[j].end-intervals[j].start)+'食）：'+signed(vals[j]);};
   canvas.onpointerleave=()=>{if(readout)readout.textContent=summary};
 }
}
if(typeof window!=='undefined')window.addEventListener('resize',()=>{if(current&&!$('simOutput').hidden){drawGrowthCharts(current.result.growthSeries);drawIntervalCharts(current.result.growthIntervals)}});
function schedule(event){if(event?.target?.id==='presetScope'||event?.target?.id==='presetFile')return;++runToken;current=null;setExportEnabled(false);clearTimeout(pending);pending=setTimeout(calculate,100)}
$('calcAction').onclick=()=>{
 if(!calculating){calculate();return}
 ++runToken;clearTimeout(pending);calculating=false;current=null;setExportEnabled(false);
 $('calcProgressBar').hidden=true;$('calcProgressText').textContent='計算を中止しました。';$('calcAction').textContent='再計算';
};
function useFood(t){if(!t)return;directSource=t;$('traitUnit').value='raw';$('directNutrition').value=get(t.ele,10);$('directQuality').value=Math.trunc(get(t.ele,2)/10);$('directOrigin').value=['meat','fish','dough'].includes(t.origin)?t.origin:'other';$('directCrafted').checked=!!t.crafted;$('directFresh').checked=false;for(let a of ATTRS){$('food_'+a.id).value=get(t.ele,a.id);$('pot_'+a.id).value=get(t.ele,a.id+370)}$('directHuman').checked=get(t.ele,708)>0;$('directUndead').checked=get(t.ele,709)>0;$('directBlood').value=get(t.ele,710);$('directCollagen').value=get(t.ele,700);$('directCatechin').value=get(t.ele,711);let remainder={...t.ele};for(let id of [10,2,708,709,710,700,711,...ATTRS.flatMap(a=>[a.id,a.id+370])])delete remainder[id];$('elementOrder').value=t.order?.join(',')||'';$('directExtra').value=Object.keys(remainder).length?JSON.stringify(remainder):'';$('eatMode').value=t.mode==='drink'?'drink':'auto';switchTab('sim');calculate()}
function renderSaved(){$('savedList').innerHTML=saved.length?saved.map((t,i)=>'<div class="saved-row"><div><strong>'+esc(t.name)+'</strong> <small class="muted">栄養 '+fmt(get(t.ele,10))+'</small></div><div><button data-load="'+i+'" class="secondary compact">入力</button> <button data-delete="'+i+'" class="secondary compact">削除</button></div></div>').join(''):'<p class="muted">保存した料理はありません。</p>';document.querySelectorAll('[data-load]').forEach(b=>b.onclick=()=>useFood(saved[+b.dataset.load]));document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{saved.splice(+b.dataset.delete,1);persist();renderSaved()})}
function download(name,data,kind='application/json'){let url=URL.createObjectURL(new Blob([data],{type:kind}));let a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function switchTab(t){document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==t);document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));if(t==='forecast'&&forecastResult){drawGrowthCharts(forecastResult.series,'forecastChart_');drawIntervalCharts(forecastResult.result.growthIntervals,'forecastIntervalChart_')}if(t==='sim'&&current){drawGrowthCharts(current.result.growthSeries);drawIntervalCharts(current.result.growthIntervals)}if(t==='frequency')renderMealRate()}
function updateTraitUnitNote(){$('unitNote').textContent=val('traitUnit')==='display'?'アプリ独自の換算段階から内部値を推定します（例: 3 → 25、-3 → -25）。ゲーム内の文言から正確な値は復元できません。0は特性なし。':'内部値を直接入力すると、表示Lvの丸めによる誤差を避けられます。'}
$('traitUnit').onchange=()=>{updateTraitUnitNote();calculate()};
$('sim').addEventListener('input',schedule);$('sim').addEventListener('change',schedule);
$('copyAll').onclick=()=>{for(let a of ATTRS.slice(1))for(let k of charFields)$('c_'+a.id+'_'+k).value=val('c_70_'+k);calculate()};
$('who').addEventListener('change',()=>{$('autoMode').value='auto';updateAutoModes();calculate()});
$('reset').onclick=()=>{directSource=null;buildInputs();$('autoMode').value='auto';$('who').value='pc';$('bless').value='normal';$('eatMode').value='auto';
 for(const id of ['dining','human','cannibal','vampire','iron','decayed','anorexia','field','leftover','fixedWeight','mutant','agent'])$(id).checked=false;
 for(const id of ['slowFood','days','eatGourmet','heavy','light','north','godCount','littleCount','worldTime','cannibalUntil'])$(id).value='0';
 $('daysBonus').value='';$('mealsPerDay').value='';$('height').value='170';$('weight').value='60';$('seed').value='1';updateAutoModes();calculate()};
$('saveMeal').onclick=()=>{if(!current)return;let name=prompt('保存名',current.meal.name);if(!name)return;saved.push({...current.meal,id:'saved-'+Date.now(),name});persist();renderSaved();$('saveMeal').textContent='保存済み';setTimeout(()=>$('saveMeal').textContent='料理を保存',1500)};
$('download').onclick=()=>{if(!current)return;let {char,result}=current;let rows=[['能力','開始基礎値','終了基礎値','上昇','入力XP合計','実XP合計','終了vPotential','終了vSourcePotential','終了一時潜在','終了XP','開始時経験値倍率（潜在100）','終了時経験値倍率（潜在100）','1食目調整XP','最終食調整XP'],...attributes.map(a=>{let s=char.attrs[a.id],t=result.char.attrs[a.id];return [a.name,s.base,t.base,t.base-s.base,result.totals[a.id]||0,result.totalGained[a.id]||0,t.vPotential,t.sourcePotential,t.temp,t.xp,attenuationAt100(s),attenuationAt100(t),result.history[0].gained[a.id]||0,result.history.at(-1).gained[a.id]||0]})];download('elin-food-result.csv','\ufeff'+rows.map(r=>r.join(',')).join('\r\n'),'text/csv;charset=utf-8')};
$('exportCase').onclick=()=>current&&download('elin-food-case.json',JSON.stringify(current,null,2));$('exportFoods').onclick=()=>download('elin-food-saved.json',JSON.stringify(saved,null,2));
$('importFood').onchange=async()=>{try{let files=$('importFood').files;if(!files.length)return;let s=JSON.parse(await files[0].text());if(!Array.isArray(s))s=[s.meal||s];for(let x of s){let ele=validElements(x.ele);saved.push({...x,id:'saved-import-'+Date.now()+'-'+customSerial++,name:String(x.name||'インポートした飯'),ele,tags:x.tags||[],bonus:x.bonus||{}})}persist();renderSaved()}catch(e){alert(e.message)}};
// Input presets contain only user-entered values, not simulation history, observed records or local saved dishes.
const PRESET_SCHEMA='elin-food-simulator-input-v1';
const presetSpec={
 food:{
  numbers:['directNutrition','directQuality','directBlood','directCollagen','directCatechin'],
  checks:['directCrafted','directFresh','directHuman','directUndead','showFoodEnc','decayed','leftover'],
  selects:{traitUnit:['raw','display'],directOrigin:['other','meat','fish','dough'],bless:['normal','blessed','cursed','doomed'],eatMode:['auto','food','drink']},
  texts:['directExtra','elementOrder']
 },
 character:{
  numbers:['slowFood','days','daysBonus','eatGourmet','heavy','light','north','godCount','littleCount','worldTime','cannibalUntil','height','weight'],
  checks:['human','cannibal','vampire','iron','anorexia','fixedWeight','mutant','agent'],
  selects:{who:['pc','party','faction','npc']},texts:[]
 },
 simulation:{
  numbers:['meals','mealsPerDay','minutes','seed'],checks:['dining','field'],
  selects:{autoMode:['auto','region','idle','branch']},texts:[]
 }
};
const presetGroups={all:['food','character','simulation'],food:['food'],character:['character']};
const presetLabels={all:'すべての入力設定',food:'食事の入力設定',character:'キャラクターの入力設定'};
const presetObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function presetNumber(id){const v=val(id);return v===''?null:Number(v)}
function capturePreset(scope){
 const result={schema:PRESET_SCHEMA,scope};
 for(const group of presetGroups[scope]){
   const spec=presetSpec[group],fields={};
   for(const id of spec.numbers)fields[id]=presetNumber(id);
   for(const id of spec.checks)fields[id]=checked(id);
   for(const id of [...Object.keys(spec.selects),...spec.texts])fields[id]=val(id);
   const section=result[group]={fields};
   if(group==='food'){
     section.traits=Object.fromEntries(ATTRS.map(a=>[a.id,{food:presetNumber('food_'+a.id),potential:presetNumber('pot_'+a.id)}]));
     section.source=directSource?{id:String(directSource.id??'direct'),name:String(directSource.name??'入力した食事')}:null;
   }
   if(group==='character')section.attributes=Object.fromEntries(attributes.map(a=>[a.id,Object.fromEntries(charFields.map(k=>[k,presetNumber('c_'+a.id+'_'+k)]))]));
 }
 return result;
}
// Validate the complete document before touching any input. Unknown keys cannot change the UI.
function validatePreset(data){
 if(!presetObject(data)||data.schema!==PRESET_SCHEMA||!Object.hasOwn(presetGroups,data.scope))throw Error('食育シミュレーターの入力設定JSONではありません。');
 const updates=[];
 const requireObject=(x,label)=>{if(!presetObject(x))throw Error(label+' がありません。');return x};
 const requireField=(x,k)=>{if(!Object.hasOwn(x,k))throw Error('設定項目がありません：'+k);return x[k]};
 const number=(v,id)=>{if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)))throw Error('不正な数値：'+id);updates.push([id,v===null?'':String(v),false])};
 const string=(v,id,choices)=>{if(typeof v!=='string'||(choices&&!choices.includes(v)))throw Error('不正な設定：'+id);updates.push([id,v,false])};
 for(const group of presetGroups[data.scope]){
   const section=requireObject(data[group],group),fields=requireObject(section.fields,group+'.fields'),spec=presetSpec[group];
   for(const id of spec.numbers)number(requireField(fields,id),id);
   for(const id of spec.checks){const v=requireField(fields,id);if(typeof v!=='boolean')throw Error('不正な設定：'+id);updates.push([id,v,true])}
   for(const [id,choices] of Object.entries(spec.selects))string(requireField(fields,id),id,choices);
   for(const id of spec.texts)string(requireField(fields,id),id);
   if(group==='food'){
     const traits=requireObject(section.traits,'traits');
     for(const a of ATTRS){const v=requireObject(traits[a.id],'traits.'+a.id);number(requireField(v,'food'),'food_'+a.id);number(requireField(v,'potential'),'pot_'+a.id)}
     if(section.source!==null&&(!presetObject(section.source)||typeof section.source.id!=='string'||typeof section.source.name!=='string'))throw Error('不正な食事名・由来');
     if(fields.directExtra.trim())validElements(JSON.parse(fields.directExtra));
     if(fields.elementOrder.trim()){
       const ids=fields.elementOrder.split(',').map(x=>Number(x.trim()));
       if(ids.some(x=>!Number.isInteger(x))||new Set(ids).size!==ids.length)throw Error('Element処理順に不正なID・重複があります');
     }
   }
   if(group==='character'){
     const attrs=requireObject(section.attributes,'attributes');
     for(const a of attributes){const v=requireObject(attrs[a.id],'attributes.'+a.id);for(const k of charFields)number(requireField(v,k),'c_'+a.id+'_'+k)}
   }
 }
 if(data.scope==='all'){
   const w=data.character.fields.who,m=data.simulation.fields.autoMode;
   if(!(m==='auto'||m==='region'&&(w==='pc'||w==='party')||m==='idle'&&w!=='pc'||m==='branch'&&w==='faction'))throw Error('対象と自動食事の場面が一致していません。');
 }
 return updates;
}
function applyPreset(data){
 const updates=validatePreset(data);
 // Rebuild the target-dependent select first; all other controls are independent.
 for(const [id,value,isCheck] of updates){if(id==='autoMode')continue;if(isCheck)$(id).checked=value;else $(id).value=value}
 if(presetGroups[data.scope].includes('character'))updateAutoModes();
 if(data.scope==='all')$('autoMode').value=data.simulation.fields.autoMode;
 if(presetGroups[data.scope].includes('food')){
   const source=data.food.source;directSource=source?{id:source.id,name:source.name}:null;updateTraitUnitNote();
 }
 calculate();
}
function presetStatus(message,error=false){const el=$('presetStatus');el.hidden=!message;el.textContent=message;el.classList.toggle('error',error)}
$('presetExport').onclick=()=>{
 try{
   const scope=val('presetScope'),data=capturePreset(scope);validatePreset(data);
   download('elin-food-'+scope+'-inputs.json',JSON.stringify(data,null,2));
   presetStatus(presetLabels[scope]+'を出力しました。');
 }catch(e){presetStatus('出力できません：'+e.message,true)}
};
let presetLoadToken=0;
async function loadPresetFiles(inputFiles){
 const token=++presetLoadToken,files=Array.from(inputFiles??[]);
 if(!files.length)return;
 if(files.length!==1){presetStatus('設定JSONは1件ずつ読み込んでください。',true);return}
 try{
   const file=files[0];
   if(file.size>2*1024*1024)throw Error('設定JSONのサイズは2MB以下にしてください。');
   const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
   if(token!==presetLoadToken)return;
   applyPreset(data);
   presetStatus(presetLabels[data.scope]+'を読み込みました：'+file.name);
 }catch(e){if(token===presetLoadToken)presetStatus('読み込み失敗：'+e.message,true)}
}
$('presetChoose').onclick=()=>$('presetFile').click();
$('presetFile').onchange=()=>{const files=Array.from($('presetFile').files??[]);$('presetFile').value='';return loadPresetFiles(files)};
// The new tab uses observed snapshots, with the same engine as manual input.
let forecastGroups=[],forecastAnalysis=null,forecastResult=null,forecastToken=0,forecastLoading=0;
const showForecastNote=msg=>{$('forecastEmpty').textContent=msg;$('forecastEmpty').hidden=false;};
function resetForecastResult(message='予測条件を指定して「予測する」を押してください。'){
  forecastToken++;forecastResult=null;$('forecastExport').disabled=true;$('forecastOutput').hidden=true;$('forecastProgress').hidden=true;$('forecastRun').disabled=false;showForecastNote(message);
}
function clearForecast(){
  forecastLoading++;forecastGroups=[];forecastAnalysis=null;resetForecastResult('JSONを読み込むと、直近の状態から今後の成長を予測できます。');
  $('forecastFiles').value='';$('forecastFileStatus').textContent='未選択';$('forecastErrors').innerHTML='';$('forecastWarnings').innerHTML='';$('forecastGroupPanel').hidden=true;
}
function selectForecastGroup(reset=true){
  if(!forecastGroups.length)return;
  resetForecastResult();forecastAnalysis=null;
  const g=forecastGroups[Number(val('forecastGroup'))];if(!g)return;
  try{
    const a=analyzeForecastGroup(g,db);forecastAnalysis=a;
    const count=a.records.length,name=cleanMealName(a.last.food.name),last=a.last.after;
    $('forecastSummary').innerHTML=metric('記録数',fmt(count)+'件')+metric('観測期間',fmt(a.elapsed)+'日')+metric('食事頻度',a.rate===null?'不明':fmt(a.rate)+'食/日')+metric('食前空腹度',a.hungerMin===a.hungerMax?fmt(a.hungerMin):fmt(a.hungerMin)+'～'+fmt(a.hungerMax))+metric('直近の同行補正',fmt(last.daysBonus)+'%')+metric('直近の料理',name);
    const notices=[];
    if(a.mismatch.length)notices.push('参照計算式と '+a.mismatch.length+' 食の記録に差異があります。予測値に誤差が生じる可能性があります（食事 '+a.mismatch.map(x=>x.meal).join(', ')+'）。');
    $('forecastWarnings').innerHTML=notices.map(n=>'<div class="notice">'+esc(n)+'</div>').join('');
    const th='<th>食事</th><th>料理</th><th>食前空腹度</th><th>同行補正</th>'+ATTRS.map(x=>'<th>'+esc(x.name)+'</th>').join('');
    $('forecastObserved').innerHTML='<table><thead><tr>'+th+'</tr></thead><tbody>'+a.records.map((r,i)=>'<tr><td>'+fmt(i+1)+'</td><td>'+esc(cleanMealName(r.food.name))+'</td><td>'+fmt(r.before.hunger)+'</td><td>'+fmt(r.before.daysBonus)+'%</td>'+ATTRS.map(x=>'<td>'+fmt(attributeWithoutLink(r.after.attrs[x.id]))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
    if(reset){
      $('forecastRate').value=a.rate===null?'':String(a.rate);
      $('forecastDays').value=a.estimate?String(a.estimate.value):'';
      $('forecastPattern').value='cycle';
    }
    $('forecastDays').disabled=last.isPC||!last.factionOrMinion;
    $('forecastDaysHint').textContent=a.estimate?(a.estimate.exact?'記録内の同行日数。':'実測補正からの推定範囲：'+fmt(a.estimate.min)+'～'+fmt(a.estimate.max)+'日。実際の値が分かれば上書き。'):(last.isPC||!last.factionOrMinion?'同行日数の加算対象外。':'記録だけでは特定不可。空欄なら直近の補正 '+fmt(last.daysBonus)+'% を維持。');
    $('forecastRun').disabled=false;
  }catch(e){
    $('forecastSummary').innerHTML='';$('forecastObserved').innerHTML='';$('forecastWarnings').innerHTML='<div class="notice">'+esc(e.message)+'</div>';$('forecastRun').disabled=true;
  }
}
async function loadForecastFiles(inputFiles){
  const files=Array.from(inputFiles??[]);const load=++forecastLoading;
  forecastGroups=[];forecastAnalysis=null;resetForecastResult();$('forecastGroupPanel').hidden=true;$('forecastErrors').innerHTML='';
  if(!files.length){$('forecastFileStatus').textContent='未選択';return}
  $('forecastFileStatus').textContent='読み込み中…';
  let records=[],errors=[];
  for(const file of files){
    try{
      const value=JSON.parse(await file.text()),items=Array.isArray(value)?value:[value];
      if(!items.length)throw Error('空のJSONです');
      for(let i=0;i<items.length;i++){try{records.push(validateForecastRecord(items[i]))}catch(e){errors.push(file.name+' '+(i+1)+': '+e.message)}}
    }catch(e){errors.push(file.name+': '+e.message)}
  }
  if(load!==forecastLoading)return;
  try{
    forecastGroups=groupForecastRecords(records);
    const total=forecastGroups.reduce((n,g)=>n+g.records.length,0);
    $('forecastFileStatus').textContent=fmt(total)+'件の記録・'+forecastGroups.length+'グループ'+(records.length>total?'（重複'+(records.length-total)+'件除外）':'');
    $('forecastErrors').innerHTML=errors.length?'<details><summary>読み込みできなかった記録 '+errors.length+'件</summary>'+errors.map(e=>'<p class="small">'+esc(e)+'</p>').join('')+'</details>':'';
    if(!total){showForecastNote('有効な食事記録がありません。JSONを確認してください。');return}
    $('forecastGroup').innerHTML=forecastGroups.map((g,i)=>'<option value="'+i+'">'+esc(g.label)+'</option>').join('');$('forecastGroup').value='0';
    $('forecastGroupPanel').hidden=false;selectForecastGroup();
  }catch(e){$('forecastErrors').innerHTML='<div class="notice">'+esc(e.message)+'</div>'}
}
$('forecastChoose').onclick=()=>$('forecastFiles').click();
$('forecastFiles').onchange=()=>loadForecastFiles($('forecastFiles').files);
const forecastDrop=$('forecastDrop');
const isForecastFileDrag=e=>!!e.dataTransfer&&(Array.from(e.dataTransfer.types??[]).includes('Files')||!!e.dataTransfer.files?.length);
const highlightForecastDrop=e=>{
  if(!isForecastFileDrag(e))return;
  e.preventDefault();
  if(e.dataTransfer)e.dataTransfer.dropEffect='copy';
  forecastDrop.classList.toggle('is-dragover',true);
};
forecastDrop.ondragenter=highlightForecastDrop;
forecastDrop.ondragover=highlightForecastDrop;
forecastDrop.ondragleave=e=>{
  if(e.relatedTarget&&forecastDrop.contains(e.relatedTarget))return;
  forecastDrop.classList.toggle('is-dragover',false);
};
forecastDrop.ondrop=e=>{
  forecastDrop.classList.toggle('is-dragover',false);
  if(!isForecastFileDrag(e))return;
  e.preventDefault();e.stopPropagation();
  const files=Array.from(e.dataTransfer.files??[]);
  if(!files.length)return;
  // Both methods replace the current selection and use the same parser.
  // Copy the FileList immediately; browsers release the drag data after drop.
  $('forecastFiles').value='';
  return loadForecastFiles(files);
};
const presetDrop=$('presetDrop');
const highlightPresetDrop=e=>{if(!isForecastFileDrag(e))return;e.preventDefault();e.dataTransfer.dropEffect='copy';presetDrop.classList.toggle('is-dragover',true)};
presetDrop.ondragenter=highlightPresetDrop;
presetDrop.ondragover=highlightPresetDrop;
presetDrop.ondragleave=e=>{if(e.relatedTarget&&presetDrop.contains(e.relatedTarget))return;presetDrop.classList.toggle('is-dragover',false)};
presetDrop.ondrop=e=>{
 presetDrop.classList.toggle('is-dragover',false);
 if(!isForecastFileDrag(e))return;
 e.preventDefault();e.stopPropagation();$('presetFile').value='';
 return loadPresetFiles(Array.from(e.dataTransfer.files??[]));
};
// Prevent accidental navigation to a dropped local file outside either drop zone.
if(typeof window!=='undefined'){
  const preventForecastFileNavigation=e=>{
    if((!$('forecast').hidden||!$('sim').hidden)&&isForecastFileDrag(e))e.preventDefault();
  };
  window.addEventListener('dragover',preventForecastFileNavigation);
  window.addEventListener('drop',preventForecastFileNavigation);
}
$('forecastClear').onclick=clearForecast;
$('forecastGroup').onchange=()=>selectForecastGroup();
for(const id of ['forecastMeals','forecastRate','forecastDays','forecastPattern','forecastSeed'])$(id).onchange=()=>resetForecastResult();
$('forecastStop').onclick=()=>resetForecastResult('計算を中止しました。');
$('forecastRun').onclick=async()=>{
  if(!forecastAnalysis)return;
  resetForecastResult();const token=forecastToken,a=forecastAnalysis;
  try{
    const config={meals:Number(val('forecastMeals')),rate:val('forecastRate')===''?null:Number(val('forecastRate')),days:val('forecastDays')===''||$('forecastDays').disabled?null:Number(val('forecastDays')),seed:num('forecastSeed',1),pattern:val('forecastPattern')};
    if(!Number.isInteger(config.seed)||config.seed< -2147483648||config.seed>2147483647)throw Error('乱数シードが範囲外です');
    const runner=createTraceForecastRunner(a,db,config);
    $('forecastEmpty').hidden=true;$('forecastProgress').hidden=false;$('forecastRun').disabled=true;$('forecastProgressBar').value=0;$('forecastProgressText').textContent='計算中：0 / '+fmt(config.meals)+'食';
    if(config.meals>FULL_HISTORY_LIMIT)await yieldUI();
    while(!runner.done){
      if(token!==forecastToken)return;
      const until=performance.now()+24;
      do{runner.advance(128)}while(!runner.done&&performance.now()<until);
      $('forecastProgressBar').value=runner.completed/config.meals*100;$('forecastProgressText').textContent='計算中：'+fmt(runner.completed)+' / '+fmt(config.meals)+'食';
      if(!runner.done)await yieldUI();
    }
    if(token!==forecastToken)return;
    const result=runner.result(),n=a.records.length,series={stride:result.growthSeries.stride,boundary:n,points:[...a.points,...result.growthSeries.points.slice(1).map(p=>({...p,meal:n+p.meal}))]};
    const rows=ATTRS.map(x=>{const ini=a.first.before.attrs[x.id],start=result.start.attrs[x.id],end=result.char.attrs[x.id];return [x.name,attributeWithoutLink(ini),attributeWithoutLink(start),attributeWithoutLink(end),attributeWithoutLink(end)-attributeWithoutLink(start),effectivePotential(end),end.xp]});
    $('forecastResultMetrics').innerHTML=metric('予測した食事回数',fmt(result.completedMeals)+'食')+metric('直近からの経過日数',result.elapsedDays===null?'未算出':fmt(result.elapsedDays)+'日')+metric('同行補正（初食→最終食）',fmt(result.firstBonus)+'% → '+fmt(result.lastBonus)+'%')+(result.endDays===null?'':metric('同行日数',fmt(result.startDays)+' → '+fmt(result.endDays)+'日'));
    $('forecastResultRows').innerHTML=rows.map(r=>'<tr>'+r.map((v,i)=>'<td'+(i===4?' class="'+tone(v)+'"':'')+'>'+(i===0?esc(v):i===4?signed(v):fmt(v))+'</td>').join('')+'</tr>').join('');
    renderGrowthCharts(series,'forecastGraphs','forecastChart_');
    renderIntervalCharts(result.growthIntervals,'forecastIntervalBars','forecastIntervalChart_',true);
    const notes=[];
    if(config.days!==null&&daysBonus({...result.start,days:config.days,daysBonus:null})!==result.start.daysBonus)notes.push('入力した直近の同行日数は、最終記録の経験値補正と一致しません。');
    if(result.hungerClamps)notes.push('直前の食後空腹度が記録された食前空腹度を上回った '+fmt(result.hungerClamps)+' 食では、空腹度が自然に減少しないよう直前値を使用しました。');
    $('forecastResultNotes').innerHTML=[...notes,...result.events].map(n=>'<div class="notice">'+esc(n)+'</div>').join('');
    forecastResult={result,series,rows,config};$('forecastProgress').hidden=true;$('forecastRun').disabled=false;$('forecastOutput').hidden=false;$('forecastExport').disabled=false;drawGrowthCharts(series,'forecastChart_');drawIntervalCharts(result.growthIntervals,'forecastIntervalChart_');
  }catch(e){if(token!==forecastToken)return;$('forecastProgress').hidden=true;$('forecastRun').disabled=false;showForecastNote(e.message)}
};
$('forecastExport').onclick=()=>{if(!forecastResult)return;let rows=[['主能力','記録開始','直近','予測終了','今後の上昇','終了潜在','終了XP'],...forecastResult.rows];download('elin-food-forecast.csv','\ufeff'+rows.map(r=>r.join(',')).join('\r\n'),'text/csv;charset=utf-8')};
if(typeof window!=='undefined')window.addEventListener('resize',()=>{if(forecastResult&&!$('forecast').hidden){drawGrowthCharts(forecastResult.series,'forecastChart_');drawIntervalCharts(forecastResult.result.growthIntervals,'forecastIntervalChart_')}});

// Dedicated food-frequency page. The growth calculator is unchanged.
const rateFields={mode:'Mode',who:'Who',nutrition:'Nutrition',hunger:'Hunger',heavy:'Heavy',light:'Light',north:'North',goal:'Goal',pcSpeed:'PCSpeed',speed:'Speed',gameSpeed:'GameSpeed',fps:'FPS',secsPerHour:'SecsPerHour',baseActTime:'BaseActTime',turbo:'Turbo',travel:'Travel',travelFactor:'TravelFactor',weather:'Weather',terrain:'Terrain',burden:'Burden',moveShare:'MoveShare',defaultPace:'DefaultPace',regionSpeed:'RegionSpeed'};
const rateChecks={cannibal:'Cannibal',humanFood:'HumanFood',vampire:'Vampire',bloodFood:'BloodFood',decayed:'Decayed',undead:'Undead',iron:'Iron',ignoreWeather:'IgnoreWeather'};
const ratePrecise=n=>Number(n).toLocaleString('ja-JP',{maximumSignificantDigits:6});
let rateResult=null;
function rateConfig(){return Object.fromEntries([...Object.entries(rateFields).map(([k,id])=>[k,val('rate'+id)]),...Object.entries(rateChecks).map(([k,id])=>[k,checked('rate'+id)])])}
function renderMealRate(){
 const c=rateConfig();rateResult=null;
 $('rateRuntime').hidden=c.mode==='branch';$('rateRegion').hidden=c.mode!=='region';$('rateSpeed').disabled=c.who==='pc';
 $('rateHunger').placeholder='自動（'+mealHungerThreshold(c)+'）';
 $('rateOutput').hidden=true;$('rateNotice').hidden=true;$('rateRecoveryMetrics').innerHTML='';
 try{
  const r=mealRecovery(c);
  $('rateRecoveryMetrics').innerHTML=metric('補正後の栄養',fmt(r.nutrition))+metric('回復量（上限前）',fmt(r.satiety))+metric('1食の実回復量（仮定）',fmt(r.recovery));
  const f=mealFrequency(c);
  rateResult=f;
  $('rateDaily').textContent=ratePrecise(f.mealsPerDay)+' 食 / 日';
  $('rateInterval').textContent=ratePrecise(1/f.mealsPerDay)+' 日に1食（平均）';
  const goal=Number(c.goal);$('rateMetrics').innerHTML=metric('1日の空腹度増加（期待値）',ratePrecise(f.hungerPerDay))+((Number.isInteger(goal)&&goal>=1&&goal<=MAX_MEALS)?metric(fmt(goal)+'食にかかる日数',ratePrecise(goal/f.mealsPerDay)+'日'):'');
  const items=[];
  if(c.mode==='branch'){
   items.push(['非リアルタイムの住民処理','24時間 × 2/3 = 16 / 日']);
  }else{
   items.push(['PCに対する行動頻度（基準間隔比）',ratePrecise(f.relativeSpeed)+'倍'],['日付1分のフレーム数',fmt(f.framesPerMinute)],['通常ターン / 日',ratePrecise(f.normalTicks)],['通常ターン由来の空腹度 / 日',ratePrecise(f.normalTicks/150)]);
   if(f.move)items.push(['1移動の経過時間',fmt(f.move.minutesPerMove)+'分'],['1移動の強制ターン数',fmt(f.move.forcedTicksPerMove)],['移動回数 / 日',ratePrecise(f.movesPerDay)],['強制ターン / 日',ratePrecise(f.forcedTicks)],['強制ターン由来の空腹度 / 日',ratePrecise(f.forcedTicks/150)],['通常時間 / 移動による経過時間',ratePrecise(f.normalMinutes)+'分 / '+ratePrecise(f.forcedMinutes)+'分']);
  }
  $('rateBreakdown').innerHTML=items.map(([k,v])=>'<div class="trace-item"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');
  $('rateChart').hidden=c.mode!=='region';
  if(c.mode==='region')$('rateChartForced').style.width=(100*f.forcedTicks/(f.normalTicks+f.forcedTicks))+'%';
  $('rateApplyForecast').disabled=!forecastAnalysis;
  $('rateOutput').hidden=false;
 }catch(e){$('rateNotice').textContent=e.message;$('rateNotice').hidden=false}
}
$('rateMode').onchange=()=>{const m=val('rateMode');if(m==='region'&&val('rateWho')==='faction')$('rateWho').value='party';if(m==='branch')$('rateWho').value='faction';renderMealRate()};
$('rateWho').onchange=()=>{if(val('rateWho')==='faction'&&val('rateMode')==='region')$('rateMode').value='normal';if(val('rateWho')!=='faction'&&val('rateMode')==='branch')$('rateMode').value='normal';renderMealRate()};
for(const [k,suffix] of Object.entries(rateFields)){if(k==='mode'||k==='who')continue;const node=$('rate'+suffix);node.oninput=renderMealRate;node.onchange=renderMealRate}
for(const suffix of Object.values(rateChecks))$('rate'+suffix).onchange=renderMealRate;
$('rateFromSim').onclick=()=>{
 try{
  const meal=getMeal(),c=charState();
  if(val('eatMode')==='drink'||meal.id==='bloodsample'||c.anorexia||c.agent)throw Error('飲用・血液サンプル・拒食症・エージェントは頻度計算の対象外です。');
  $('rateWho').value=c.isPC?'pc':c.party?'party':'faction';
  const p=autoMealPolicy(c,val('autoMode'));
  // Automatic party NPC eligibility is 60 even on the world map. Preserve the
  // world-map frequency default, and transfer explicitly selected InstantEat (66).
  const mode=val('autoMode');
  $('rateMode').value=p.id==='branch'?'branch':p.id==='region'||(mode==='auto'&&c.party)?'region':'normal';
  $('rateNutrition').value=String(get(meal.ele,10));$('rateHunger').value=p.threshold===mealHungerThreshold(rateConfig())?'':String(p.threshold);$('rateGoal').value=val('meals');
  for(const k of ['heavy','light','north'])$('rate'+rateFields[k]).value=String(c[k]??0);
  const flags={cannibal:c.cannibal,vampire:c.vampire,iron:c.iron,humanFood:get(meal.ele,708)>0,bloodFood:get(meal.ele,710)>0,undead:get(meal.ele,709)>0,decayed:checked('decayed')};
  for(const [k,v] of Object.entries(flags))$('rate'+rateChecks[k]).checked=!!v;
  renderMealRate();
 }catch(e){$('rateNotice').textContent=e.message;$('rateNotice').hidden=false}
};
$('rateImportSettings').onclick=()=>{
 try{
  let x=JSON.parse(val('rateSettingsJSON').trim());if(typeof x==='string')x=JSON.parse(x);if(!x||typeof x!=='object'||Array.isArray(x))throw Error('JSONオブジェクトが必要です。');
  let count=0;
  for(const k of ['secsPerHour','baseActTime','defaultPace','regionSpeed','pcSpeed','travel','travelFactor','fps']){
   if(x[k]===undefined)continue;if(typeof x[k]!=='number'||!Number.isFinite(x[k]))throw Error(k+' に数値を指定してください。');
   let v=x[k];if(k==='travel')v=Math.max(-20,v);if(k==='travelFactor')v=Math.max(-5,v);
   $('rate'+rateFields[k]).value=String(v);count++;
  }
  if(typeof x.ignoreWeather==='boolean'){$('rateIgnoreWeather').checked=x.ignoreWeather;count++}
  if(!count)throw Error('該当する設定項目がありません。');
  $('rateImportStatus').textContent=count+'項目を反映しました。';renderMealRate();
 }catch(e){$('rateImportStatus').textContent='読み込み失敗：'+e.message}
};
$('rateApplySim').onclick=()=>{if(!rateResult)return;$('mealsPerDay').value=String(rateResult.mealsPerDay);switchTab('sim');calculate()};
$('rateApplyForecast').onclick=()=>{if(!rateResult||!forecastAnalysis)return;$('forecastRate').value=String(rateResult.mealsPerDay);resetForecastResult();switchTab('forecast')};

buildInputs();updateAutoModes();refreshDB();loadData();renderMealRate();
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
