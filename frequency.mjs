// Hunger/meal frequency model for EA 23.365 Nightly (5c3fa636).
// The steady-state clock assumes constant frame delta, speed, food supply and PC actions.
// No random sequence or full AI is reproduced; actual pre-meal hunger can be supplied.
const RATE_F=Math.fround;
function rateNumber(x,name,min,max,integer=false){
  if(x===null||x===undefined||String(x).trim()==='')throw Error(name+'を入力してください。');
  let n=Number(x);
  if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(name+'は'+min+'〜'+max+'の'+(integer?'整数':'数値')+'で入力してください。');
  return n;
}
// Party NPCs may eat through their normal AI even on a world map.
export const mealHungerThreshold=c=>c.mode==='region'&&c.who==='pc'?66:60;
export function mealRecovery(c){
  let n=rateNumber(c.nutrition,'栄養',0,10000,true);
  const heavy=rateNumber(c.heavy,'大食いLv',0,10000,true),light=rateNumber(c.light,'少食Lv',0,10000,true),north=rateNumber(c.north,'北の国からLv',0,10000,true);
  if(c.cannibal&&!c.humanFood)n=Math.trunc(n/2);
  if(c.vampire&&!c.bloodFood)n=Math.trunc(n/10);
  if((c.decayed||c.undead)&&!c.iron)n=Math.trunc(n/2);
  const nutrition=n, party=c.who==='pc'||c.who==='party';
  n*=party?1:2;
  // Match FoodEffect.Proc's positive integer division and multiplication.
  const satiety=Math.max(1,Math.trunc(Math.imul(n,100+10*light)/(100+10*heavy+15*north)));
  const threshold=mealHungerThreshold(c);
  const hunger=(c.hunger===''||c.hunger==null)?threshold:rateNumber(c.hunger,'食前空腹度',1,100,true);
  return {nutrition,satiety,hunger,threshold,recovery:Math.min(satiety,hunger)};
}
export function clockFramesPerMinute(secsPerHour,delta){
  const threshold=RATE_F(RATE_F(secsPerHour)/60), step=RATE_F(delta);
  // GameUpdater.Update: dateTimer += delta; if (dateTimer > threshold) dateTimer=0.
  // Accumulate as float32, including the strict > and the discarded remainder.
  if(!(step>0))return Infinity;
  let t=0;
  for(let frames=1;frames<=1000000;frames++){
    t=RATE_F(t+step);
    if(t>threshold)return frames;
  }
  throw Error('ゲーム内1分当たりのフレーム数が大きすぎます。');
}
export function regionMoveParameters(c){
  const travel=rateNumber(c.travel,'旅歩き（240）',-20,214748364,true);
  const travelFactor=rateNumber(c.travelFactor,'Element 407',-5,10000000,true);
  const basePace=rateNumber(c.defaultPace,'defaultActPace',0.0001,1000);
  const regionSpeed=rateNumber(c.regionSpeed,'regionSpeed',0.0001,1000);
  let cost=30,pace=basePace;
  if(c.burden==='3')pace*=1.5;
  if(c.burden==='4')pace*=2;
  if(!c.ignoreWeather){
    if(c.weather==='rain')cost+=5;
    if(c.weather==='heavyRain'){cost+=10;pace*=1.5}
    if(c.weather==='snow')cost+=10;
    if(c.weather==='heavySnow'){cost+=15;pace*=1.5}
  }
  if(c.terrain==='48'){cost+=20;pace*=1.8}
  const a=travel*10, sq=Math.trunc(RATE_F(Math.sqrt(RATE_F(Math.abs(a))))), root=a<0?-sq:sq;
  const num2=Math.trunc(cost*100/(100+root+travelFactor*5));
  const pcMoveInterval=Math.min(pace,basePace*3)*regionSpeed;
  return {num2,minutesPerMove:num2*6,forcedTicksPerMove:num2*4,pcMoveInterval};
}
export function mealFrequency(c){
  const rec=mealRecovery(c);
  if(c.mode==='branch'){
    if(c.who==='party'||c.who==='pc')throw Error('拠点の非リアルタイム処理ではパーティ外の住民を指定してください。');
    return {...rec,normalTicks:null,forcedTicks:null,hungerPerDay:16,mealsPerDay:16/rec.recovery,normalMinutes:null,forcedMinutes:null,relativeSpeed:null};
  }
  if(c.mode!=='region'&&c.mode!=='normal')throw Error('食事する場面を選択してください。');
  if(c.mode==='region'&&c.who!=='pc'&&c.who!=='party')throw Error('ワールドマップの同行移動ではPCまたはパーティメンバーを指定してください。');
  const pcSpeed=rateNumber(c.pcSpeed,'PCの速度',1,2147483647,true);
  const speed=c.who==='pc'?pcSpeed:rateNumber(c.speed,'キャラの速度',1,2147483647,true);
  const fps=rateNumber(c.fps,'FPS',1,10000),gameSpeed=rateNumber(c.gameSpeed,'倍速',1,5);
  if(![1,2,5].includes(gameSpeed))throw Error('倍速は1・2・5から選択してください。');
  const turbo=rateNumber(c.turbo,'追加速度倍率',0.001,1000);
  const secsPerHour=rateNumber(c.secsPerHour,'secsPerHour',0.0001,100000);
  const baseActTime=rateNumber(c.baseActTime,'baseActTime',0.0001,1000);
  const delta=RATE_F(RATE_F(Math.min(1/fps,.1))*RATE_F(gameSpeed*turbo));
  const framesPerMinute=clockFramesPerMinute(secsPerHour,delta);
  const relativeSpeed=Math.min(10,speed/pcSpeed);
  const actTime=c.who==='pc'?baseActTime:RATE_F(RATE_F(baseActTime)*Math.max(RATE_F(.1),RATE_F(pcSpeed/speed)));
  let movesPerFrame=0,move=null,pcActAverage=baseActTime;
  if(c.mode==='region'){
    move=regionMoveParameters(c);
    const share=rateNumber(c.moveShare,'移動中の割合',0,100)/100;
    movesPerFrame=share*delta/move.pcMoveInterval;
    // In the continuous-move part, PC Chara.Tick uses the interval set by _Move.
    // The remainder is ordinary PC actions with baseActTime.
    if(c.who==='pc')pcActAverage=share/move.pcMoveInterval+(1-share)/baseActTime;
  }
  const normalMinutesPerFrame=1/framesPerMinute;
  const forcedMinutesPerFrame=move?movesPerFrame*move.minutesPerMove:0;
  const framesPerDay=1440/(normalMinutesPerFrame+forcedMinutesPerFrame);
  const movesPerDay=framesPerDay*movesPerFrame;
  const normalTicks=(c.mode==='region'&&c.who==='pc')?framesPerDay*delta*pcActAverage:framesPerDay*delta/actTime;
  const forcedTicks=move?movesPerDay*move.forcedTicksPerMove:0;
  const normalMinutes=framesPerDay*normalMinutesPerFrame,forcedMinutes=framesPerDay*forcedMinutesPerFrame;
  const hungerPerDay=(normalTicks+forcedTicks)/150;
  return {...rec,actTime,relativeSpeed,delta,framesPerMinute,normalMinutes,forcedMinutes,normalTicks,forcedTicks,movesPerDay,move,hungerPerDay,mealsPerDay:hungerPerDay/rec.recovery};
}
