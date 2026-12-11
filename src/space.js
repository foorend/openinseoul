// Internal usable area; dimensions are teaching fixtures, not an architectural survey.
export const PYEONG_M2=400/121;
export const AISLE=1.2;
export const SPACE_RULES={mainAisle:1.2,chairProjection:.55,serviceGap:.9,comfortGap:1.2,criticalGap:.6};
export const DIMENSIONS={
 table:{w:.7,d:.7,h:.74,seat:.55,name:'2인 테이블',note:'상판 70×70cm · 양쪽 의자 사용 깊이 각 55cm'},
 counter:{w:1.2,d:.65,h:1.05,work:.6,name:'주문 카운터',note:'120×65cm · 앞쪽 주문 공간 60cm'},
 machine:{w:1.2,d:.7,h:1.4,work:.75,name:'커피 작업대',note:'120×70cm · 작업 공간 75cm'},
 plant:{w:.45,d:.45,h:1.5,name:'초록 화분',note:'지름 45cm'},
 oven:{w:1.0,d:.8,h:1.3,work:.75,name:'베이킹 오븐',note:'100×80cm · 작업 공간 75cm'},
 stove:{w:1.4,d:.8,h:.9,work:.75,name:'조리 작업대',note:'140×80cm · 작업 공간 75cm'},
};
export function roomSpec(pyeong=12,shape='wide'){
 if(![8,12,18,24,30].includes(pyeong)||!['wide','long'].includes(shape))throw Error('지원하는 전용면적과 형태를 선택하세요.');
 const area=pyeong*PYEONG_M2,w=Math.sqrt(area*(shape==='wide'?1.3:.65));return {pyeong,area,w,d:area/w,shape};
}
export function footprint(item,occupied=false){
 const dim=DIMENSIONS[item.kind];if(!dim)throw Error('알 수 없는 집기입니다.');
 let w=dim.w,d=dim.d,cx=item.x,cz=item.z;
 if(occupied){d+=(dim.seat||0)*2+(dim.work||0);const offset=(dim.work||0)/2;if(item.rotation===90)cx+=offset;else cz+=offset;}
 if(item.rotation===90)[w,d]=[d,w];
 return {x:cx-w/2,z:cz-d/2,w,d,cx,cz};
}
export function gap(a,b){return Math.hypot(Math.max(a.x-b.x-b.w,b.x-a.x-a.w,0),Math.max(a.z-b.z-b.d,b.z-a.z-a.d,0));}
export function overlap(a,b){return a.x<b.x+b.w-.005&&a.x+a.w>b.x+.005&&a.z<b.z+b.d-.005&&a.z+a.d>b.z+.005;}
export function inside(r,room){return r.x>=-.001&&r.z>=-.001&&r.x+r.w<=room.w+.001&&r.z+r.d<=room.d+.001;}
export function inspectSpace(room,layout){
 const issues=[],distances=[],aisle={x:room.w/2-AISLE/2,z:1.6,w:AISLE,d:room.d-1.6};
 for(const item of layout){
  const b=footprint(item),occupied=footprint(item,true),name=DIMENSIONS[item.kind].name;
  if(!inside(b,room))issues.push({severity:'error',ids:[item.id],title:`${name}이 매장 밖으로 나갔어요`,why:'선택한 전용면적 밖은 사용할 수 없습니다.',fix:'가구 전체가 벽 안에 들어오도록 이동하세요.'});
  else if(!inside(occupied,room))issues.push({severity:'error',ids:[item.id],title:`${name} 사용 공간이 벽에 막혀요`,why:item.kind==='table'?'의자를 빼고 앉는 공간까지 매장 안에 있어야 합니다.':'작업자가 설 공간이 매장 밖으로 나갑니다.',fix:'노란 사용 영역 전체를 벽 안으로 이동하세요.'});
  if(overlap(occupied,aisle))issues.push({severity:'error',ids:[item.id],title:'주통로 120cm를 침범했어요',why:'의자에 앉거나 주문하는 중에도 입구에서 안쪽으로 이동할 길이 필요합니다.',fix:'중앙 초록 통로 밖으로 사용 영역을 옮기세요. 통로 목표 120cm는 게임 설계 기준이며 개별 건축물 적법 판정이 아닙니다.'});
 }
 for(let i=0;i<layout.length;i++)for(let j=i+1;j<layout.length;j++){
  const a=layout[i],b=layout[j],physicalA=footprint(a),physicalB=footprint(b),occupiedA=footprint(a,true),occupiedB=footprint(b,true);
  if(overlap(physicalA,physicalB)){issues.push({severity:'error',ids:[a.id,b.id],title:'가구가 서로 겹쳐요',why:'동일한 바닥 공간에 두 가구를 놓을 수 없습니다.',fix:'빨간 경계가 겹치지 않게 가구를 옮기세요.'});continue;}
  if(overlap(occupiedA,occupiedB)){issues.push({severity:'error',ids:[a.id,b.id],title:'의자·작업 영역이 겹쳐요',why:'상판 사이가 비어 있어도 앉은 사람과 작업자의 공간은 겹칠 수 있습니다.',fix:'노란 사용 영역 사이에 여유를 주세요. 테이블 의자 방향은 회전 버튼으로 바꿀 수 있어요.'});continue;}
  if(a.kind==='table'&&b.kind==='table'){
   const distance=gap(occupiedA,occupiedB);distances.push({a:a.id,b:b.id,distance,tableEdge:gap(physicalA,physicalB)});
   if(distance<SPACE_RULES.serviceGap-.01)issues.push({severity:distance<SPACE_RULES.criticalGap?'error':'warning',ids:[a.id,b.id],title:`의자 뒤 여유 ${Math.round(distance*100)}cm`,why:'앉은 사람 뒤로 직원이 음료를 들고 지나가면 부딪히기 쉽습니다. 상판 간격만으로 판단하지 마세요.',fix:`서비스 구간은 90cm 이상, 여유 있는 운영은 120cm를 목표로 두세요. 현재보다 ${Math.ceil((.9-distance)*100)}cm 더 벌리세요. 권장값은 게임 설계 가정입니다.`});
  }
 }
 const route=walkGrid(room,layout);
 for(const item of layout.filter(i=>i.kind!=='plant'))if(!route.pathTo(item))issues.push({severity:'error',ids:[item.id],title:'입구에서 접근할 수 없는 집기',why:'가구 사용 영역을 피해 이동할 경로가 없습니다.',fix:'집기 옆으로 최소 60cm의 이동 경로를 연결하세요. 주통로는 별도로 120cm를 유지합니다.'});
 return {issues,distances,errors:issues.filter(i=>i.severity==='error'),warnings:issues.filter(i=>i.severity==='warning'),aisle,seats:layout.filter(i=>i.kind==='table').length*2,occupiedArea:layout.reduce((n,i)=>{const f=footprint(i,true);return n+f.w*f.d;},0)};
}
export function walkGrid(room,layout){
 const cell=.2,cols=Math.ceil(room.w/cell),rows=Math.ceil(room.d/cell),radius=.28,boxes=layout.map(i=>footprint(i,true));
 const point=i=>({x:Math.min(room.w-.1,(i%cols+.5)*cell),z:Math.min(room.d-.1,(Math.floor(i/cols)+.5)*cell)});
 const free=new Uint8Array(cols*rows);for(let i=0;i<free.length;i++){const p=point(i);free[i]=p.x>=radius&&p.x<=room.w-radius&&p.z>=radius&&p.z<=room.d-.08&&!boxes.some(b=>p.x>b.x-radius&&p.x<b.x+b.w+radius&&p.z>b.z-radius&&p.z<b.z+b.d+radius)?1:0;}
 const start=(rows-1)*cols+Math.floor(room.w/2/cell),parents=new Map(),queue=[];
 if(free[start]){parents.set(start,-1);queue.push(start);}
 for(let q=0;q<queue.length;q++){const i=queue[q];for(const n of [i%cols>0?i-1:-1,i%cols<cols-1?i+1:-1,i>=cols?i-cols:-1,i<cols*(rows-1)?i+cols:-1])if(n>=0&&free[n]&&!parents.has(n)){parents.set(n,i);queue.push(n);}}
 return {pathTo(item){const target=footprint(item,true);let end=-1,best=Infinity;for(const i of queue){const p=point(i),dist=gap(target,{x:p.x,z:p.z,w:0,d:0});if(dist<.65&&Math.hypot(p.x-target.cx,p.z-target.cz)<best){best=Math.hypot(p.x-target.cx,p.z-target.cz);end=i;}}if(end<0)return null;const path=[];while(end>=0){path.push(point(end));end=parents.get(end);}return path.reverse();}};
}
export function starterLayout(room){
 let id=1;const result=[],add=(kind,x,z,rotation=0)=>result.push({id:id++,kind,x,z,rotation});
 add('machine',.8,.45);add('counter',room.w-.8,.45);
 add('plant',room.w/2,.3);
 // Rotate chairs toward the side walls to keep the central 120cm spine and 100cm row gaps.
 const sideways=room.w>=5.8,edge=sideways?1.4:.85;
 for(const x of [edge,room.w-edge]){
  for(let z=2.8;z<room.d-(sideways?.5:1);z+=sideways?1.7:2.9){add('table',x,Math.round(z*10)/10,sideways?90:0);if(result.filter(i=>i.kind==='table').length>=8)break;}
 }
 if(result.filter(i=>i.kind==='table').length<2)throw Error('이 면적에는 기본 배치를 만들 수 없습니다.');
 return result;
}

export function placementCheck(room,layout,item){
 const next=layout.some(i=>i.id===item.id)?layout.map(i=>i.id===item.id?item:i):[...layout,item];
 const report=inspectSpace(room,next);
 // Older saves may contain unrelated violations; allow repairing them one item at a time.
 const key=i=>i.title+'|'+i.ids.join(',');
 const existing=new Set(inspectSpace(room,layout).issues.map(key));
 const blocked=report.issues.filter(i=>i.ids.includes(item.id)||!existing.has(key(i)));
 return {valid:blocked.length===0,issues:blocked,report};
}
