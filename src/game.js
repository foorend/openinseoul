import { PUBLIC_DISTRICTS } from './public-data.js';
import {roomSpec,inspectSpace,footprint,inside,starterLayout,placementCheck} from './space.js';
import {getArea,marketMetrics,leaseFor} from './market.js';
export const VERSION = 2;
export const WAGE = 10320;
export const ITEMS = {
  counter: {name:'주문 카운터',cost:400000,color:'#32665b'},
  machine: {name:'커피 작업대',cost:1800000,color:'#b0c3bb'},
  table: {name:'2인 테이블',cost:240000,color:'#d6a56a'},
  plant: {name:'초록 화분',cost:80000,color:'#598064'},
  oven: {name:'베이킹 오븐',cost:2200000,color:'#b79d80',stage:1},
  stove: {name:'조리 작업대',cost:2600000,color:'#92a6a5',stage:2},
};
export const MENUS = [
  {name:'오늘의 커피',price:4500,cost:1100,stage:0},
  {name:'우유 커피',price:5500,cost:1700,stage:0},
  {name:'소금 버터빵',price:4000,cost:1400,stage:1},
  {name:'제철 채소 한 접시',price:11000,cost:3800,stage:2},
  {name:'버섯 솥밥',price:13000,cost:4500,stage:2},
];
export const ROLES = [
  {name:'바리스타',description:'제조 처리량 +24명',multiplier:1.15},
  {name:'홀 담당',description:'응대 처리량 +18명',multiplier:1},
  {name:'베이커',description:'베이커리 운영 · 처리량 +20명',multiplier:1.25,stage:1},
  {name:'조리 담당',description:'음식점 운영 · 처리량 +22명',multiplier:1.3,stage:2},
];
export const CAMPAIGN = [
  {name:'골목의 첫 커피',type:'커피 전문점',text:'작은 가게의 동선을 만들고, 첫 달의 단골을 만나세요.',goal:'월 손익 흑자 · 만족도 70 이상 · 응대한 손님 300명',equipment:'machine',role:0,menu:0},
  {name:'빵 굽는 아침',type:'베이커리 카페',text:'오븐과 베이커를 들이고, 커피 옆에 갓 구운 빵을 놓으세요.',goal:'월 손익 흑자 · 만족도 72 이상 · 빵 판매 100개',equipment:'oven',role:2,menu:2},
  {name:'저녁까지 머무는 곳',type:'음식점',text:'주방과 홀의 호흡을 맞춰 동네의 한 끼를 책임지세요.',goal:'월 손익 흑자 · 만족도 74 이상 · 음식 판매 100개',equipment:'stove',role:3,menu:3},
];
export const PERIODS = ['아침 준비와 첫 주문','점심 피크','오후와 마감'];
export const DECISIONS = [
  {title:'첫 주문이 들어옵니다',text:'주문대 앞의 손님과 제조 작업을 함께 살펴보세요. 이번 시간에 어디에 집중할까요?',choices:[['speed','제조를 돕기','처리량 +24명 · 만족 +1'],['care','손님 맞이하기','만족 +9 · 처리량 +6'],['promote','골목에 시음 내기','방문 +25% · 비용 4만원/대표일']]},
  {title:'점심 주문이 몰립니다',text:'주문 속도를 높일지, 한 잔의 완성도를 지킬지 결정하세요.',choices:[['speed','빠르게 주문 소화','처리량 +24명 · 만족 +1'],['quality','한 잔씩 꼼꼼하게','만족 +12 · 처리량 −8'],['care','대기 손님 응대','만족 +9 · 처리량 +6']]},
  {title:'옆 골목 가게의 할인 소식',text:'경쟁 가게가 오늘 할인에 나섰습니다. 가격표를 조정하거나 우리 가게의 서비스로 대응하세요.',choices:[['discount','이번 시간 10% 할인','방문 +18% · 판매가 −10%'],['quality','품질로 기억 남기기','만족 +12 · 처리량 −8'],['speed','포장 주문 집중','처리량 +24명 · 만족 +1']]},
  {title:'다시 찾아온 손님',text:'단골이 새 메뉴를 묻습니다. 메뉴 탭에서 구성을 바꾼 뒤 이번 영업을 이어가세요.',choices:[['care','취향을 듣고 추천','만족 +9 · 처리량 +6'],['promote','시음으로 소개하기','방문 +25% · 비용 4만원/대표일'],['speed','평소처럼 빠르게','처리량 +24명 · 만족 +1']]},
];
const clamp = (n,a,b)=>Math.max(a,Math.min(b,n));
export function rent(district,pyeong=12,floor='first'){return leaseFor(district,pyeong,floor);}
export function fresh(district='seongsu',options={}) {
 const pyeong=options.pyeong??12,shape=options.shape??'wide',floor=options.floor??'first';
 const room=roomSpec(pyeong,shape),marketId=options.marketId??null,area=getArea(marketId);
 if(marketId&&(!area||area.district!==district))throw Error('지도에서 유효한 상권을 선택하세요.');
 if(!['first','upper'].includes(floor))throw Error('층을 선택하세요.');
 const lease=rent(district,pyeong,floor);
 return {version:VERSION,district,marketId,room,floor,stage:0,month:1,turn:0,phase:'setup',cash:70000000-lease*10-180000,deposit:lease*10,layout:[],nextItemId:1,staff:[0,0,0,0],staffHours:[6,6,6,6],menus:MENUS.map((m,i)=>({enabled:i<2,price:m.price})),reputation:65,satisfaction:75,ledger:emptyLedger(),history:[],last:null,complete:false,fieldChecks:options.fieldChecks||{},siteHypothesis:options.siteHypothesis||'unknown'};
}
function emptyLedger(){return {revenue:0,ingredients:0,wages:0,rent:0,overhead:0,promotion:0,served:0,lost:0,satisfactionSum:0,units:[0,0,0,0,0]};}
export function place(s,position,kind,moveId=null){
 if(s.phase!=='setup')throw Error('배치는 다음 달 개업 준비 때 바꿀 수 있어요.');
 if(!ITEMS[kind]||(ITEMS[kind].stage||0)>s.stage)throw Error('아직 사용할 수 없는 집기입니다.');
 if(!position||!Number.isFinite(position.x)||!Number.isFinite(position.z)||![0,90].includes(position.rotation??0))throw Error('유효한 위치와 회전값을 지정하세요.');
 const old=moveId===null?null:s.layout.find(i=>i.id===moveId);if(moveId!==null&&!old)throw Error('이동할 집기를 선택하세요.');
 const item={id:old?.id??s.nextItemId,kind,x:position.x,z:position.z,rotation:position.rotation??0};
 if(!inside(footprint(item),s.room))throw Error('가구 전체가 전용면적 안에 들어와야 해요. 벽에서 조금 띄워 주세요.');
 const check=placementCheck(s.room,s.layout,item);if(!check.valid)throw Error(check.issues[0].title+' · '+check.issues[0].fix);
 const cost=ITEMS[kind].cost-(old?ITEMS[old.kind].cost:0);if(s.cash<cost)throw Error('집기 구매 자금이 부족해요.');
 s.cash-=cost;if(old)s.layout=s.layout.map(i=>i.id===old.id?item:i);else{s.layout.push(item);s.nextItemId++;}
 return check.report;
}
export function removeItem(s,id){if(s.phase!=='setup')throw Error('개업 준비 때 집기를 치울 수 있어요.');const item=s.layout.find(i=>i.id===id);if(!item)throw Error('집기를 먼저 선택하세요.');s.cash+=ITEMS[item.kind].cost;s.layout=s.layout.filter(i=>i.id!==id);}
export function furnish(s){if(s.layout.length)throw Error('기본 배치는 빈 매장에서만 사용할 수 있어요.');const copy=structuredClone(s);for(const item of starterLayout(s.room))place(copy,item,item.kind);Object.assign(s,copy);}
export function setMenu(s,i,enabled,price){
  if(!Number.isInteger(i)||!MENUS[i]||MENUS[i].stage>s.stage||!Number.isFinite(price)||price<1000||price>30000||price%100!==0)throw Error('가격은 1,000~30,000원, 100원 단위로 정해 주세요.');
  if(s.phase==='report')throw Error('장부를 닫은 뒤 메뉴를 조정해 주세요.');
  s.menus[i]={enabled:!!enabled,price};
}
export function hire(s,i,delta){
  if(!ROLES[i]||(ROLES[i].stage||0)>s.stage||![1,-1].includes(delta)||s.phase==='report')throw Error('지금은 변경할 수 없어요.');
  if(s.staff[i]+delta<0||s.staff.reduce((a,b)=>a+b,0)+delta>6)throw Error('직원은 최대 6명까지 고용할 수 있어요.');
  s.staff[i]+=delta;
}
export function setStaffHours(s,i,hours){if(!ROLES[i]||![4,6,8].includes(hours)||s.phase==='report')throw Error('근무 시간은 4·6·8시간 중 선택하세요.');s.staffHours[i]=hours;}
export function readiness(s){
 const mission=CAMPAIGN[s.stage];
 const checks=[['주문 카운터 배치',s.layout.some(i=>i.kind==='counter')],['2인 테이블 2개 이상',s.layout.filter(x=>x.kind==='table').length>=2],[`${ITEMS[mission.equipment].name} 배치`,s.layout.some(i=>i.kind===mission.equipment)],[`${ROLES[mission.role].name} 채용`,s.staff[mission.role]>0],[`${MENUS[mission.menu].name} 판매`,s.menus[mission.menu].enabled],['면적·의자 간격·주통로 점검',inspectSpace(s.room,s.layout).errors.length===0]];
 if(s.stage>0&&s.menus.slice(0,2).some(m=>m.enabled))checks.push(['커피 판매용 작업대·바리스타',s.layout.some(i=>i.kind==='machine')&&s.staff[0]>0]);
 if(s.stage===2&&s.menus[2].enabled)checks.push(['빵 판매용 오븐·베이커',s.layout.some(i=>i.kind==='oven')&&s.staff[2]>0]);
 return checks;
}
export function open(s){if(s.phase!=='setup')throw Error('이미 영업 중이에요.');if(readiness(s).some(([,ok])=>!ok))throw Error('오른쪽 개업 체크리스트를 먼저 완료해 주세요.');s.phase='service';}
export function decision(s){return DECISIONS[s.turn%DECISIONS.length];}
export function preview(s){
 const m=marketMetrics(s),period=s.turn%3,weekend=Math.floor(s.turn/3)%2===1;
 const weights=[m.bands[0]+m.bands[1],m.bands[2],m.bands[3]+m.bands[4]+m.bands[5]],total=weights.reduce((a,b)=>a+b,0);
 const weight=total?weights[period]/total:1/3,daily=m.monthlySales/m.ticket/(22+8*m.weekendRatio);
 const active=s.menus.map((v,i)=>({...MENUS[i],price:v.price,enabled:v.enabled})).filter(v=>v.enabled&&v.stage<=s.stage);
 const avg=active.length?active.reduce((n,v)=>n+v.price,0)/active.length:0;
 const ratio=active.length?active.reduce((n,v)=>n+v.price/MENUS.find(x=>x.name===v.name).price,0)/active.length:1;
 const visibility=s.siteHypothesis==='hidden'?.8:s.siteHypothesis==='visible'?1.05:1;
 const visits=Math.round(daily*weight*(weekend?m.weekendRatio:1)*clamp(1.35-(ratio-1)*.55,.15,1.7)*(s.reputation/100+.45)*visibility);
 const report=inspectSpace(s.room,s.layout),tables=s.layout.filter(x=>x.kind==='table').length;
 const capacity=Math.max(0,Math.floor(Math.min(tables*16,22+s.staff.reduce((n,count,i)=>n+count*[24,18,20,22][i]*s.staffHours[i]/8,0))*(1-Math.min(.3,report.warnings.length*.05))));
 return {visits,capacity,avg,ratio,active,weekend,weight,days:weekend?4:11,period,space:report,source:m.source,fallback:m.fallback};
}
export function step(s,choice){
 if(s.phase!=='service')throw Error('먼저 개업해 주세요.');
 if(!decision(s).choices.some(c=>c[0]===choice))throw Error('이번 상황의 선택지를 골라 주세요.');
 if(readiness(s).some(([,ok])=>!ok))throw Error('필수 메뉴와 직원을 유지해야 영업할 수 있어요.');
 const p=preview(s); if(!p.active.length)throw Error('판매할 메뉴를 하나 이상 골라 주세요.');
 const boosts={speed:[24,1,1,1],care:[6,9,1,1],quality:[-8,12,1,1],promote:[0,3,1.25,1],discount:[0,2,1.18,.9]}[choice];
 const arrivals=Math.round(p.visits*boosts[2]),served=Math.max(0,Math.min(arrivals,p.capacity+boosts[0]));
 const lost=arrivals-served,wait=arrivals?Math.round(lost/arrivals*18):0;
 const plants=s.layout.filter(x=>x.kind==='plant').length;
 const satisfaction=clamp(Math.round(80+boosts[1]+Math.min(plants*2,8)-wait*2-(p.ratio-1)*22-p.space.warnings.length*2),10,100);
 // 게임 가정: 베이커리는 커피+빵, 음식점은 한 끼+판매 중인 커피·빵을 주문한다.
 const groups=[p.active.filter(m=>m.stage===0),p.active.filter(m=>m.stage===1),p.active.filter(m=>m.stage===2)];
 const ordered=s.stage===0?[groups[0]]:s.stage===1?[groups[0],groups[1]]:groups;
 const units=MENUS.map(()=>0);for(let i=0;i<served;i++)for(const group of ordered){if(group.length){const m=group[i%group.length];units[MENUS.findIndex(x=>x.name===m.name)]++;}}
 const revenue=Math.round(units.reduce((n,count,i)=>n+count*s.menus[i].price,0)*boosts[3]*p.days);
 const ingredients=units.reduce((n,count,i)=>n+count*MENUS[i].cost,0)*p.days;
 const wages=Math.round(s.staff.reduce((n,count,i)=>n+count*ROLES[i].multiplier*WAGE*s.staffHours[i]/3,0)*p.days*1.2);
 const lease=Math.round(rent(s.district,s.room.pyeong,s.floor)*p.days/30/3);
 const overhead=Math.round(revenue*.08),promotion=choice==='promote'?40000*p.days:0;
 const profit=revenue-ingredients-wages-lease-overhead-promotion;
 s.cash+=profit;s.satisfaction=satisfaction;s.reputation=clamp(Math.round(s.reputation*.8+satisfaction*.2),10,100);
 for(const [key,value] of Object.entries({revenue,ingredients,wages,rent:lease,overhead,promotion,served:served*p.days,lost:lost*p.days,satisfactionSum:satisfaction}))s.ledger[key]+=value;
 units.forEach((n,i)=>s.ledger.units[i]+=n*p.days);
 s.last={arrivals,served,lost,wait,satisfaction,revenue,profit,choice,days:p.days,period:p.period};
 s.turn++;
 if(s.turn===12){
  const l=s.ledger;l.profit=l.revenue-l.ingredients-l.wages-l.rent-l.overhead-l.promotion;l.satisfaction=Math.round(l.satisfactionSum/12);
  l.passed=l.profit>0&&l.satisfaction>=70+s.stage*2&&(s.stage===0?l.served>=300:s.stage===1?l.units[2]>=100:l.units[3]+l.units[4]>=100);
  s.phase='report';s.history.push({month:s.month,stage:s.stage,...structuredClone(l)});
 }
 return s.last;
}
export function forecast(s,choice){try{return step(structuredClone(s),choice);}catch{return null;}}
export function nextMonth(s,expand=false){
 if(s.phase!=='report')throw Error('월말 장부를 먼저 확인하세요.');
 if(expand&&!s.ledger.passed)throw Error('캠페인 목표를 먼저 달성하세요.');
 if(expand&&s.stage<2){s.stage++;s.menus[CAMPAIGN[s.stage].menu].enabled=true;}
 else if(expand&&s.stage===2)s.complete=true;
 s.month++;s.turn=0;s.phase='setup';s.ledger=emptyLedger();s.last=null;
}
export function loadSave(raw){
 try {
  const s=JSON.parse(raw);
  if(s.version!==VERSION||!PUBLIC_DISTRICTS[s.district]||!Number.isInteger(s.stage)||s.stage<0||s.stage>2||!Number.isInteger(s.month)||s.month<1||!Number.isInteger(s.turn)||s.turn<0||s.turn>12||!['setup','service','report'].includes(s.phase))return null;
  s.room=roomSpec(s.room.pyeong,s.room.shape);
  if(!['first','upper'].includes(s.floor)||!['unknown','hidden','visible'].includes(s.siteHypothesis)||s.marketId&&getArea(s.marketId)?.district!==s.district)return null;
  if(![s.cash,s.deposit,s.satisfaction,s.reputation].every(Number.isFinite))return null;
  if(!Array.isArray(s.layout)||s.layout.length>80||s.layout.some(i=>!ITEMS[i.kind]||(ITEMS[i.kind].stage||0)>s.stage||!Number.isInteger(i.id)||i.id<1||!Number.isFinite(i.x)||!Number.isFinite(i.z)||![0,90].includes(i.rotation)||!inside(footprint(i),s.room)))return null;
  if(new Set(s.layout.map(i=>i.id)).size!==s.layout.length||!Number.isInteger(s.nextItemId)||s.nextItemId<=Math.max(0,...s.layout.map(i=>i.id)))return null;
  if(!Array.isArray(s.staff)||s.staff.length!==4||s.staff.some((n,i)=>!Number.isInteger(n)||n<0||n>6||n>0&&(ROLES[i].stage||0)>s.stage)||s.staff.reduce((a,b)=>a+b)>6)return null;
  if(!Array.isArray(s.staffHours)||s.staffHours.length!==4||s.staffHours.some(h=>![4,6,8].includes(h)))return null;
  if(!Array.isArray(s.menus)||s.menus.length!==MENUS.length||s.menus.some((m,i)=>typeof m.enabled!=='boolean'||!Number.isFinite(m.price)||m.price<1000||m.price>30000||m.price%100||m.enabled&&MENUS[i].stage>s.stage))return null;
  if(!s.ledger||Object.keys(emptyLedger()).some(k=>k==='units'?!Array.isArray(s.ledger.units)||s.ledger.units.length!==5||s.ledger.units.some(n=>!Number.isFinite(n)||n<0):!Number.isFinite(s.ledger[k])||s.ledger[k]<0)||!Array.isArray(s.history))return null;
  if(s.phase==='report'&&(s.turn!==12||!Number.isFinite(s.ledger.profit)||!Number.isFinite(s.ledger.satisfaction)||typeof s.ledger.passed!=='boolean'))return null;
  if(s.phase!=='report'&&s.turn>=12)return null;
  if(s.phase==='service'&&readiness(s).some(([,ok])=>!ok))s.phase='setup';
  s.history=s.history.filter(h=>Number.isInteger(h.month)&&Number.isFinite(h.profit)).slice(-60);s.last=null;
  s.fieldChecks=Object.fromEntries(['visible','crossing','peak','permit'].map(k=>[k,s.fieldChecks?.[k]===true]));return s;
 }catch{return null;}
}
