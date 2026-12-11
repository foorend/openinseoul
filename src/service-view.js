// Visual rehearsal of aggregate results; it never advances the ledger or clock.
export function pathLength(path){return path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-path[i].x,p.z-path[i].z),0);}
export function pointOnPath(path,distance){
 if(!path.length)return null;
 let remaining=Math.max(0,distance);
 for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],length=Math.hypot(b.x-a.x,b.z-a.z);if(remaining<=length&&length){const f=remaining/length;return {x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,angle:Math.atan2(b.x-a.x,b.z-a.z)};}remaining-=length;}
 const p=path.at(-1),a=path.at(-2)||p;return {...p,angle:Math.atan2(p.x-a.x,p.z-a.z)};
}
export function guestPose(path,time,index=0){
 const length=pathLength(path),travel=length/.7,queue=3+(index%3),sit=8,cycle=queue+travel*2+sit;
 const t=((time+index*6)%cycle+cycle)%cycle;
 if(t<queue)return {...pointOnPath(path,0),state:'waiting',phase:t/queue};
 if(t<queue+travel)return {...pointOnPath(path,(t-queue)*.7),state:'walking',phase:t};
 if(t<queue+travel+sit)return {...pointOnPath(path,length),state:'seated',phase:(t-queue-travel)/sit};
 const p=pointOnPath(path,length-(t-queue-travel-sit)*.7);return {...p,angle:p.angle+Math.PI,state:'leaving',phase:t};
}
export const ROOM_LIGHTS=[
 {name:'아침',background:'#d5e3df',sun:'#fff1d2',intensity:2.5,ambient:1.35,exposure:1.05},
 {name:'점심',background:'#dbe5df',sun:'#fff8e9',intensity:2.9,ambient:1.45,exposure:1.04},
 {name:'마감',background:'#89979e',sun:'#ffc17e',intensity:1.2,ambient:.55,exposure:1.08},
];
