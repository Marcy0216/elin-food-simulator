import {normalizeTraceRecord} from './trace-format.mjs?v=0.9.6';
// Independent model of the reference methods, not game code or assets.
export const ATTRS = [{id:70,name:'筋力',alias:'STR'},{id:71,name:'耐久',alias:'END'},{id:72,name:'器用',alias:'DEX'},{id:73,name:'感覚',alias:'PER'},{id:74,name:'学習',alias:'LER'},{id:75,name:'意志',alias:'WIL'},{id:76,name:'魔力',alias:'MAG'},{id:77,name:'魅力',alias:'CHA'}];
const trunc=Math.trunc, F=Math.fround, mul=(a,b)=>F(F(a)*F(b)), div=(a,b)=>F(F(a)/F(b)), clamp=(v,a,b)=>Math.min(Math.max(v,a),b);
export const RULES=Object.freeze({
 nightly:{name:'EA 23.365 Nightly',dataVersion:'EA 23.365',slug:'EA-23.365',commit:'5c3fa636390a702e90851829f74757bdf7642ebc'}
});
// Public archive index: choose the highest Nightly build number (including patch numbers).
export function latestNightly(index) {
  if (!Array.isArray(index)) throw Error('公開バージョン一覧が不正です');
  const entries=index.filter(x=>x?.channel==='nightly'&&typeof x.version==='string'&&typeof x.slug==='string'&&/^EA-[0-9]+\.[0-9]+(?:-[a-zA-Z0-9-]+)?$/.test(x.slug));
  if(!entries.length)throw Error('Nightlyの公開データが見つかりません');
  const nums=x=>x.version.match(/\d+/g)?.map(Number)||[];
  const cmp=(a,b)=>{const A=nums(a),B=nums(b);for(let i=0;i<Math.max(A.length,B.length);i++){let d=(A[i]??0)-(B[i]??0);if(d)return d}return String(a.releaseDate??'').localeCompare(String(b.releaseDate??''))};
  return entries.reduce((a,b)=>cmp(a,b)>=0?a:b);
}
export const i32=x=>x|0, imul=Math.imul, idiv=(a,b)=>{if(!b)throw Error('C# integer division by zero');return trunc(a/b)|0};
const iadd=(a,b)=>i32(a+b), fadd=(a,b)=>F(F(a)+F(b)), fsub=(a,b)=>F(F(a)-F(b)), ftoi=x=>Number.isFinite(x)&&x>=-2147483648&&x<2147483648?(trunc(x)|0):-2147483648;
export const effectivePotential=s=>i32((s.minPotential??80)+(s.vPotential??0)+(s.sourcePotential??0)+(s.temp??0));
export const inherentPotential=s=>i32((s.minPotential??80)+(s.vPotential??0)+(s.sourcePotential??0));
export const attributeWithoutLink=s=>i32(s.base+(s.source??0));
// ElementContainer.ModExp: recomputed from the current, mutable attribute each call.
export const expDenominator=s=>iadd(100,imul(Math.max(0,attributeWithoutLink(s)),25));
export const attenuationAt100=s=>div(100,expDenominator(s));
export const hungerPhase=x=>[0,1,1,2,2,2,3,3,4,5][ftoi(clamp(div(mul(10,x),100),0,9))];

// Automatic food eligibility, not a simulation of NPC jobs/movement or elapsed turns.
// In regions, party auto-eat is tested after PC movement (>65); idle AI and simulated
// residents use hunger phase 3 (the stats sheet puts it at 60). NPC traces also
// show meals at 60–61 while on the world map; default NPCs to idle eligibility.
export function autoMealPolicy(char, mode='auto'){
  const party=char.isPC||char.party;
  const id=mode==='auto'?(char.isPC?'region':'idle'):mode;
  if(id==='region'){
    if(!party)throw Error('ワールドマップの自動食事はプレイヤー・パーティメンバーが対象です');
    return {id,threshold:66,label:'ワールドマップ移動後の自動食事',condition:'空腹度 > 65',source:'Chara',delay:'移動後に判定',chance:1};
  }
  if(id==='idle'){
    if(char.isPC)throw Error('通常NPCのAI食事はプレイヤーの自動食事とは異なります');
    const n=char.party?10:100;
    return {id,threshold:60,label:'NPC通常AI',condition:'空腹フェーズ ≥ 3',source:'AI_Idle',delay:'1/'+n+' の探索判定・移動・食事時間による遅れあり',chance:1/n};
  }
  if(id==='branch'){
    if(char.isPC||char.party||!char.faction)throw Error('拠点の不在時食事はパーティ外の所属拠点住民が対象です');
    return {id,threshold:60,label:'拠点住民の不在時シミュレーション',condition:'空腹フェーズ ≥ 3',source:'FactionBranch',delay:'対象時間処理で空腹増加後に判定',chance:2/3};
  }
  throw Error('不明な自動食事方式');
}

export const curve=(a,start,step,rate=75)=>{if(a<=start)return trunc(a);for(let i=0;i<10;i++){let p=start+i*step;if(a<=p)break;a=p+trunc((a-p)*rate/100)}return trunc(F(a))};
export const qualityCap=(skill,lv,recipeLv=0)=>{let d=lv-skill;return d>0?(d<5?0:-(d-4)*10):trunc(curve(-d,10,20,80)/10)*10+10+(recipeLv>0?trunc(F(Math.sqrt(F(recipeLv-1))))*10:0)};
export function random(seed=1){
  // System.Random (legacy subtractive algorithm), initialized from a specific signed int seed.
  const max=2147483647, arr=Array(56).fill(0);let mj=i32(161803398-Math.abs(seed===-2147483648?max:i32(seed)));arr[55]=mj;let mk=1;
  for(let i=1;i<55;i++){let k=21*i%55;arr[k]=mk;mk=i32(mj-mk);if(mk<0)mk=iadd(mk,max);mj=arr[k]}
  for(let k=0;k<4;k++)for(let i=1;i<56;i++){arr[i]=i32(arr[i]-arr[1+(i+30)%55]);if(arr[i]<0)arr[i]=iadd(arr[i],max)}
  let a=0,b=21;const sample=()=>{if(++a>=56)a=1;if(++b>=56)b=1;let n=i32(arr[a]-arr[b]);if(n===max)n--;if(n<0)n=iadd(n,max);arr[a]=n;return n*(1/max)};
  return {rnd:n=>n>0?trunc(sample()*n):0, float:()=>F(sample()),half(n){let h=idiv(n,2);return iadd(h,this.rnd(h))}};
}
// A strict replay checks every modeled RNG method and argument. It never silently falls back to a seed.
export function replayRandom(tape){
  let at=0;
  const take=(kind,n,label)=>{let d=tape[at++];if(!d||d.kind!==kind||(n!==undefined&&d.arg!==n))throw Error('乱数トレース不一致 #'+at+' '+kind+'('+n+') '+label);if(!Number.isFinite(d.result)||kind==='float'&&(d.result<0||d.result>1)||kind==='rnd'&&(!Number.isInteger(d.result)||d.result<0||d.result>=Math.max(1,n))||kind==='half'&&(!Number.isInteger(d.result)||d.result<idiv(n,2)||d.result>idiv(n,2)+Math.max(0,idiv(n,2)-1)))throw Error('不正な乱数結果 #'+at);return d.result};
  return {rnd:(n,label)=>take('rnd',n,label),float:label=>F(take('float',1,label)),half:(n,label)=>take('half',n,label),finish(){if(at!==tape.length)throw Error('未使用の乱数トレース '+(tape.length-at)+'件')},get consumed(){return at}};
}
export const get=(e,id)=>Number(e?.[id]??0);
function assign(e,id,x){if(x===0)delete e[id];else e[id]=x}
function add(e,id,x){assign(e,id,get(e,id)+x)}
function addMaterialSource(e,mat,defs,parseElements,rows){for(const [id,v] of Object.entries(parseElements(rows[mat]?.elements))){if(+id===10||defs[id]?.trait)add(e,id,v>0&&+id!==2&&defs[id]?.trait?Math.min(v,60):v)}return e}
export function parseCSV(raw){
  raw=raw.replace(/^\uFEFF/,'');let rows=[],row=[],s='',q=false;
  for(let i=0;i<raw.length;i++){let c=raw[i];if(q){if(c==='"'&&raw[i+1]==='"'){s+='"';i++}else if(c==='"')q=false;else s+=c}else if(c==='"')q=true;else if(c===','){row.push(s);s=''}else if(c==='\n'){row.push(s.replace(/\r$/,''));rows.push(row);row=[];s=''}else s+=c}
  if(s||row.length){row.push(s.replace(/\r$/,''));rows.push(row)}const header=rows.shift()||[];
  return rows.filter(r=>r.length>1).map(r=>Object.fromEntries(header.map((h,i)=>[h,r[i]??''])));
}
const split=s=>String(s??'').split(',').map(x=>x.trim()).filter(Boolean);
export function makeDB(tables,version){
  const elements={},aliases={},categories={},materials={},materialRows={};
  for(const x of tables.elements??[]){let tags=split(x.tag),food=split(x.foodEffect),id=Number(x.id);if(!Number.isInteger(id))continue;let d={id,alias:x.alias,name:x.name_JP||x.name||x.alias,tags,food,primary:food.length>0&&(tags.includes('primary')||tags.includes('foodpot')),trait:tags.includes('trait'),noInherit:tags.includes('noInherit'),parent:x.aliasParent,parentFactor:Number(x.parentFactor)||0,type:x.type,category:x.category};elements[id]=d;aliases[x.alias]=id}
  for(const c of tables.categories??[])categories[c.id]={name:c.name_JP||c.name||c.id,parent:c._parent};
  for(const m of tables.materials??[]){materials[m.alias??m.id]=split(m.tag);materialRows[m.alias??m.id]=m}
  const parseElements=s=>{let e={};for(let p of split(s)){let [alias,val='1']=p.split('/');let id=aliases[alias]??(isFinite(+alias)?+alias:undefined);if(id!==undefined&&Number.isFinite(+val))assign(e,id,trunc(+val))}return e};
  const below=(cat,target)=>{for(let guard=0;cat&&guard<40;guard++,cat=categories[cat]?.parent){if(cat===target)return true}return false};
  const things=[],allThings=tables.things??[];
  for(const x of allThings){
    let sourceEle=parseElements(x.elements),e={...sourceEle},tags=split(x.tag),bonus={};
    for(const t of tags){let [p,a,v]=t.split('/');if(p==='craft_bonus'&&aliases[a]!==undefined&&Number.isFinite(+v))add(bonus,aliases[a],+v)}
    let isFood=below(x.category,'food')||below(x.category,'drink')||/^Food|^Drink/.test(x.trait)||get(e,10)>0;
    if(!isFood)continue;
    addMaterialSource(e,x.defMat,elements,parseElements,materialRows);
    let mode=below(x.category,'drink')?'drink':(below(x.category,'meal')||x.trait?.startsWith('FoodMeal'))?'food':'general';
    let origin=below(x.category,'meat')?'meat':below(x.category,'fish')?'fish':below(x.category,'dough')?'dough':'other';
    things.push({id:x.id,name:x.name_JP||x.name||x.id,nameEn:x.name,category:x.category,mode,origin,trait:x.trait,ele:e,sourceEle,bonus,tags,lv:+x.LV||0,components:split(x.components).filter(v=>v!=='-'),factory:x.factory,material:x.defMat,inheritFood:below(x.category,'food')||below(x.category,'drink')||below(x.category,'seed')||['pasture','grass'].includes(x.id)});
  }
  const thingById=Object.fromEntries(things.map(x=>[x.id,x]));
  const recipes=things.filter(t=>t.components.length&&t.factory&&t.factory!=='none').map(t=>({...t,slots:t.components.map(parseSlot)}));
  // Factory processing is a separate recipe path; retain explicit type and source.
  for(const r of tables.recipes??[]){let p=thingById[r.thing];if(!p)continue;let slots=[r.ing1,r.ing2,r.ing3].filter(Boolean).map(s=>({text:s,id:s.split(',')[0],alternates:s.split(',').slice(1),cat:true,optional:false,count:1}));
    if(slots.length)recipes.push({...p,id:'process:'+r.id,productId:p.id,name:p.name+'（'+r.factory+'）',factory:r.factory,mode:r.type==='Food'?'food':r.type==='Drink'?'drink':'general',slots,processing:true})}
  const db={version,elements,aliases,categories,materials,materialRows,things,thingById,recipes,below,parseElements,
    charaRows:Object.fromEntries((tables.charas??[]).map(x=>[x.id,x])),
    raceRows:Object.fromEntries((tables.races??[]).map(x=>[x.id,x])),
    jobRows:Object.fromEntries((tables.jobs??[]).map(x=>[x.id,x]))};
  for(const c of Object.values(db.charaRows)){
    const r=db.raceRows[c.race];if(!r)continue;
    const ids=['_egg','egg_fertilized'];
    if(c.id==='bubble_pudding')ids.push('milk_custard');
    else if(['marshmallow_monster','marshmallow_king'].includes(c.id))ids.push('marshmallow_nama');
    else {
      ids.push('dattamono');
      if(split(r.corpse)[0]==='_meat'&&c.id!=='titan_iron')ids.push('_meat','meat_marble');
    }
    for(const id of ids){const item=makeAnimalFood(db,id,c.id);if(item){things.push(item);thingById[item.id]=item}}
  }
  for(const id of ['_meat','meat_marble','dattamono','_egg','egg_fertilized']){
    const t=thingById[id];if(t){t.genericAnimal=true;t.name+='（由来未指定）'}
  }
  return db;
}
// Model Card.MakeFoodFrom at the pinned Nightly. Source contributions remain
// distinct from the generated vBase: SetBase replaces vBase, not Element.Value.
// This generates a source-defined individual; arbitrary live equipment/feats
// and runtime changes require actual source traits or final food values.
export function makeAnimalFood(db,baseId,charaId,options={}){
  const t=db.thingById[baseId],c=db.charaRows[charaId],r=db.raceRows[c?.race];
  if(!t||!r)return null;
  const meat=db.below(t.category,'meat'),egg=baseId==='marshmallow_nama'||db.below(t.category,'egg'),milk=db.below(t.category,'milk'),marble=baseId==='meat_marble';
  const level=options.level??(+c.LV||1),rarity=options.rarity??(+c.quality||0),pcFaction=!!options.pcFaction,unique=rarity===4;
  const human=split(r.tag).includes('human')||split(c.tag).includes('human'),undead=split(r.tag).includes('undead')||split(c.tag).includes('undead');
  const material=options.material||c.defMat||r.material||t.material,src={...(t.sourceEle??t.ele)},b={};
  // All these non-equipment foods only inherit material nutrition and trait elements.
  addMaterialSource(src,material,db.elements,db.parseElements,db.materialRows);
  let factor=Number(split(r.food)[0])||0;
  if(marble)factor+=100;
  if(meat&&unique&&pcFaction)factor=-100;
  const statFood=a=>idiv(imul(idiv(imul(a,a),5),factor),100)-10+idiv(factor,10);
  if(meat){
    assign(b,70,statFood(+r.STR||0));if(marble)assign(b,440,statFood(+r.END||0));
    assign(b,71,trunc(clamp(fsub(fadd(idiv(factor,10),F(Math.sqrt(+r.height||0))),10),1,60)));
    if(human)assign(b,708,1);if(undead)assign(b,709,1);
  }else if(egg)assign(b,444,statFood(+r.LER||0));
  // Race/job and Chara source food traits. Current qualifying sheet entries are
  // level-independent. Explicit live traits can replace that baseline entirely.
  const canCopy=id=>{let d=db.elements[id];return d&&(d.category==='food'||d.tags.includes('foodEnc')||d.trait)};
  const sourceTraits={};
  for(const row of [r,db.jobRows[c.job],c])for(const [id,v] of Object.entries(db.parseElements(row?.elements)))if(canCopy(id))add(sourceTraits,id,v);
  for(const [id,v] of Object.entries(options.traits??sourceTraits))if(canCopy(id)&&!(egg&&+id===1229))assign(b,id,v);
  const raceMap=Object.fromEntries(ATTRS.map(a=>[a.id,+r[a.alias]||0]));
  for(const [id,v] of Object.entries(db.parseElements(r.elements)))if(db.elements[id]?.tags.includes('primary'))raceMap[id]=v;
  // List.Sort receives at most eight main attributes, for which .NET uses
  // insertion sort (ties preserve the ordered source dictionary).
  const primary=Object.entries(raceMap).sort((a,b)=>b[1]-a[1]);
  for(const [id,v] of primary.slice(0,meat?1:egg||milk?2:3))assign(b,id,idiv(imul(v,v),4));
  if(undead)add(b,73,r.id==='undeadgod'?-90:-20);
  let quality=curve(Math.max(level-(+c.LV||1),0),10,10,80)+(rarity>=2?60:0);
  if(meat&&pcFaction&&unique)quality=0;
  if(quality>0)add(b,2,quality);
  const ele={...src};for(const [id,v] of Object.entries(b))add(ele,id,v);
  const name=(c.name_JP||c.name||c.id)+'の'+t.name.replace('（由来未指定）','');
  return {...t,id:'animal:'+baseId+':'+charaId,baseId,name,nameEn:(c.name||c.id)+' '+(t.nameEn||baseId),
    genericAnimal:false,material,ele,animalOrigin:{id:charaId,race:c.race,level,sourceLevel:+c.LV||1,rarity,pcFaction,material},weight:(+r.height||0)*4+100};
}
export function parseSlot(text){let [main,...alt]=text.split('|'),[head,n]=main.split('/'),[key,tag]=head.split('@'),cat=key.includes('#'),optional=key.includes('+');key=key.replace(/^[#$+]+/,'');return {text,id:key,alternates:alt,cat,optional,count:Number(n)||1,tag}}
export function slotsFor(recipe,gourmet,creative){let s=recipe.slots.map(x=>({...x}));if(recipe.mode==='food'&&!recipe.processing){if(creative&&s[0])s[0].creative=true;if(gourmet>=2&&s.length<3&&!s.some(x=>x.id==='seasoning'))s.push({text:'+#seasoning',id:'seasoning',cat:true,optional:true,count:1,alternates:[]})}return s}
export function matchesSlot(t,s,db){if(!t)return false;if(s.creative&&get(t.ele,10)>0&&!['seasoning','meal','drink'].some(k=>db.below(t.category,k))&&!t.trait?.includes('FishSlice'))return true;if(s.tag&&!db.materials[t.material]?.includes(s.tag))return false;return [s.id,...s.alternates].some(k=>s.cat?db.below(t.category,k):(t.baseId??t.id)===k||t.origin===k||(db.categories[k]&&db.below(t.category,k)))}
export function mix({recipe,slots,db,gourmet=0,creative=false,cap=999,mode=recipe.mode}){
  const productId=recipe.productId||recipe.id, e={...recipe.ele},source={...recipe.ele},defs=db.elements,food=mode==='food',drink=mode==='drink',noMix=recipe.tags.includes('noMix')||mode==='nomix',isValid=id=>{let d=defs[id];if(d?.noInherit)return false;if(food||drink)return id==2||d?.trait||d?.food.length;if(mode==='general')return d?.trait||(d?.food.length&&recipe.inheritFood);return false};
  if(!noMix)for(const id of Object.keys(e))if(+id!==914&&+id!==915&&e[id]>=0&&(defs[id]?.noInherit||isValid(id)))delete e[id];
  for(const [id,v] of Object.entries(recipe.bonus))add(e,id,v);
  const n=slots.length,nut=drink?trunc(100/Math.max(1,n)):100-(n-1)*5-(gourmet>=3?10:0);
  if(food)assign(e,10,5);if(drink)assign(e,10,0);
  const rowDetails=[];
  for(const ing of slots){if(!ing){rowDetails.push({name:'空欄',nutrition:0});continue}const el=ing.ele;
    for(const [id,v] of Object.entries(el)){if(!isValid(id)||(noMix&&+id!==2))continue;let val=v;if((food||drink)&&defs[id]?.primary){if(productId==='lunch_dystopia')val=-val;if(creative&&val>500)val=500;add(e,id,val)}else{const old=i32(get(e,id)-get(source,id));if((old<=0&&val<0&&val<old)||(val>0&&val>old))assign(e,id,val)}}
    let delta=food?trunc(get(el,10)*nut/100):drink?Math.ceil(div(mul(get(el,10),nut),100)):0;
    if(food||drink)add(e,10,delta);rowDetails.push({name:ing.name,nutrition:delta});
  }
  if(recipe.trait?.includes('FoodFishSlice')&&slots[0]){assign(e,10,trunc(get(slots[0].ele,10)/4));assign(e,707,1)}
  if(get(e,2)>cap)assign(e,2,cap);if(productId==='zassouni')add(e,10,6);
  if(get(e,762)>0)assign(e,10,Math.max(1,get(e,10)+trunc(get(e,762)/5)));
  if(creative&&food&&db.below(recipe.category,'meal'))assign(e,764,1);
  return {...recipe,id:productId,ele:e,crafted:true,origin:food?'other':recipe.origin,nutFactor:nut,rowDetails};
}
export function defaultChar(){
  let attrs=Object.fromEntries(ATTRS.map(a=>[a.id,{base:20,source:0,vPotential:20,sourcePotential:0,minPotential:80,temp:0,xp:0,maxXP:1000,canGainExp:true,useExpMod:true,usePotential:true}]));
  for(let id of [200,306])attrs[id]={base:0,source:0,vPotential:0,sourcePotential:0,minPotential:100,temp:0,xp:0,maxXP:1000,canGainExp:false,useExpMod:true,usePotential:true};
  return {hunger:80,isPC:true,party:true,faction:true,factionOrMinion:true,agent:false,human:false,days:0,daysBonus:null,slowFood:0,gourmet:0,cannibal:false,vampire:false,iron:false,anorexia:false,light:0,heavy:0,north:0,godCount:0,littleCount:0,cannibalUntil:0,worldTime:0,attrs};
}
function normalizeChar(char){
  let c=structuredClone(char);
  for(let [id,s] of Object.entries(c.attrs)){
    s.minPotential??=(+id>=70&&+id<=79?80:100);
    s.sourcePotential??=0;s.vPotential??=s.pot==null?0:i32(s.pot-s.minPotential-s.sourcePotential);delete s.pot;
    s.maxXP??=1000;s.temp??=0;s.xp??=0;s.source??=0;s.usePotential??=true;s.useExpMod??=true;
  }
  c.faction??=c.isPC||c.party;c.factionOrMinion??=c.faction;c.worldTime??=0;
  return c;
}
const has=(e,id)=>get(e,id)>0;
function flagOrder(food){
  // Object keys in JavaScript sort numeric IDs. Use explicitly captured dictionary enumeration order.
  const ids=Object.keys(food.ele).map(Number), order=food.order??ids, set=new Set(order);
  if(order.some(id=>!Number.isInteger(id))||set.size!==order.length)throw Error('Element処理順に不正なID・重複があります');
  return [...order.filter(id=>Object.hasOwn(food.ele,id)),...ids.filter(id=>!set.has(id))];
}
function rollHalf(rng,n,label){
  if(rng.half)return rng.half(n,label);let h=idiv(n,2);return iadd(h,rng.rnd(h,label));
}
export function daysBonus(c){return c.daysBonus??(c.factionOrMinion?iadd(100,curve(imul(idiv(c.days??0,100),3),100,20,70)):100)}
function normalizeSkill(s,id){return s.canGainExp??(+id>=70&&+id<=79||attributeWithoutLink(s)>0)}
// Only the state transitions inside ProcNutrition, independent from FoodEffect.Proc/ProcDrink wrapper.
export function nutritionStep(food,char,{rate,fill,decayed=false,channel='nightly',replay=false},db,rng,owned=false){
  const rules=RULES[channel];if(!rules)throw Error('Unknown version '+channel);
  const c=owned?char:normalizeChar(char),e=food.ele,raw={},gained={},temp={},events=[],limits={},calls=[],rolls=[];
  let eff=c.anorexia?F(.01):div(mul(rate,fill),10);
  const rollInt=(n,label)=>{let result=rng.rnd(n,label);rolls.push({kind:'rnd',arg:n,result,label});return result};
  const rollFloat=label=>{let result=rng.float(label);rolls.push({kind:'float',arg:1,result,label});return result};
  const rollPot=(n,label)=>{let result=rollHalf(rng,n,label);rolls.push({kind:'half',arg:n,result,label});return result};
  const exp=(id,a,chain=false)=>{
    let s=c.attrs[id];a=F(a);
    if(a===0||c.dead||!s||!normalizeSkill(s,id)){return}
    let call={kind:'exp',id,chain,input:a,before:{...s}},val=a;
    calls.push(call);raw[id]=(raw[id]||0)+a;
    if(val>0){
      if(!chain)val=div(mul(val,daysBonus(c)),100);
      if(s.useExpMod!==false){
        const denominator=expDenominator(s),potential=clamp(s.usePotential===false?100:effectivePotential(s),10,1000);
        call.denominator=denominator;call.potentialUsed=potential;call.expMultiplier=div(potential,denominator);
        val=div(mul(val,potential),denominator);call.beforeRounding=val;
        // rndf is drawn even for an integer or zero after positive-input scaling.
        if(rollFloat('exp.round:'+id)<F(val%1))val=fadd(val,1);
      }
      let d=db.elements[id],parent=db.aliases[d?.parent];
      if(!chain&&parent!=null&&d.parentFactor>0&&parent!==+id&&c.attrs[parent]&&normalizeSkill(c.attrs[parent],parent))
        exp(parent,clamp(div(mul(val,d.parentFactor),100),1,1000),true);
    }
    const maxXP=s.maxXP;
    const delta=ftoi(clamp(val,F(imul(-maxXP,10)),F(imul(maxXP,10))));
    gained[id]=(gained[id]||0)+delta;s.xp=iadd(s.xp,delta);
    if(s.xp>=maxXP){
      let excess=i32(s.xp-maxXP);s.base=iadd(s.base,1);
      // AttbMain inherits Element and is not Skill; only skills have the additional character XP roll.
      if((id===200||id===306)&&!replay){rollInt(5,'skill.levelxp:'+id);events.push('技能レベルアップによるキャラLv/フィート・信仰リンクの変動は別途検証')}
      s.xp=clamp(idiv(excess,2),0,idiv(s.maxXP,2));
      if(s.temp>0)s.temp=Math.max(0,i32(s.temp-idiv(s.temp,4)-rollInt(5,'exp.tempDecay:'+id)-5));
      else if(s.temp<0)s.temp=Math.min(0,i32(s.temp+idiv(-s.temp,4)+rollInt(5,'exp.tempDecay:'+id)+5));
    }else if(s.xp<0){
      if(attributeWithoutLink(s)<=1)s.xp=0;
      else{s.base=i32(s.base-1);s.xp=Math.max(idiv(s.maxXP,2),iadd(s.maxXP,s.xp))}
    }
    call.adjusted=val;call.delta=delta;call.after={...s};
  };
  const potential=(id,v)=>{
    let s=c.attrs[id];if(!s){events.push('厳密計算対象外: 潜在対象のElementが未設定 '+id);return}
    let before={...s},prev=s.temp,n=iadd(ftoi(div(v,5)),1),half=idiv(n,2),lo=half,hi=iadd(half,Math.max(0,half-1)),scale=x=>idiv(imul(x,100),Math.max(100,idiv(imul(prev,2),3)));
    let roll=rollPot(n,'potential:'+id),delta=scale(roll);
    s.temp=Math.min(1000,iadd(s.temp,delta));temp[id]=(temp[id]||0)+(s.temp-prev);
    let l=limits[id]||[0,0];limits[id]=[l[0]+Math.min(1000-prev,scale(lo)),l[1]+Math.min(1000-prev,scale(hi))];
    calls.push({kind:'potential',id,input:delta,v,roll,before,after:{...s}});
  };
  const permanent=(id,delta)=>{
    let s=c.attrs[id];if(!s)return;let before={...s};s.vPotential=Math.min(1000,iadd(s.vPotential,delta));calls.push({kind:'permanent',id,input:delta,before,after:{...s}});
  };
  const modWeight=(delta,ignoreLimit=false)=>{
    if(!delta||c.fixedWeight)return;
    if(!Number.isInteger(c.weight)||!Number.isInteger(c.height)){events.push('体重・身長未入力のため体重の変化は未算出');return}
    let w=BigInt(c.weight),h=BigInt(c.height);
    if(ignoreLimit||(w>h*h*18n/25000n&&w<h*h*24n/10000n)){let n=w*BigInt(100+delta)/100n+(delta>0?1n:-1n);c.weight=Number(n<1n?1n:n>999999999n?999999999n:n)}
  };
  const bad=(decayed||has(e,709))&&!c.iron;
  if(bad){
    [-300,-300,-200,-200,-200,500,-200,-300].forEach((v,i)=>exp(70+i,v));
    events.push('腐敗・不浄：固定経験値（通常特性無効）')
  }else for(const id of flagOrder(food)){
    let d=db.elements[id],x=get(e,id);if(!d){
      if(x)events.push('未知Element: '+id);continue
    }
    // Equivalence to ListValidTraits(true,false) for normal food, with exact override from runtime.
    if(!d.food.length||((food.validTraits&& !food.validTraits.includes(id))||(!food.validTraits&&d.primary&&!d.trait&&(!food.showFoodEnc&&food.showFoodEnc!==undefined||x===0))))continue;
    let [type,alias,w]=d.food,target=db.aliases[alias]??id,v=mul(eff,Math.min(x,10000));
    switch(type){
      case'exp':exp(target,idiv(imul(ftoi(mul(v,w===undefined?4:Number(w)||0)),2),3));break;
      case'pot':potential(target,v);break;
      case'catechin':potential(71,v);potential(75,v);modWeight(-rollPot(idiv(x,5),'weight.catechin'));break;
      case'gainWeight':modWeight(rollPot(x,'weight.gain'),true);break;
      case'loseWeight':modWeight(-rollPot(x,'weight.lose'),true);break;
      case'god':if((c.godCount??0)<10)for(const id of (c.attrOrder??ATTRS.map(a=>a.id)))permanent(id,2);exp(306,-1000);c.godCount=iadd(c.godCount??0,1);break;
      case'little':if((c.littleCount??0)<30)for(const id of (c.attrOrder??ATTRS.map(a=>a.id)))permanent(id,Math.max(5-idiv(c.littleCount??0,2),1));c.littleCount=iadd(c.littleCount??0,1);if(c.mutant)events.push('妹食：変異人のフィート変化は未実装');break;
      case'karma':if(c.party){c.karma=iadd(c.karma??0,-5);events.push('猫肉：カルマ -5（ゲーム側の上限・追加処理は未検証）')}break;
      case'slowDecay':case'sliced':case'-':break;
      case'poison':case'love':events.push('厳密計算対象外: '+d.name+'（状態・乱数・死亡等に影響）');break;
      default:events.push('厳密計算対象外: '+d.name);break;
    }
  }
  return {char:c,eff,raw,gained,temp,limits,calls,rolls,events};
}
export function eat(food,char,options,db,rng,owned=false){
  let c=owned?char:normalizeChar(char),e=food.ele,trace=[],events=[],bless=options.bless||'normal',drink=options.drink,quality=idiv(get(e,2),10),nut=clamp(get(e,10),0,10000);
  let rate=F(Math.max(.1,div(iadd(iadd(100,Math.min(imul(quality,10),100)),drink?0:((options.fresh?10:0)+(options.dining?10:0)+(food.crafted&&(options.pcGourmet??c.gourmet)>=3?5:0))),200)));
  const factor=(name,v)=>{rate=mul(rate,v);trace.push({name,value:v,rate})};
  trace.push({name:'品質・基本補正',value:rate,rate});
  const bad=(options.decayed||has(e,709))&&!c.iron,hasHuman=has(e,708);
  let fill=0,satiety=0;
  if(food.id==='bloodsample'&&!drink){
    return {char:c,eff:0,raw:{},gained:{},temp:{},limits:{},calls:[],rolls:[],rate:0,fill:0,satiety:0,trace:[],remaining:0,events:['bloodsample は栄養処理なし']};
  }
  if(drink){
    nut=Math.max(1,get(e,10));if(hungerPhase(c.hunger)<=0)nut=0;fill=F(nut);satiety=nut;
    if(!c.agent)c.hunger=clamp(i32(c.hunger-satiety),0,100);
  }else{
    // Flavor-talk randomness, if simulated, precedes the nutrition calls.
    if(c.faction&&!c.isPC&&!options.replay){
      if(c.numEaten!=null){let n=c.numEaten;if(n<2||c.favFood){if(n!==1&&!c.favFood)rng.rnd(4,'food.nice')}else if(n>3)rng.rnd(n,'food.bored')}
    }
    if(bless==='blessed')factor('祝福',1.5);if(bless==='cursed'||bless==='doomed')factor('呪い',.5);
    if(c.cannibal){if(hasHuman)factor('カンニバリズム（人肉）',1.3);else{factor('カンニバリズム（人肉以外）',.5);nut=idiv(nut,2)}}
    else if(hasHuman)factor('人肉',.5);
    if(c.vampire){if(has(e,710)){rate=mul(mul(rate,.1),iadd(get(e,710),10));trace.push({name:'血の糧',value:(get(e,710)+10)*.1,rate})}else nut=idiv(nut,10)}
    if(c.slowFood>0)factor('栄養満点',fadd(1,mul(c.slowFood,.3)));if(!c.isPC)factor('NPC',3);
    if(bad)nut=idiv(nut,2);else if(food.origin==='meat')factor('生肉',.7);else if(food.origin==='fish'&&c.human)factor('生魚',.9);else if(food.origin==='dough')factor('生粉',.9);
    fill=F(options.field?nut:Math.min(c.hunger,nut));if(hungerPhase(c.hunger)>=3){fill=mul(fill,1.1);trace.push({name:'空腹ボーナス（有効栄養）',kind:'fillMultiplier',value:1.1,rate})}
    let n=c.party?nut:imul(nut,2);
    satiety=Math.max(1,idiv(imul(n,iadd(100,imul(c.light??0,10))),iadd(iadd(100,imul(c.heavy??0,10)),imul(c.north??0,15))));
  }
  const n=nutritionStep(food,c,{rate,fill,decayed:options.decayed,channel:options.channel??'nightly',replay:options.replay},db,rng,true);c=n.char;events.push(...n.events);
  if(!drink&&!c.dead){
    if(!c.agent)c.hunger=clamp(i32(c.hunger-satiety),0,100);
    if(!options.replay&&hasHuman&&!c.cannibal){
      if(rng.rnd(c.human?5:20,'cannibal.gain')===0)c.cannibal=true;
      events.push('人肉：カンニバリズム獲得判定をモデル化。発狂等の追加効果は未検証');
    }
    if(hasHuman&&c.cannibal)c.cannibalUntil=iadd(c.worldTime??0,10080);
    else if(!hasHuman&&c.cannibal&&(c.cannibalUntil??0)<(c.worldTime??0))c.cannibal=false;
    if(c.anorexia){
      // Vomit independently performs negative experience calls and raises hunger; severe hunger damage is not predicted.
      for(let [id,a] of [[70,-50],[71,-75],[77,-100]]){
        let s=c.attrs[id];if(!s||c.dead)continue;let b={...s};s.xp=iadd(s.xp,a);if(s.xp<0){if(attributeWithoutLink(s)<=1)s.xp=0;else{s.base=i32(s.base-1);s.xp=Math.max(idiv(s.maxXP,2),iadd(s.maxXP,s.xp))}}
        n.raw[id]=(n.raw[id]||0)+a;n.gained[id]=(n.gained[id]||0)+a;n.calls.push({kind:'vomitExp',id,input:a,delta:a,before:b,after:{...s}})
      }
      if(hungerPhase(c.hunger)>=4)events.push('厳密計算対象外: 嘔吐時の飢餓ダメージ・死亡');
      if(!c.agent)c.hunger=clamp(iadd(c.hunger,30),0,100);
      events.push('拒食症：嘔吐の固定経験値低下と空腹度+30を計算。体重、条件追加、乱数は未検証');
    }
  }
  let remaining=0;
  if(!drink&&options.leftover&&!has(e,758)&&!has(e,1229)){let threshold=fadd(fill,5);if(F(get(e,10))>fadd(threshold,10))remaining=ftoi(Math.max(fsub(get(e,10),threshold),1))}
  for(let id of [753,754,755,756,760,761])if(has(e,id)||get(e,id)<0)events.push('厳密計算対象外: 食事の状態効果 ID '+id);
  return {...n,char:c,rate,fill,satiety,trace,events,remaining}
}
// One shared RNG and a continuously updated character, regardless of batch size.
export const MAX_MEALS=1000000;
export const FULL_HISTORY_LIMIT=10000;
export const GROWTH_SAMPLE_LIMIT=500;
export function growingAttributes(series){return ATTRS.filter((a,i)=>series.points.at(-1).values[i]>series.points[0].values[i]);}
// Exact checkpoints for N/10-meal growth, independent of the display sampling stride.
// Integer boundaries are floor(i*N/k), where k=min(10,N); stop at the actual completed meal on death.
export function createGrowthIntervalRecorder(meals,initialValues){
  const sections=Math.min(10,meals),points=[{meal:0,values:initialValues.slice()}];
  let index=1;
  return {points,requestedMeals:meals,record(completed,finished,readValues){
    if(completed!==Math.floor(index*meals/sections)&&!finished)return;
    if(completed<=points.at(-1).meal)return;
    points.push({meal:completed,values:readValues()});index++;
  }};
}
export function growthIntervalDeltas(series){
  return series.points.slice(1).map((point,i)=>{const prev=series.points[i];return {
    start:prev.meal,end:point.meal,values:point.values.map((v,j)=>v-prev.values[j])
  }});
}

// Decimal meal frequency is interpreted as an exact rational for whole-day
// boundaries, avoiding e.g. floor(7 / 0.07) == 99 from binary rounding.
export function mealSchedule(char,{meals=1,mealsPerDay=null,daysIncrease=0}={}){
  const startDays=Math.max(0,Math.min(2147483647,trunc(char.days??0)));
  const eligible=!char.isPC&&(char.factionOrMinion??char.faction??char.party);
  let elapsedAt=()=>null, wholeAt=()=>0;
  if(mealsPerDay!==null){
    if(typeof mealsPerDay!=='number'||!Number.isFinite(mealsPerDay)||mealsPerDay<=0)throw Error('1日当たりの食事回数は0より大きい数値で指定してください');
    const [mantissa,exponent='0']=String(mealsPerDay).toLowerCase().split('e');
    const [integer,fraction='']=mantissa.split('.');
    const shift=Number(exponent)-fraction.length;
    const numerator=BigInt(integer+fraction)*10n**BigInt(Math.max(0,shift));
    const denominator=10n**BigInt(Math.max(0,-shift));
    const wholeBig=i=>BigInt(i)*denominator/numerator;
    elapsedAt=i=>i/mealsPerDay;
    if(wholeBig(meals-1)>BigInt(2147483647-(eligible?startDays:0)))throw Error('食育の経過日数が範囲外です');
    wholeAt=i=>Number(wholeBig(i));
  }else{
    // Legacy v0.7.1 config remains usable for earlier saved cases/tests.
    if(!Number.isSafeInteger(daysIncrease)||daysIncrease<0||daysIncrease>2147483647-startDays)throw Error('同行日数の増加量が範囲外です');
    if(meals>1&&daysIncrease)wholeAt=i=>Math.floor(i*daysIncrease/(meals-1));
  }
  return {startDays,elapsedAt,daysAt:i=>eligible?startDays+wholeAt(i):startDays};
}

export function createSimulationRunner(food,char,opt,db,{meals=1,seed=1,autoMode='auto',minutes=0,daysIncrease=0,mealsPerDay=null,retainHistory=meals<=FULL_HISTORY_LIMIT}={}){
  if(!Number.isSafeInteger(meals)||meals<1||meals>MAX_MEALS)throw Error('食事回数は1～1,000,000回で指定してください');
  let rng=random(seed),c=normalizeChar(char),history=[],totals={},totalGained={},events=new Set(),completed=0,last=null,first=null;
  const policy=autoMealPolicy(c,autoMode);c.hunger=policy.threshold;
  const schedule=mealSchedule(c,{meals,mealsPerDay,daysIncrease});
  const stride=Math.ceil(meals/GROWTH_SAMPLE_LIMIT),points=[];
  const readValues=()=>ATTRS.map(a=>c.attrs[a.id]?.base??0);
  const sample=()=>points.push({meal:completed,values:readValues()});sample();
  const intervalRecorder=createGrowthIntervalRecorder(meals,readValues());
  const done=()=>completed>=meals||completed>0&&!!c.dead;
  function advance(count=1){
    for(let i=0;i<count&&!done();i++){
      let hungerIncrease=0;
      // Full-history mode preserves the previous meal snapshot. In compact mode
      // the runner owns one mutable character and snapshots the first meal only.
      if(completed>0){
        if(retainHistory)c={...c};
        const previous=c.hunger;
        c.hunger=Math.max(previous,policy.threshold);
        hungerIncrease=c.hunger-previous;
        c.worldTime=iadd(c.worldTime??0,minutes);
      }
      c.days=schedule.daysAt(completed);
      const hungerBefore=c.hunger;
      let result=eat(food,c,opt,db,rng,!retainHistory);c=result.char;
      result.hungerBefore=hungerBefore;result.hungerIncrease=hungerIncrease;
      for(const [id,v] of Object.entries(result.raw))totals[id]=(totals[id]||0)+v;
      for(const [id,v] of Object.entries(result.gained))totalGained[id]=(totalGained[id]||0)+v;
      result.events.forEach(x=>events.add(x));
      if(retainHistory)history.push(result);
      else if(completed===0)first=structuredClone(result);
      last=result;completed++;
      if(completed%stride===0||done())sample();
      intervalRecorder.record(completed,done(),readValues);
    }
    return completed;
  }
  function result(){
    if(!done())throw Error('計算は完了していません');
    return {char:c,history:retainHistory?history:(completed===1?[last]:[first,last]),totals,totalGained,events:[...events],autoMeal:policy,requestedMeals:meals,completedMeals:completed,elapsedDays:schedule.elapsedAt(Math.max(0,completed-1)),growthSeries:{stride,points},growthIntervals:{requestedMeals:meals,points:intervalRecorder.points},historyMode:retainHistory?'full':'first-last'};
  }
  return {advance,result,get done(){return done()},get completed(){return completed},total:meals};
}
export function simulate(food,char,opt,db,config={}){
  const runner=createSimulationRunner(food,char,opt,db,config);runner.advance(runner.total);return runner.result();
}

// Runtime trace replay verifies actual ProcNutrition input and output, not a generated "golden" result.
export function validateRuntimeTrace(record,db){
  record=normalizeTraceRecord(record);
  if(record.schema!=='elin.foodtrace.v1')throw Error('対応していない検証形式です');
  let channel=record.channel, rules=RULES[channel];if(!rules)throw Error('未知のゲーム版');
  const n=record.nutrition;if(!n)throw Error('ProcNutrition の記録がありません');
  let rng=replayRandom(n.rng),result=nutritionStep(n.food,n.before,{rate:n.rate,fill:n.fill,decayed:n.decayed,channel,replay:true},db,rng);
  rng.finish();
  let mismatches=[], checked=0;
  for(let [id,after] of Object.entries(n.after.attrs)){let pred=result.char.attrs[id];if(!pred){mismatches.push({id:Number(id),key:'element',expected:'あり',actual:'なし'});continue}for(let key of ['base','source','vPotential','sourcePotential','temp','xp']){checked++;if(pred[key]!==after[key])mismatches.push({id:Number(id),key,expected:after[key],actual:pred[key]})}}
  for(let id of Object.keys(result.char.attrs))if(!(id in n.after.attrs))mismatches.push({id:Number(id),key:'element',expected:'なし',actual:'あり'});
  const stateKeys=['hunger','godCount','littleCount','weight','dead','cannibal','cannibalUntil'];for(let key of stateKeys)if(n.after[key]!==undefined){checked++;if(n.after[key]!==result.char[key])mismatches.push({id:null,key,expected:n.after[key],actual:result.char[key]})}
  if(n.calls){let actual=n.calls.filter(x=>['exp','potential','permanent'].includes(x.kind)),pred=result.calls.filter(x=>['exp','potential','permanent'].includes(x.kind));if(actual.length!==pred.length)mismatches.push({id:null,key:'calls.length',expected:actual.length,actual:pred.length});for(let i=0;i<Math.min(actual.length,pred.length);i++){for(let key of ['kind','id','input']){checked++;if((key==='input'&&actual[i].kind==='exp'?F(pred[i][key])!==F(actual[i][key]):pred[i][key]!==actual[i][key]))mismatches.push({id:actual[i].id,key:'call '+i+' '+key,expected:actual[i][key],actual:pred[i][key]})}}}
  let wrapper=null;
  if(record.before&&record.food&&record.options){
    // Predict the outer Proc without external RNG; verify the arguments entering ProcNutrition, not all side effects.
    try{let rr=replayRandom(n.rng),predictor=eat(record.food,record.before,{...record.options,channel,replay:true},db,rr);rr.finish();wrapper={rateExpected:n.rate,rateActual:predictor.rate,fillExpected:n.fill,fillActual:predictor.fill};for(let k of ['rate','fill']){checked++;if(F(wrapper[k+'Expected'])!==F(wrapper[k+'Actual']))mismatches.push({id:null,key:'wrapper.'+k,expected:wrapper[k+'Expected'],actual:wrapper[k+'Actual']})}
    if(record.after){for(let key of stateKeys)if(record.after[key]!==undefined){checked++;if(record.after[key]!==predictor.char[key])mismatches.push({id:null,key:'wrapper.'+key,expected:record.after[key],actual:predictor.char[key]})}
      for(let [id,state] of Object.entries(record.after.attrs)){let p=predictor.char.attrs[id];if(!p){mismatches.push({id:Number(id),key:'wrapper.element',expected:'あり',actual:'なし'});continue}for(let k of ['base','source','vPotential','sourcePotential','temp','xp']){checked++;if(p[k]!==state[k])mismatches.push({id:Number(id),key:'wrapper.'+k,expected:state[k],actual:p[k]})}}
      for(let id of Object.keys(predictor.char.attrs))if(!(id in record.after.attrs))mismatches.push({id:Number(id),key:'wrapper.element',expected:'なし',actual:'あり'});
    }}
    catch(e){wrapper={error:e.message};mismatches.push({id:null,key:'wrapper',expected:'計算可能',actual:e.message})}
  }
  return {checked,mismatches,result,wrapper,complete:record.versionVerified===true&&mismatches.length===0&&!!wrapper&&!wrapper.error&&!!record.after&&Array.isArray(n.calls)&&!result.events.some(x=>x.startsWith('厳密計算対象外')||x.startsWith('未知Element'))};
}
