import DATA from '../data/market-map.js';
import {PUBLIC_DISTRICTS} from './public-data.js';
export const MARKET_DATA=DATA;
export const getArea=id=>DATA.areas.find(a=>a.id===id)||null;
export const CATEGORY=['coffee','bakery','restaurant'];
export function marketMetrics(state){
 const area=getArea(state.marketId),kind=CATEGORY[state.stage],m=area?.metrics[kind];
 if(m?.monthlySales&&m?.ticket&&m?.bands&&m.weekendRatio!==null)return {...m,fallback:false,source:`${area.name} · ${['커피·음료','제과점','한식음식점'][state.stage]} · 2026년 2분기`};
 const d=PUBLIC_DISTRICTS[state.district];return {monthlySales:d.area.salesPerStoreMonthly,ticket:d.ticket,weekendRatio:d.weekendRatio,bands:[0,d.traffic.slice(0,4).reduce((a,b)=>a+b),d.traffic.slice(4,7).reduce((a,b)=>a+b),d.traffic.slice(7,10).reduce((a,b)=>a+b),d.traffic.slice(10,14).reduce((a,b)=>a+b),d.traffic.slice(14).reduce((a,b)=>a+b)],stores:d.area.stores,fallback:true,source:`${d.dongs.join('·')} 커피 흐름 대체 · 업종 자료 없음/미선택`};
}
export function leaseFor(district,pyeong=12,floor='first'){
 const area=PUBLIC_DISTRICTS[district]?.area;if(!area)throw Error('유효한 상권이 아닙니다.');
 if(!Number.isFinite(pyeong)||pyeong<=0)throw Error('유효한 면적이 아닙니다.');
 return Math.round((floor==='upper'?area.rentUpperFloor:area.rentFirstFloor)*pyeong);
}
export function evaluateSite(area,{pyeong=12,floor='first',category='coffee'}={}){
 const m=area.metrics[category],lease=leaseFor(area.district,pyeong,floor);
 if(!m?.monthlySales||m.stores<3)return {label:'자료 부족',color:'#86928c',ratio:null,lease,reason:'자료가 없거나 점포가 3곳 미만입니다. 우열 판정에서 제외합니다.'};
 if(m.monthlySales<100000)return {label:'추정치 재확인',color:'#86928c',ratio:null,lease,reason:'월 추정매출 10만원 미만: 누락·표본·집계 차이를 먼저 확인하는 교육용 이상치 점검 대상입니다. 실제 영업 불가 판정이 아닙니다.'};
 const ratio=lease/m.monthlySales;
 return {label:ratio<=.15?'임차 부담 낮음':ratio<=.25?'임차 부담 보통':'임차 부담 주의',color:ratio<=.15?'#3f856f':ratio<=.25?'#bf963d':'#bd6655',ratio,lease,reason:`동 평균 임차료 환산 ÷ 상권 점포당 추정매출 ${Math.round(ratio*100)}%. 15%·25% 구분은 학습용 비교 기준이며 수익성 보장이 아닙니다.`};
}
export const FIELD_CHECKS=[
 {id:'visible',name:'보행 동선에서 간판과 입구가 보이나요?',why:'골목의 깊이 자체보다, 사람들이 지나가는 방향에서 발견되는지가 중요합니다.'},
 {id:'crossing',name:'역·정류장에서 길을 건너기 쉽나요?',why:'직선 거리가 짧아도 횡단보도·경사·막힌 길 때문에 실제 접근은 어려울 수 있습니다.'},
 {id:'peak',name:'출근·점심·주말에 직접 유동을 확인했나요?',why:'상권 전체 결제 흐름과 점포 앞 사람의 흐름은 같지 않습니다. 목표 손님의 시간대에 확인하세요.'},
 {id:'permit',name:'용도·급배수·전력·배기와 계약 조건을 확인했나요?',why:'가게 운영 가능 여부와 공사비는 지도 통계로 알 수 없습니다. 계약 전에 건물과 관할 기관에 확인하세요.'},
];
