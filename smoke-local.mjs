// DOM stub for wiring and initialization; does not test layout or actual browser behavior.
import fs from 'node:fs';
import fixture from './fixture.mjs';
import assert from 'node:assert/strict';
const nodes=new Map();
const attr=(tag,k)=>tag.match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"'))?.[1];
function parse(html){
 for(let m of html.matchAll(/<(input|textarea|select|button|div|span|strong|section|main|output|tbody|h3|dialog|h2|p|progress|small|canvas)\b([^>]*\bid="[^"]+"[^>]*)>/g)){
  let id=attr(m[2],'id'),n=nodes.get(id)||new Node(id);
  if(m[1]==='select'){let body=html.slice(m.index+m[0].length).split('</select>')[0],options=[...body.matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)];let o=options.find(x=>/\bselected\b/.test(x[1]))||options[0];if(o)n.value=attr(o[1],'value')??o[2];}
  else n.value=attr(m[2],'value')??'';
  n.checked=/\bchecked\b/.test(m[2]);nodes.set(id,n);
 }
}
class Node{
 constructor(id){this.id=id;this.value='';this.checked=false;this.textContent='';this.style={};this.classList={toggle(){},add(){},contains(){return false}}}
 set innerHTML(v){this._html=v;parse(v)}
 get innerHTML(){return this._html??''}
 addEventListener(){}
 insertAdjacentHTML(_,v){this.innerHTML+=v}
}
parse(fs.readFileSync(new URL('./index.html',import.meta.url),'utf8'));
globalThis.document={getElementById:id=>nodes.get(id)||null,querySelectorAll:()=>[],body:new Node('body')};
globalThis.localStorage={getItem:()=>null,setItem(){}};
globalThis.fetch=async()=>{throw Error('offline test')};
const {loadData}=await import('./app.mjs');
await new Promise(r=>setTimeout(r,100));
assert.match(nodes.get('growthResult').innerHTML,/筋力/);
assert.match(nodes.get('growthHeading').textContent,/100食/);
for(const id of ['directCrafted','directFresh','human','dining','cannibal','vampire','iron','decayed','anorexia','field','leftover'])assert.equal(nodes.get(id).checked,false,id);
assert.equal(nodes.get('eatGourmet').value,'0');
assert.equal(nodes.get('showFoodEnc').checked,true);
nodes.get('human').checked=true;nodes.get('dining').checked=true;nodes.get('eatGourmet').value='3';nodes.get('reset').onclick();
assert.equal(nodes.get('human').checked,false);assert.equal(nodes.get('dining').checked,false);assert.equal(nodes.get('eatGourmet').value,'0');

assert.match(nodes.get('metrics').innerHTML,/44/);
assert.match(nodes.get('hungerLabel').textContent,/66/);
assert.match(nodes.get('trace').innerHTML,/空腹ボーナス（有効栄養）<\/span><strong>1\.1×<\/strong>/);
assert.equal(nodes.has('refill'),false);
assert.equal(nodes.has('hunger'),false);
assert.match(nodes.get('growthResult').innerHTML,/% → /);
assert.doesNotMatch(nodes.get('warnings').innerHTML,/指定シード/);
assert.equal(nodes.has('version'),false);
assert.equal(nodes.has('theme'),false);
assert.equal(nodes.has('reload'),false);
assert.doesNotMatch(fs.readFileSync(new URL('./index.html',import.meta.url),'utf8'),/class="logo"|最新版を再取得/);
assert.match(nodes.get('dataStatus').textContent,/最新版を確認できません/);
assert.equal(nodes.get('dataStatus').hidden,false);
const csv=rows=>{const keys=[...new Set(rows.flatMap(x=>Object.keys(x)))];const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';return [keys.join(','),...rows.map(r=>keys.map(k=>esc(r[k])).join(','))].join('\n')};
let urls=[];
globalThis.fetch=async url=>{urls.push(url);let text;if(url.endsWith('index.json'))text=JSON.stringify([{channel:'nightly',version:'EA 23.365',slug:'EA-23.365'},{channel:'stable',version:'EA 24.001',slug:'EA-24.001'},{channel:'nightly',version:'EA 23.366',slug:'EA-23.366'}]);else if(url.endsWith('meta.json'))text=JSON.stringify({channel:'nightly',version:'EA 23.366'});else{const k=url.split('/').at(-1).replace('.csv','');text=csv(fixture[k]||[])}return {ok:true,text:async()=>text}};
await loadData();
assert.match(nodes.get('dataStatus').textContent,/23.366/);
assert.match(nodes.get('dataStatus').textContent,/未検証/);
assert.equal(nodes.get('dataStatus').hidden,false);
assert.match(nodes.get('warnings').innerHTML,/23.366/);
assert.equal(urls.slice(1).every(x=>x.includes('/v/EA-23.366/')),true);
console.log('UI initialization, light-only controls, latest Nightly and version-mismatch warning (DOM stub) OK');

// The successful matching Nightly import must leave no supplemental status text or space.
globalThis.fetch=async url=>{let text;if(url.endsWith('index.json'))text=JSON.stringify([{channel:'nightly',version:'EA 23.365',slug:'EA-23.365'}]);else if(url.endsWith('meta.json'))text=JSON.stringify({channel:'nightly',version:'EA 23.365'});else{const k=url.split('/').at(-1).replace('.csv','');text=csv(fixture[k]||[])}return {ok:true,text:async()=>text}};
await loadData();
assert.equal(nodes.get('dataStatus').hidden,true);
assert.equal(nodes.get('dataStatus').textContent,'');
console.log('Normal import status hidden; warnings preserved.');
for(const id of ['recipeMeal','recipeSearch','inputMode','catalog','verify','runtimeTrace','editDialog'])assert.equal(nodes.has(id),false,id);
assert.ok(nodes.has('forecast'));assert.ok(nodes.has('savedList'));
console.log('Removed recipe/catalog/verification pages; forecast and saved dish controls present.');
// Large simulations yield to the UI and can be cancelled; completed results
// only become exportable when the requested run finishes.
nodes.get('meals').value='1000000';nodes.get('reset').onclick();
assert.equal(nodes.get('calcProgressPanel').hidden,false);
assert.equal(nodes.get('simOutput').hidden,true);
assert.equal(nodes.get('download').disabled,true);
await new Promise(r=>setTimeout(r,30));
nodes.get('calcAction').onclick();
assert.match(nodes.get('calcProgressText').textContent,/中止/);
assert.equal(nodes.get('download').disabled,true);
await new Promise(r=>setTimeout(r,20));
nodes.get('meals').value='10001';nodes.get('calcAction').onclick();
const deadline=Date.now()+10000;
while(!nodes.get('calcProgressPanel').hidden&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
assert.equal(nodes.get('calcProgressPanel').hidden,true);
assert.equal(nodes.get('simOutput').hidden,false);
assert.equal(nodes.get('download').disabled,false);
assert.match(nodes.get('growthHeading').textContent,/10,001食/);
console.log('Large calculation progress, cancellation, restart and compact-result rendering verified (DOM stub).');
// Graph cards and applied bonus are wired to the simulation result (DOM stub).
nodes.get('meals').value='100';nodes.get('reset').onclick();
assert.match(nodes.get('growthBars').innerHTML,/growthChart_70/);
assert.doesNotMatch(nodes.get('growthBars').innerHTML,/growthChart_71/);
assert.match(nodes.get('growthIntervalBars').innerHTML,/10食あたりの主能力上昇量/);
assert.match(nodes.get('growthIntervalBars').innerHTML,/intervalChart_70/);
assert.doesNotMatch(nodes.get('growthIntervalBars').innerHTML,/intervalChart_71/);
assert.equal(nodes.get('effectiveDaysBonus').textContent,'自動：100%');
nodes.get('days').value='1000';nodes.get('calcAction').onclick();
assert.equal(nodes.get('effectiveDaysBonus').textContent,'自動：130%');
nodes.get('daysBonus').value='155';nodes.get('calcAction').onclick();
assert.equal(nodes.get('effectiveDaysBonus').textContent,'手動：155%');
nodes.get('food_70').value='0';nodes.get('calcAction').onclick();
assert.match(nodes.get('growthBars').innerHTML,/成長した主能力はありません/);
assert.doesNotMatch(nodes.get('growthBars').innerHTML,/<canvas/);
assert.equal(nodes.get('growthIntervalBars').innerHTML,'');
console.log('Growth graph filters and live applied days bonus verified (DOM stub).');
nodes.get('reset').onclick();
nodes.get('who').value='party';
nodes.get('days').value='119';
nodes.get('mealsPerDay').value='0.142';
nodes.get('meals').value='25';
nodes.get('calcAction').onclick();
assert.equal(nodes.get('effectiveDaysBonus').textContent,'自動：103% → 106%');
assert.match(nodes.get('hungerLabel').textContent,/60/);
assert.doesNotMatch(nodes.get('warnings').innerHTML,/NPCは/);
nodes.get('autoMode').value='region';nodes.get('calcAction').onclick();
assert.match(nodes.get('hungerLabel').textContent,/66/);
nodes.get('autoMode').value='auto';nodes.get('calcAction').onclick();
assert.match(nodes.get('mealTiming').textContent,/169\.014.*119 → 288/);
assert.equal(nodes.get('mealTiming').hidden,false);
nodes.get('reset').onclick();
assert.equal(nodes.get('mealsPerDay').value,'');
assert.equal(nodes.get('mealTiming').hidden,true);
console.log('Dynamic day bonus UI and reset verified (DOM stub).');

// Upload 25 generated trace records, choose a group and calculate using the latest state.
const {syntheticRecords}=await import('./test-trace.mjs');
const {packTraceRecord}=await import("./trace-format.mjs");
const traceRecords=syntheticRecords().map((r,i)=>i%2===0?packTraceRecord(r):r);
nodes.get('forecastFiles').files=traceRecords.map((r,i)=>({name:'trace-'+i+'.json',text:async()=>JSON.stringify(r)}));
await nodes.get('forecastFiles').onchange();
assert.match(nodes.get('forecastFileStatus').textContent,/25件の記録/);
assert.equal(nodes.get('forecastGroupPanel').hidden,false);
assert.equal(nodes.get('forecastRate').value,'0.2');
nodes.get('forecastMeals').value='100';await nodes.get('forecastRun').onclick();
assert.equal(nodes.get('forecastOutput').hidden,false);
assert.equal(nodes.get('forecastExport').disabled,false);
assert.doesNotMatch(nodes.get('forecastResultNotes').innerHTML,/NPCの食事歴・会話乱数/);
assert.match(nodes.get('forecastResultMetrics').innerHTML,/500日/);
assert.match(nodes.get('forecastGraphs').innerHTML,/forecastChart_70/);
assert.doesNotMatch(nodes.get('forecastGraphs').innerHTML,/forecastChart_71/);
assert.match(nodes.get('forecastIntervalBars').innerHTML,/予測分のみ/);
assert.match(nodes.get('forecastIntervalBars').innerHTML,/forecastIntervalChart_70/);
assert.doesNotMatch(nodes.get('forecastIntervalBars').innerHTML,/forecastIntervalChart_71/);
nodes.get('forecastClear').onclick();
assert.equal(nodes.get('forecastGroupPanel').hidden,true);
assert.equal(nodes.get('forecastOutput').hidden,true);
const dropFiles=traceRecords.slice(0,2).map((r,i)=>({name:'drop-'+i+'.json',text:async()=>JSON.stringify(r)}));
const dropZone=nodes.get('forecastDrop');
let prevented=false, stopped=false;
const dragEvent={dataTransfer:{types:['Files'],files:dropFiles},preventDefault(){prevented=true},stopPropagation(){stopped=true}};
dropZone.ondragover(dragEvent);
assert.equal(prevented,true);assert.equal(dragEvent.dataTransfer.dropEffect,'copy');
prevented=false;
await dropZone.ondrop(dragEvent);
assert.equal(prevented,true);assert.equal(stopped,true);
assert.equal(nodes.get('forecastFiles').value,'');
assert.match(nodes.get('forecastFileStatus').textContent,/2件の記録/);
assert.doesNotMatch(nodes.get('forecastWarnings').innerHTML,/20件未満/);
nodes.get('forecastMeals').value='10';await nodes.get('forecastRun').onclick();
assert.equal(nodes.get('forecastOutput').hidden,false);
assert.doesNotMatch(nodes.get('forecastResultNotes').innerHTML,/予測は食事による成長のみ/);
nodes.get('forecastClear').onclick();
console.log('Forecast file picker and multiple-file drag/drop (v1/v2), group selection, frequency, result, charts, short traces and clear (DOM stub) verified.');
// Frequency page: no clock settings are invented; the independent calculator can import real settings.
assert.ok(nodes.has('frequency'));
assert.equal(nodes.get('rateHunger').placeholder,'自動（60）');
nodes.get('rateWho').value='pc';nodes.get('rateWho').onchange();
assert.equal(nodes.get('rateHunger').placeholder,'自動（66）');
nodes.get('rateWho').value='party';nodes.get('rateWho').onchange();
assert.match(nodes.get('rateNotice').textContent,/secsPerHour/);
assert.equal(nodes.get('rateOutput').hidden,true);
nodes.get('rateNutrition').value='72';nodes.get('rateHeavy').value='5';nodes.get('rateNorth').value='3';nodes.get('rateNorth').oninput();
assert.match(nodes.get('rateRecoveryMetrics').innerHTML,/36/);
nodes.get('rateSettingsJSON').value=JSON.stringify({secsPerHour:6,baseActTime:.3,defaultPace:.3,regionSpeed:.5,pcSpeed:100,fps:60,travel:0,travelFactor:0,ignoreWeather:false});
nodes.get('rateImportSettings').onclick();
assert.equal(nodes.get('rateOutput').hidden,false);
assert.match(nodes.get('rateBreakdown').innerHTML,/強制ターン/);
const slowRate=Number.parseFloat(nodes.get('rateDaily').textContent);
nodes.get('rateSpeed').value='1000';nodes.get('rateSpeed').oninput();
assert.ok(Number.parseFloat(nodes.get('rateDaily').textContent)>slowRate);
nodes.get('rateApplySim').onclick();assert.ok(+nodes.get('mealsPerDay').value>0);
nodes.get('rateFromSim').onclick();assert.equal(nodes.get('rateNutrition').value,nodes.get('directNutrition').value);
nodes.get('who').value='party';nodes.get('autoMode').value='auto';nodes.get('rateFromSim').onclick();
assert.equal(nodes.get('rateMode').value,'region');
assert.equal(nodes.get('rateHunger').placeholder,'自動（60）');
assert.equal(nodes.get('rateHunger').value,'');
nodes.get('autoMode').value='region';nodes.get('rateFromSim').onclick();
assert.equal(nodes.get('rateMode').value,'region');
assert.equal(nodes.get('rateHunger').value,'66');
nodes.get('rateMode').value='branch';nodes.get('rateMode').onchange();assert.equal(nodes.get('rateRuntime').hidden,true);assert.match(nodes.get('rateBreakdown').innerHTML,/16/);
nodes.get('rateMode').value='normal';nodes.get('rateMode').onchange();assert.equal(nodes.get('rateRegion').hidden,true);assert.equal(nodes.get('rateOutput').hidden,false);
console.log('Frequency tab: settings input, speed, transfer to simulation, and separate scene conditions (DOM stub).');

// Portable input JSON: actual download blob, independent scopes, exact round trip and invalid import.
let downloadedBlob,downloadedName;
const originalCreateURL=URL.createObjectURL,originalRevokeURL=URL.revokeObjectURL;
URL.createObjectURL=b=>{downloadedBlob=b;return 'blob:presets-test'};
URL.revokeObjectURL=()=>{};
document.createElement=tag=>({click(){downloadedName=this.download}});
const exportPreset=async scope=>{nodes.get('presetScope').value=scope;downloadedBlob=null;nodes.get('presetExport').onclick();assert.ok(downloadedBlob,nodes.get('presetStatus').textContent);assert.equal(downloadedName,'elin-food-'+scope+'-inputs.json');return JSON.parse(await downloadedBlob.text())};
const importPreset=async data=>{nodes.get('presetFile').files=[{name:'inputs.json',text:async()=>JSON.stringify(data)}];await nodes.get('presetFile').onchange()};
const change=(id,v)=>{nodes.get(id).value=String(v)};
const tick=(id,v)=>{nodes.get(id).checked=v};
nodes.get('reset').onclick();
for(const [id,v] of Object.entries({who:'party',autoMode:'region',meals:31,mealsPerDay:.142,minutes:3,seed:19,days:288,daysBonus:'',slowFood:2,heavy:5,light:1,north:3,eatGourmet:3,height:365,weight:279,godCount:2,littleCount:3,worldTime:4000,cannibalUntil:5000,directNutrition:72,directQuality:3,traitUnit:'display',directOrigin:'fish',directBlood:12,directCollagen:22,directCatechin:3,directExtra:'{"758":1}',elementOrder:'10,73,70,758',bless:'blessed',eatMode:'food',food_70:13,pot_71:7,c_70_base:-48,c_70_source:73,c_71_vPotential:30,c_71_sourcePotential:5,c_71_temp:278,c_71_xp:106,c_71_maxXP:1000,c_200_base:2,c_306_xp:''}))change(id,v);
for(const id of ['directCrafted','directFresh','directHuman','directUndead','decayed','leftover','dining','field','human','cannibal','vampire','iron','anorexia','fixedWeight','mutant','agent'])tick(id,true);
tick('showFoodEnc',false);
const allPreset=await exportPreset('all');
assert.equal(allPreset.schema,'elin-food-simulator-input-v1');
assert.equal(allPreset.character.fields.daysBonus,null);
assert.equal(allPreset.character.attributes['70'].base,-48);
assert.equal(allPreset.food.traits['70'].food,13);
assert.equal(allPreset.simulation.fields.mealsPerDay,.142);
assert.equal(allPreset.result,undefined);
const foodPreset=await exportPreset('food');
const charPreset=await exportPreset('character');
assert.equal(foodPreset.character,undefined);
assert.equal(charPreset.food,undefined);
nodes.get('reset').onclick();change('directNutrition',1);change('directExtra','');tick('showFoodEnc',true);change('meals',99);
await importPreset(allPreset);
assert.deepEqual(await exportPreset('all'),allPreset);
assert.match(nodes.get('effectiveDaysBonus').textContent,/自動/);
assert.match(nodes.get('unitNote').textContent,/換算段階/);
// Food only must leave character and scenario untouched.
change('c_70_base',123);change('minutes',77);change('directNutrition',11);
await importPreset(foodPreset);
assert.equal(nodes.get('c_70_base').value,'123');
assert.equal(nodes.get('minutes').value,'77');
assert.deepEqual(await exportPreset('food'),foodPreset);
// Character only must preserve food; test the same drop handler as the file picker.
change('directNutrition',23);change('c_70_base',999);
let presetDropPrevented=false;
await nodes.get('presetDrop').ondrop({dataTransfer:{types:['Files'],files:[{name:'char.json',text:async()=>JSON.stringify(charPreset)}]},preventDefault(){presetDropPrevented=true},stopPropagation(){}});
assert.equal(presetDropPrevented,true);
assert.equal(nodes.get('directNutrition').value,'23');
assert.deepEqual(await exportPreset('character'),charPreset);
// Malformed preset and a trace JSON must not overwrite any fields.
const beforeBad=await exportPreset('all');
const malformed=structuredClone(allPreset);malformed.character.attributes['77'].xp='bad';
await importPreset(malformed);
assert.match(nodes.get('presetStatus').textContent,/読み込み失敗/);
assert.deepEqual(await exportPreset('all'),beforeBad);
await importPreset(traceRecords[0]);
assert.match(nodes.get('presetStatus').textContent,/入力設定JSONではありません/);
assert.deepEqual(await exportPreset('all'),beforeBad);
await nodes.get('presetDrop').ondrop({dataTransfer:{types:['Files'],files:[{name:'1.json'},{name:'2.json'}]},preventDefault(){},stopPropagation(){}});
assert.match(nodes.get('presetStatus').textContent,/1件ずつ/);
URL.createObjectURL=originalCreateURL;URL.revokeObjectURL=originalRevokeURL;
console.log('Input JSON: download, full/food/character round trips, empty values, exact decimal fields, drag/drop, atomic rejection and trace separation verified (DOM stub).');
