import * as THREE from '../assets/vendor/three/build/three.module.js';
import {OrbitControls} from '../assets/vendor/three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from '../assets/vendor/three/examples/jsm/environments/RoomEnvironment.js';
import {GLTFLoader} from '../assets/vendor/three/examples/jsm/loaders/GLTFLoader.js';
import {guestPose,ROOM_LIGHTS} from './service-view.js';
import {DIMENSIONS,footprint,inspectSpace,walkGrid,placementCheck} from './space.js';
const models=new Map(),loader=new GLTFLoader();
let singleton;
function model(name){if(!models.has(name))models.set(name,loader.loadAsync(new URL(`../assets/models/${name}.glb`,import.meta.url).href).then(g=>g.scene).catch(()=>null));return models.get(name);}
const materials={};
function mat(color,roughness=.7,metalness=0){const key=color+roughness+metalness;return materials[key]??=new THREE.MeshStandardMaterial({color,roughness,metalness});}
function box(w,h,d,color,x=0,y=h/2,z=0){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m;}
function cylinder(r,h,color,x=0,y=h/2,z=0,segments=24){const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,segments),mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m;}
function label(text,{color='#24483b',bg='#fffdf0',scale=1}={}){const c=document.createElement('canvas');c.width=512;c.height=96;const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.roundRect(0,0,512,96,15);ctx.fill();ctx.fillStyle=color;ctx.font='600 35px "Apple SD Gothic Neo", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,49);const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,toneMapped:false}));sprite.scale.set(2.5*scale,.47*scale,1);sprite.renderOrder=9;sprite.userData.disposeTexture=true;return sprite;}
function line(points,color='#ce9c3d',dashed=false){const g=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p))),m=new THREE.Line(g,new THREE.LineBasicMaterial({color,transparent:true,opacity:.85}));return m;}
function rect(r,color,y=.025){return line([[r.x,y,r.z],[r.x+r.w,y,r.z],[r.x+r.w,y,r.z+r.d],[r.x,y,r.z+r.d],[r.x,y,r.z]],color);}
function person(color,staff=false){
 const g=new THREE.Group(),limbs={legs:[],arms:[]};
 g.add(box(.31,.46,.2,color,0,.98,0),box(.3,.14,.19,'#334a48',0,.69,0));
 const head=new THREE.Mesh(new THREE.SphereGeometry(.145,18,14),mat('#c99b78'));head.position.y=1.39;head.scale.y=1.12;head.castShadow=true;g.add(head);
 const hair=new THREE.Mesh(new THREE.SphereGeometry(.151,18,12,0,Math.PI*2,0,Math.PI*.6),mat('#383c34'));hair.position.y=1.44;g.add(hair);
 for(const x of [-.048,.048]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.013,8,6),mat('#26352f'));eye.position.set(x,1.4,.135);g.add(eye);}
 for(const x of [-.09,.09]){const leg=new THREE.Group();leg.position.set(x,.72,0);leg.add(box(.105,.53,.12,'#344b47',0,-.27,0),box(.13,.09,.24,'#e6dfcf',0,-.58,.055));g.add(leg);limbs.legs.push(leg);}
 for(const x of [-.21,.21]){const arm=new THREE.Group();arm.position.set(x,1.18,0);arm.add(box(.085,.39,.1,color,0,-.19,0));const hand=new THREE.Mesh(new THREE.SphereGeometry(.055,10,8),mat('#c99b78'));hand.position.y=-.42;arm.add(hand);g.add(arm);limbs.arms.push(arm);}
 if(staff){g.add(box(.27,.48,.025,'#315e50',0,.91,.12),box(.11,.04,.012,'#e8c775',.05,1.09,.14));}
 else {const cup=cylinder(.045,.1,'#f0e7d1',-.2,.78,.07);g.add(cup);g.userData.cup=cup;}
 g.userData.limbs=limbs;return g;
}
function posePerson(g,t,state){const {legs,arms}=g.userData.limbs,moving=state==='walking'||state==='leaving',swing=moving?Math.sin(t*7)*.42:0;
 legs.forEach((l,i)=>l.rotation.x=state==='seated'?-1.35:(i?-swing:swing));
 arms.forEach((a,i)=>{a.rotation.x=state==='working'?-.65+Math.sin(t*3+i)*.18:state==='seated'?-.65:(i?swing:-swing)*.65;});
 if(g.userData.cup)g.userData.cup.visible=!moving;
}
function procedural(kind){const g=new THREE.Group();if(kind==='table'){
 g.add(box(.7,.055,.7,'#bd925d',0,.74,0),cylinder(.055,.7,'#2c4540',0,.36,0),cylinder(.23,.035,'#253e37',0,.035,0));
 for(const z of [-.62,.62]){const chair=new THREE.Group();chair.add(box(.43,.07,.43,'#426d58',0,.44,0),box(.43,.35,.055,'#b18b58',0,.65,z>0?.2:-.2));for(const x of [-.16,.16])for(const zz of [-.15,.15])chair.add(box(.035,.42,.035,'#aa8150',x,.22,zz));chair.position.z=z;g.add(chair);}
 g.add(cylinder(.045,.09,'#f0e9d7',-.16,.82,.1),cylinder(.055,.11,'#c6a275',.16,.81,-.1));const leaves=new THREE.Mesh(new THREE.SphereGeometry(.065,10,8),mat('#59774c'));leaves.scale.y=1.4;leaves.position.set(.16,.94,-.1);g.add(leaves);
 }else if(kind==='counter'){
 g.add(box(1.2,.98,.65,'#315b4c'),box(1.26,.07,.7,'#d9c8a5',0,1.02,0));for(let x=-.5;x<=.5;x+=.13)g.add(box(.025,.8,.015,'#64806a',x,.48,.333));g.add(box(.3,.045,.25,'#253c34',.25,1.085,.1),box(.26,.25,.035,'#253c34',.25,1.23,-.02));
 }else if(kind==='plant'){
 g.add(cylinder(.2,.4,'#ac7153'));for(let i=0;i<9;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(.2,12,8),mat(i%2?'#447251':'#648952'));leaf.scale.set(1,.15,1.5);leaf.rotation.z=i;leaf.position.set(Math.sin(i)*.18,.55+i*.1,Math.cos(i)*.18);g.add(leaf);}g.add(cylinder(.025,1.15,'#7d6549',0,.8,0));
 }else{
 const d=DIMENSIONS[kind];g.add(box(d.w,.82,d.d,kind==='machine'?'#a98254':'#91a5a0'),box(d.w+.03,.045,d.d+.03,'#cbd2c9',0,.86,0));
 if(kind==='machine'){g.add(box(.92,.4,.5,'#aab9b4',0,1.1,-.05),box(.85,.16,.03,'#263e37',0,1.09,.22));for(const x of [-.22,.22])g.add(cylinder(.05,.09,'#ede9d8',x,.92,.23));}
 if(kind==='oven'){g.add(box(.85,.5,.6,'#5f7570',0,1.12,0),box(.7,.32,.03,'#283d37',0,1.12,.32));}
 if(kind==='stove')for(const x of [-.35,.35]){g.add(cylinder(.15,.015,'#303b38',x,.895,0));g.add(cylinder(.12,.14,'#889a91',x,.98,0));}
 }return g;}
function fittedModel(source,w,h,d){const clone=source.clone(true),bounds=new THREE.Box3().setFromObject(clone),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());clone.position.set(-center.x,-bounds.min.y,-center.z);const group=new THREE.Group();group.add(clone);group.scale.set(w/size.x,h/size.y,d/size.z);group.userData.ai=true;clone.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});return group;}
export function mountRoom(host,state,ui,onPick){if(!singleton)singleton=new CafeRoom();singleton.mount(host,state,ui,onPick);return singleton;}
export function pauseRoom(){if(singleton){singleton.endDrag();singleton.active=false;}}
class CafeRoom{
 constructor(){
  this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.2;
  this.canvas=this.renderer.domElement;this.canvas.setAttribute('aria-label','회전·확대 가능한 3D 매장. 집기는 아래 좌표 입력으로도 배치할 수 있습니다.');this.canvas.tabIndex=0;this.canvas.className='three-canvas';
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#dfe5da');const pmrem=new THREE.PMREMGenerator(this.renderer);const environment=new RoomEnvironment();this.scene.environment=pmrem.fromScene(environment,.04).texture;this.scene.environmentIntensity=.65;environment.dispose();pmrem.dispose();this.camera=new THREE.PerspectiveCamera(36,1,.1,150);this.controls=new OrbitControls(this.camera,this.canvas);this.controls.enableDamping=true;this.controls.dampingFactor=.08;this.controls.maxPolarAngle=Math.PI/2.15;this.controls.minPolarAngle=.08;this.controls.minDistance=4;this.controls.maxDistance=34;this.controls.target.set(0,.3,0);this.controls.enablePan=false;
  this.ambient=new THREE.HemisphereLight('#fff8eb','#738878',1.35);this.scene.add(this.ambient);const sun=new THREE.DirectionalLight('#fff3dd',2.5);sun.position.set(-6,13,7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-14,right:14,top:14,bottom:-14});sun.shadow.normalBias=.025;sun.shadow.bias=-.0002;this.scene.add(sun);this.sun=sun;
  this.root=new THREE.Group();this.scene.add(this.root);this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();this.people=[];this.workers=[];this.steam=[];this.generation=0;this.motion=matchMedia('(prefers-reduced-motion: reduce)');
  this.canvas.addEventListener('pointerdown',e=>{
   if(this.drag){e.stopImmediatePropagation();return;}if(e.button!==0||!this.active)return;const hit=this.hit(e);this.start={x:e.clientX,y:e.clientY,id:hit.id};
   if(this.state.phase==='setup'&&hit.id){const item=this.state.layout.find(i=>i.id===hit.id);this.drag={pointer:e.pointerId,item,group:this.root.children.find(g=>g.userData.itemId===item.id),offset:{x:item.x-hit.x,z:item.z-hit.z},moved:false};this.controls.enabled=false;this.canvas.setPointerCapture(e.pointerId);e.stopImmediatePropagation();}
  },true);
  this.canvas.addEventListener('pointermove',e=>{
   if(!this.active||this.state.phase!=='setup')return;
   if(this.drag){if(this.drag.pointer!==e.pointerId)return;const hit=this.hit(e),d=this.drag;if(Math.hypot(e.clientX-this.start.x,e.clientY-this.start.y)>4)d.moved=true;if(!d.moved)return;
    d.candidate={...d.item,x:Math.round((hit.x+d.offset.x)*10)/10,z:Math.round((hit.z+d.offset.z)*10)/10};d.check=this.previewPlacement(d.candidate);d.group.position.set(d.candidate.x,0,d.candidate.z);e.stopImmediatePropagation();
   }else if(!e.buttons){const hit=this.hit(e);this.canvas.style.cursor=hit.id?'grab':'crosshair';if(!hit.id)this.previewPlacement({id:this.state.nextItemId,kind:this.ui.tool,x:Math.round(hit.x*10)/10,z:Math.round(hit.z*10)/10,rotation:this.ui.rotation});else this.clearPreview();}
  },true);
  this.canvas.addEventListener('pointerup',e=>{
   if(this.drag){if(e.pointerId!==this.drag.pointer)return;const d=this.drag;this.endDrag();e.stopImmediatePropagation();if(d.moved){if(d.check?.valid)this.onPick?.({...d.candidate,moveId:d.item.id});else this.onPick?.({rejected:d.check?.issues[0]?.title||'이 위치에는 놓을 수 없어요.'});}else this.onPick?.({id:d.item.id});this.start=null;return;}
   if(!this.start||Math.hypot(e.clientX-this.start.x,e.clientY-this.start.y)>7||!this.active)return;const hit=this.hit(e);this.start=null;this.onPick?.({x:Math.round(hit.x*10)/10,z:Math.round(hit.z*10)/10,id:hit.id});
  },true);
  this.canvas.addEventListener('pointercancel',()=>this.endDrag());
  this.canvas.addEventListener('lostpointercapture',()=>this.endDrag());
  this.canvas.addEventListener('pointerleave',()=>{if(!this.drag)this.clearPreview();});
  this.canvas.addEventListener('keydown',e=>{if(e.key==='Escape')this.endDrag();});
  this.resizeObserver=new ResizeObserver(()=>this.resize());this.frame=0;this.lastFrame=0;
  this.animate=()=>{requestAnimationFrame(this.animate);const now=performance.now();if(!this.active||!this.canvas.isConnected||document.hidden||now-this.lastFrame<32)return;this.lastFrame=now;this.controls.update();
   const t=this.motion.matches?5:now/1000;
   for(const [i,p] of this.people.entries()){
    const pose=guestPose(p.path,t,i);if(!pose)continue;
    p.mesh.position.set(pose.x,0,pose.z);p.mesh.rotation.y=pose.angle;
    if(pose.state==='seated'){const blend=Math.min(1,pose.phase*16),table=p.table;const sx=table.x+(table.rotation===90?.62:0),sz=table.z+(table.rotation===90?0:.62);p.mesh.position.x+=(sx-p.mesh.position.x)*blend;p.mesh.position.z+=(sz-p.mesh.position.z)*blend;p.mesh.position.y=-.22*blend;p.mesh.rotation.y=table.rotation===90?-Math.PI/2:Math.PI;}
    posePerson(p.mesh,t,pose.state);if(p.badge){p.badge.visible=pose.state==='waiting';}
   }
   for(const w of this.workers)posePerson(w,t,'working');
   for(const [i,steam] of this.steam.entries()){const cycle=(t*.45+i*.23)%1;steam.position.y=steam.userData.base+cycle*.7;steam.position.x=steam.userData.x+Math.sin(cycle*5+i)*.055;steam.material.opacity=Math.sin(cycle*Math.PI)*.22;steam.scale.setScalar(.08+cycle*.13);}
   this.renderer.render(this.scene,this.camera);
  };this.animate();
 }
 hit(e){
  this.root.updateMatrixWorld(true);
  const r=this.canvas.getBoundingClientRect();this.pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);this.ray.setFromCamera(this.pointer,this.camera);
  const world=new THREE.Vector3();this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),world);const p=this.root.worldToLocal(world);let id=null;
  for(const h of this.ray.intersectObjects(this.root.children,true)){let o=h.object;while(o){if(o.userData.itemId){id=o.userData.itemId;break;}o=o.parent;}if(id)break;}
  return {x:p.x,z:p.z,id};
 }
 previewPlacement(item){
  this.clearPreview();const check=placementCheck(this.state.room,this.state.layout,item),b=footprint(item,true),color=check.valid?'#378864':'#e6473f';
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(b.w,b.d),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.55,depthTest:false,depthWrite:false}));mesh.rotation.x=-Math.PI/2;mesh.position.set(b.cx,.06,b.cz);mesh.renderOrder=20;this.root.add(mesh);this.ghost=mesh;
  this.host.dataset.placement=check.valid?'valid':'invalid';this.host.dataset.previewX=item.x;this.host.dataset.previewZ=item.z;
  this.notice??=document.createElement('div');this.notice.className='placement-notice '+(check.valid?'valid':'invalid');this.notice.setAttribute('role','status');this.notice.textContent=check.valid?'여기에 놓을 수 있어요':check.issues[0].title;this.host.append(this.notice);return check;
 }
 clearPreview(){if(this.ghost){this.root.remove(this.ghost);this.ghost.geometry.dispose();this.ghost.material.dispose();this.ghost=null;}this.notice?.remove();if(this.host)delete this.host.dataset.placement;}
 endDrag(){const d=this.drag;this.drag=null;this.start=null;if(d){d.group.position.set(d.item.x,0,d.item.z);if(this.canvas.hasPointerCapture(d.pointer))this.canvas.releasePointerCapture(d.pointer);}this.controls.enabled=true;this.clearPreview();}
 resize(){if(!this.host)return;const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(18))*Math.max(1,1.2/this.camera.aspect)));this.camera.updateProjectionMatrix();}
 clear(){this.root.traverse(o=>{let p=o,ai=false;while(p&&p!==this.root){if(p.userData.ai)ai=true;p=p.parent;}if(!ai&&o.geometry)o.geometry.dispose();if(o.userData.disposeTexture)o.material.map.dispose();if(!ai&&o.material&&!Object.values(materials).includes(o.material)){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});this.root.clear();this.people=[];this.workers=[];this.steam=[];}
 mount(host,state,ui,onPick){
  this.endDrag();this.ui=ui;this.state=state;this.active=true;this.host=host;this.onPick=onPick;host.append(this.canvas);this.resizeObserver.disconnect();this.resizeObserver.observe(host);this.resize();this.clear();const generation=++this.generation,r=state.room,report=inspectSpace(r,state.layout);this.root.position.set(-r.w/2,0,-r.d/2);
  const lighting=ROOM_LIGHTS[state.phase==='setup'?0:state.turn%3];this.scene.background.set(lighting.background);this.sun.color.set(lighting.sun);this.sun.intensity=lighting.intensity;this.ambient.intensity=lighting.ambient;this.scene.environmentIntensity=state.phase==='service'&&state.turn%3===2?.25:.65;this.renderer.toneMappingExposure=lighting.exposure;this.sun.position.set(state.turn%3===2?5:-6,10,7);host.dataset.period=lighting.name;host.dataset.models='loading';const pending=[];
  if(this.roomKey!==`${r.pyeong}-${r.shape}`){const size=Math.max(r.w,r.d);this.camera.position.set(size*1.05,size*.95,size*1.25);this.controls.target.set(0,.3,0);this.roomKey=`${r.pyeong}-${r.shape}`;}
  const look=state.look||{},floorMat=mat(look.floor||'#ffffff');this.floor=box(r.w,.12,r.d,'#c7af89',r.w/2,-.065,r.d/2);this.floor.material=floorMat;this.root.add(this.floor);
  if(!this.floorTexture){this.floorTexture=new THREE.TextureLoader().load(new URL('../assets/oak-floor.webp',import.meta.url).href,texture=>{texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(3,3);floorMat.map=texture;floorMat.needsUpdate=true;},undefined,()=>{});}else{floorMat.map=this.floorTexture;floorMat.needsUpdate=true;}
  // Architectural shell: true internal dimensions, cutaway walls and a glazed shopfront.
  this.root.add(box(r.w+.15,.3,r.d+.15,'#738375',r.w/2,-.27,r.d/2));
  this.root.add(box(r.w,2.7,.12,look.wall||'#e7e3d6',r.w/2,1.35,-.07),box(.12,2.7,r.d,look.side||'#d7dfd3',-.07,1.35,r.d/2));
  this.root.add(box(r.w,.76,.025,look.panel||'#3e6357',r.w/2,.38,.006),box(r.w,.045,.07,'#b29366',r.w/2,.78,.02),box(r.w,.09,.08,'#506554',r.w/2,.045,.02));
  for(let x=.25;x<r.w;x+=.5)this.root.add(box(.018,.62,.02,'#678271',x,.37,.024));
  this.root.add(box(r.w,.16,.22,'#6e7867',r.w/2,2.67,.06));
  for(let z=1.2;z<r.d-1;z+=1.8){this.root.add(box(.03,1.3,1.2,'#789c90',.01,1.5,z));for(const zz of [-.62,.62])this.root.add(box(.07,1.45,.06,'#f3e8c9',.06,1.5,z+zz));this.root.add(box(.1,.07,1.3,'#e9dcbb',.08,.82,z),box(.07,.07,1.3,'#f3e8c9',.06,2.22,z));}
  for(let x=.5;x<r.w;x+=1.7){this.root.add(box(1.3,.05,.23,'#9c7f53',x,1.8,.12));for(let j=0;j<3;j++)this.root.add(cylinder(.055,.12,'#f1e9d5',x-.35+j*.22,1.89,.12));}
  const sign=label('OPEN IN SEOUL',{bg:'#244e40',color:'#f4d78e',scale:1.2});sign.position.set(r.w/2,2.5,.03);this.root.add(sign);
  const entry=label('입구 · 주통로 120cm',{scale:.8});entry.position.set(r.w/2,.1,r.d+.45);this.root.add(entry);
  for(const x of [r.w*.24,r.w*.76]){this.root.add(cylinder(.012,.75,'#45564a',x,2.7,r.d*.42));const shade=new THREE.Mesh(new THREE.ConeGeometry(.25,.25,24,1,true),mat('#ddc385',.45));shade.rotation.z=Math.PI;shade.position.set(x,2.25,r.d*.42);this.root.add(shade);const bulb=new THREE.Mesh(new THREE.SphereGeometry(.065,12,8),new THREE.MeshBasicMaterial({color:'#fff5ca'}));bulb.position.set(x,2.17,r.d*.42);this.root.add(bulb);const lamp=new THREE.PointLight('#ffd69a',state.phase==='service'&&state.turn%3===2?8:1.2,8,2);lamp.position.set(x,2.1,r.d*.42);this.root.add(lamp);}
  for(const item of state.layout){
   const group=procedural(item.kind);group.position.set(item.x,0,item.z);group.rotation.y=item.rotation===90?Math.PI/2:0;group.userData.itemId=item.id;this.root.add(group);
   if(['machine','plant','oven'].includes(item.kind)){const name=item.kind==='machine'?'espresso':item.kind==='oven'?'bakery-oven':'plant';pending.push(model(name).then(asset=>{if(!asset||this.generation!==generation)return;const d=DIMENSIONS[item.kind];group.traverse(o=>{if(o.geometry)o.geometry.dispose();});group.clear();if(item.kind==='machine'){group.add(box(1.2,.82,.7,'#9d8056'),box(1.23,.05,.73,'#ddd8c7',0,.85,0));const m=fittedModel(asset,1.08,.52,.62);m.position.y=.88;group.add(m);}else group.add(fittedModel(asset,d.w,d.h,d.d));}));}
   if(item.kind==='table')pending.push(model('chair').then(asset=>{if(!asset||this.generation!==generation)return;for(const z of [-.62,.62]){const m=fittedModel(asset,.46,.82,.52);m.position.z=z;m.rotation.y=z>0?Math.PI:0;group.add(m);}group.children.filter(c=>c.type==='Group'&&!c.userData.ai).forEach(c=>{c.traverse(o=>{if(o.geometry)o.geometry.dispose();});group.remove(c);});}));
   const bad=report.errors.some(e=>e.ids.includes(item.id)),warn=report.warnings.some(e=>e.ids.includes(item.id)),isSelected=item.id===ui.selected;
   if(ui.measure||bad||isSelected){this.root.add(rect(footprint(item,true),bad?'#cd5f4e':warn?'#c29d39':'#cca64b',.035));if(isSelected||bad)this.root.add(rect(footprint(item),bad?'#d55442':'#2f8b6c',.04));}
   if(isSelected){const d=DIMENSIONS[item.kind],tag=label(`${d.name} · ${Math.round(d.w*100)}×${Math.round(d.d*100)}cm`,{scale:.9});tag.renderOrder=12;tag.position.set(item.x,d.h+.45,item.z);this.root.add(tag);}
  }
  Promise.all(pending).then(()=>{if(this.generation===generation)host.dataset.models='loaded';});
  if(ui.measure){
   const a=report.aisle,mesh=new THREE.Mesh(new THREE.PlaneGeometry(a.w,a.d),new THREE.MeshBasicMaterial({color:'#86b092',transparent:true,opacity:.27,depthWrite:false}));mesh.rotation.x=-Math.PI/2;mesh.position.set(a.x+a.w/2,.018,a.z+a.d/2);this.root.add(mesh,rect(a,'#5c9470'));
   for(let x=0;x<r.w;x+=.5)this.root.add(line([[x,.012,0],[x,.012,r.d]],'#bdba9b'));
   for(let z=0;z<r.d;z+=.5)this.root.add(line([[0,.012,z],[r.w,.012,z]],'#bdba9b'));
   for(const distance of report.distances.filter(d=>d.a===ui.selected||d.b===ui.selected).slice(0,3)){const a=state.layout.find(i=>i.id===distance.a),b=state.layout.find(i=>i.id===distance.b);this.root.add(line([[a.x,.08,a.z],[b.x,.08,b.z]],distance.distance<.9?'#d06b4b':'#59885c'));const tag=label(`의자 뒤 ${Math.round(distance.distance*100)}cm`,{scale:.7,color:distance.distance<.9?'#a33d2e':'#315b43'});tag.position.set((a.x+b.x)/2,.35,(a.z+b.z)/2);this.root.add(tag);}
  }
  const width=label(`${r.w.toFixed(2)}m`,{scale:.65}),depth=label(`${r.d.toFixed(2)}m`,{scale:.65});width.position.set(r.w/2,-.1,r.d+.85);depth.position.set(r.w+.6,.1,r.d/2);this.root.add(width,depth);
  if(state.phase==='service'){
   const paths=walkGrid(r,state.layout),tables=state.layout.filter(i=>i.kind==='table');
   for(let i=0;i<Math.min(state.crowd??6,tables.length);i++){const table=tables[i],path=paths.pathTo(table);if(!path)continue;const mesh=person(['#d5b967','#ba7967','#4b7e87','#727c60'][i%4]);let badge=null;if(i<2){badge=label(state.last?.wait>4?'잠시 기다릴게요':'커피 한 잔 주세요',{scale:.55});badge.position.y=1.83;mesh.add(badge);}this.root.add(mesh);this.people.push({mesh,path,table,badge});}
   for(let j=0;j<Math.min(state.staff[1]||0,tables.length);j++){const t=tables[tables.length-1-j],hall=person('#eee5cd',true);hall.position.set(t.x-.95,0,t.z+.15);hall.rotation.y=Math.PI/2;const tag=label('홀 담당',{scale:.75});tag.position.y=1.83;hall.add(tag);this.root.add(hall);this.workers.push(hall);} // 홀 직원: 뒤쪽 테이블 옆에 선다(손님은 앞쪽 테이블부터 앉는다)
   for(const item of state.layout.filter(i=>i.kind==='counter'||i.kind==='machine'&&state.staff[0]>0||i.kind==='oven'&&state.staff[2]>0||i.kind==='stove'&&state.staff[3]>0)){const staff=person('#eee5cd',true);staff.position.set(item.x,0,item.z+.85);staff.rotation.y=Math.PI;this.root.add(staff);this.workers.push(staff);
    if(item.kind!=='counter')for(let j=0;j<4;j++){const puff=new THREE.Mesh(new THREE.SphereGeometry(1,10,8),new THREE.MeshBasicMaterial({color:'#fff5df',transparent:true,opacity:.1,depthWrite:false}));puff.userData={x:item.x+.2,base:item.kind==='machine'?1.3:1.35};puff.position.set(item.x+.2,1.3,item.z);puff.scale.setScalar(.1);this.root.add(puff);this.steam.push(puff);}
   }
  }
  this.controls.update();this.renderer.render(this.scene,this.camera);host.dataset.renderer='webgl';
 }
 view(top=false){const size=Math.max(this.state?.room?.w||7,7);if(top)this.camera.position.set(.01,size*1.7,.01);else this.camera.position.set(size,size*.95,size*1.25);this.controls.target.set(0,.2,0);this.controls.update();}
}
