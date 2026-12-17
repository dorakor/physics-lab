import * as THREE from 'three';

const $ = id => document.getElementById(id);
const homeView=$('homeView'), labView=$('labView'), sceneHost=$('scene');
let current='pendulum', renderer, scene, camera, controlsLike, objectGroup, animationId;
let running=false, elapsed=0, lastTime=0, angle=0, graphData=[];
const G=9.81;
const fmt=(n,d=2)=>Number(n).toFixed(d).replace('.',',');

function showHome(){stop();labView.classList.remove('active');homeView.classList.add('active');}
function showLab(type){current=type;homeView.classList.remove('active');labView.classList.add('active');configureLab();initThree();updateModel();updateMetrics();drawGraph();window.scrollTo({top:0,behavior:'smooth'});}
$('homeLink').addEventListener('click',e=>{e.preventDefault();showHome()});
$('backHome').addEventListener('click',showHome);
document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>showLab(b.dataset.open)));

function configureLab(){
 const isP=current==='pendulum';
 $('labEyebrow').textContent=isP?'ЭКСПЕРИМЕНТ 01':'ЭКСПЕРИМЕНТ 02';
 $('labTitle').textContent=isP?'Математический маятник':'Наклонная плоскость';
 $('labSubtitle').textContent=isP?'Исследование периода малых колебаний':'Исследование движения тела по наклонной поверхности';
 $('pendulumControls').hidden=!isP;$('planeControls').hidden=isP;
 $('formulaTitle').textContent=isP?'Период малых колебаний':'Ускорение тела на плоскости';
 $('formula').textContent=isP?'T = 2π√(l / g)':'a = g(sin θ − μ cos θ)';
 $('formulaNote').textContent=isP?'В идеальной модели период не зависит от массы груза. Формула справедлива для малых углов.':'Без трения ускорение равно g · sin θ. При наличии трения учитывается коэффициент μ.';
 $('graphTitle').textContent=isP?'Угол отклонения':'Скорость тела';
 $('graphUnit').textContent=isP?'градусы':'м/с';
 $('simState').textContent='ГОТОВ К ЗАПУСКУ';
 resetRun();
}
function readParams(){return current==='pendulum'?{l:+$('length').value,m:+$('mass').value,a:+$('angle').value*Math.PI/180}:{theta:+$('incline').value*Math.PI/180,m:+$('planeMass').value,friction:$('friction').checked,mu:+$('mu').value};}
function updateLabels(){
 $('lengthValue').textContent=fmt($('length').value,1);$('massValue').textContent=fmt($('mass').value,1);$('angleValue').textContent=$('angle').value;
 $('inclineValue').textContent=$('incline').value;$('planeMassValue').textContent=fmt($('planeMass').value,1);$('muValue').textContent=fmt($('mu').value,2);
 $('frictionRow').hidden=!$('friction').checked;
}
['length','mass','angle','incline','planeMass','mu','friction'].forEach(id=>$(id).addEventListener('input',()=>{updateLabels();stop();updateModel();updateMetrics();drawGraph()}));
$('resetParams').addEventListener('click',()=>{Object.entries({length:1,mass:.5,angle:20,incline:30,planeMass:1,mu:.1}).forEach(([id,v])=>$(id).value=v);$('friction').checked=false;updateLabels();stop();updateModel();updateMetrics();drawGraph()});
updateLabels();

function initThree(){
 if(renderer){renderer.setSize(sceneHost.clientWidth,sceneHost.clientHeight);return;}
 const w=sceneHost.clientWidth,h=sceneHost.clientHeight;
 scene=new THREE.Scene();scene.background=new THREE.Color(0xf1f5f8);
 camera=new THREE.PerspectiveCamera(38,w/h,.1,100);camera.position.set(5.2,4.0,7.8);camera.lookAt(0,1.35,0);
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(w,h);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;sceneHost.innerHTML='';sceneHost.appendChild(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xffffff,0x8999aa,2));
 const key=new THREE.DirectionalLight(0xffffff,2.1);key.position.set(4,7,5);key.castShadow=true;scene.add(key);
 const fill=new THREE.DirectionalLight(0xdbe8ff,.8);fill.position.set(-4,3,-4);scene.add(fill);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0xf1f5f8,roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.04;floor.receiveShadow=true;scene.add(floor);
 objectGroup=new THREE.Group();scene.add(objectGroup);
 let dragging=false,px=0,py=0;
 renderer.domElement.addEventListener('pointerdown',e=>{dragging=true;px=e.clientX;py=e.clientY;renderer.domElement.setPointerCapture(e.pointerId)});
 renderer.domElement.addEventListener('pointermove',e=>{if(!dragging)return;const dx=e.clientX-px,dy=e.clientY-py;objectGroup.rotation.y+=dx*.008;camera.position.y=Math.max(1.3,Math.min(7,camera.position.y+dy*.01));px=e.clientX;py=e.clientY});
 renderer.domElement.addEventListener('pointerup',()=>dragging=false);
 renderer.domElement.addEventListener('wheel',e=>{camera.position.multiplyScalar(e.deltaY>0?1.06:.94);camera.position.clampLength(4,12);},{passive:true});
 animate();
 window.addEventListener('resize',()=>{if(!renderer)return;const w=sceneHost.clientWidth,h=sceneHost.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);if(typeof drawGraph==='function')drawGraph()});
}
function material(color,roughness=.55){return new THREE.MeshStandardMaterial({color,roughness,metalness:.05})}
function clearGroup(){while(objectGroup.children.length){const c=objectGroup.children[0];objectGroup.remove(c);c.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}})}}
function addMesh(geo,mat,x,y,z){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;objectGroup.add(m);return m}
let bob, stringMesh, planeBlock, planeBase;
function updateModel(){
 if(!renderer)return;
 clearGroup();
 const p=readParams();
 if(current==='pendulum'){
   // Compact, centered pendulum: support, pivot, string and bob share one axis.
   addMesh(new THREE.BoxGeometry(1.25,.14,.42),material(0x536273),0,3.05,0);
   addMesh(new THREE.BoxGeometry(.14,.28,.14),material(0x8292a2),0,2.86,0);
   const length=p.l*1.45;
   stringMesh=addMesh(new THREE.CylinderGeometry(.018,.018,length,12),material(0x647486),0,2.86-length/2,0);
   bob=addMesh(new THREE.SphereGeometry(.19+p.m*.025,32,24),new THREE.MeshStandardMaterial({color:0x3477eb,metalness:.12,roughness:.3}),0,2.86-length,0);
   const ring=addMesh(new THREE.TorusGeometry(.23,.012,8,48),material(0xa6b7c8),0,.015,0);
   ring.rotation.x=Math.PI/2;
   setPendulumAngle(p.a);
 }else{
   // Ramp rises to the right; the block starts high and travels down the slope.
   const theta=p.theta, len=3.8, thick=.16;
   const centerY=(len/2)*Math.sin(theta);
   planeBase=addMesh(new THREE.BoxGeometry(len,thick,.95),material(0xc5d1dc),0,centerY,0);
   planeBase.rotation.z=theta;
   const lowX=-1.55*Math.cos(theta);
   const highX=1.55*Math.cos(theta);
   const surfaceY=x=>centerY+x*Math.sin(theta);
   const support1=addMesh(new THREE.BoxGeometry(.22,Math.max(.25,surfaceY(lowX)-.02),.78),material(0x8c9baa),lowX,Math.max(.13,surfaceY(lowX)/2),0);
   const support2=addMesh(new THREE.BoxGeometry(.22,Math.max(.25,surfaceY(highX)-.02),.78),material(0x8c9baa),highX,Math.max(.13,surfaceY(highX)/2),0);
   planeBlock=addMesh(new THREE.BoxGeometry(.48,.48,.48),new THREE.MeshStandardMaterial({color:0x3477eb,roughness:.3}),1.05*Math.cos(theta),surfaceY(1.05*Math.cos(theta))+.31,0);
   planeBlock.rotation.z=theta;
 }
 renderer.render(scene,camera);
}
function setPendulumAngle(a){if(!bob||!stringMesh)return;const p=readParams(),len=p.l*1.45;const x=len*Math.sin(a),y=2.86-len*Math.cos(a);bob.position.set(x,y,0);stringMesh.position.set(x/2,2.86-len/2*Math.cos(a),0);stringMesh.rotation.z=-a;}
function animate(t=0){animationId=requestAnimationFrame(animate);if(running){const dt=Math.min((t-lastTime)/1000,.04);elapsed+=dt;if(current==='pendulum'){const p=readParams();const omega=Math.sqrt(G/p.l);angle=p.a*Math.cos(omega*elapsed);setPendulumAngle(angle);graphData.push({t:elapsed,v:angle*180/Math.PI});}else{const p=readParams();const acc=G*(Math.sin(p.theta)-(p.friction?p.mu*Math.cos(p.theta):0));const v=Math.max(0,acc*elapsed);if(planeBlock){const d=Math.min(2.0,.5*acc*elapsed*elapsed);const x0=1.05*Math.cos(p.theta);const x=x0-d*Math.cos(p.theta);const centerY=1.9*Math.sin(p.theta);planeBlock.position.x=x;planeBlock.position.y=centerY+x*Math.sin(p.theta)+.31; }graphData.push({t:elapsed,v});}if(graphData.length>180)graphData.shift();if(elapsed>12){running=false;$('runButton').disabled=false;$('stopButton').disabled=true;$('simState').textContent='ОПЫТ ЗАВЕРШЁН';}if(Math.floor(elapsed*5)!==Math.floor((elapsed-dt)*5)){updateMetrics();drawGraph();}}lastTime=t;if(renderer)renderer.render(scene,camera);}
function resetRun(){running=false;elapsed=0;angle=0;graphData=[];$('runButton').disabled=false;$('stopButton').disabled=true;}
function stop(){running=false;$('runButton').disabled=false;$('stopButton').disabled=true;if($('simState'))$('simState').textContent='ПАУЗА';}
$('runButton').addEventListener('click',()=>{if(current==='plane'&&readParams().friction){const p=readParams();if(G*(Math.sin(p.theta)-p.mu*Math.cos(p.theta))<=0){$('simState').textContent='НЕТ ДВИЖЕНИЯ';return;}}if(elapsed>=12)resetRun();running=true;lastTime=performance.now();$('runButton').disabled=true;$('stopButton').disabled=false;$('simState').textContent='ЭКСПЕРИМЕНТ ИДЁТ';});
$('stopButton').addEventListener('click',()=>{stop();$('simState').textContent='ПАУЗА';});
$('resetCamera').addEventListener('click',()=>{if(objectGroup)objectGroup.rotation.set(0,0,0);if(camera){camera.position.set(5.2,4.0,7.8);camera.lookAt(0,1.35,0)}});
function updateMetrics(){
 const p=readParams();let metrics;
 if(current==='pendulum'){const T=2*Math.PI*Math.sqrt(p.l/G);metrics=[['Период T',fmt(T,2),'с'],['Частота ν',fmt(1/T,2),'Гц'],['Масса груза',fmt(p.m,1),'кг']];}
 else{const a=G*(Math.sin(p.theta)-(p.friction?p.mu*Math.cos(p.theta):0));metrics=[['Ускорение a',fmt(Math.max(0,a),2),'м/с²'],['Угол наклона',fmt(p.theta*180/Math.PI,0),'°'],['Масса тела',fmt(p.m,1),'кг']];}
 $('results').innerHTML=metrics.map(m=>`<div class="metric"><span>${m[0]}</span><strong>${m[1]}</strong><small>${m[2]}</small></div>`).join('');
}
function drawGraph(){
 const c=$('graph'),ctx=c.getContext('2d'),dpr=window.devicePixelRatio||1,w=c.clientWidth,h=150;c.width=w*dpr;c.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
 const pad={l:31,r:8,t:8,b:22},gw=w-pad.l-pad.r,gh=h-pad.t-pad.b;
 ctx.strokeStyle='#e8edf2';ctx.lineWidth=1;for(let i=0;i<5;i++){const y=pad.t+i*gh/4;ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();}
 ctx.fillStyle='#8c98a3';ctx.font='10px sans-serif';ctx.fillText('0',8,h-13);ctx.fillText('Время, с',w-57,h-5);
 const data=graphData.length?graphData:Array.from({length:40},(_,i)=>{const t=i/5;const p=readParams();return {t,v:current==='pendulum'?p.a*180/Math.PI*Math.cos(Math.sqrt(G/p.l)*t):Math.max(0,(G*(Math.sin(p.theta)-(p.friction?p.mu*Math.cos(p.theta):0)))*t)}});
 const maxT=Math.max(8,data[data.length-1].t,1),vals=data.map(d=>d.v),maxV=current==='pendulum'?Math.max(40,...vals.map(Math.abs)):Math.max(2,...vals);
 ctx.strokeStyle='#2768e8';ctx.lineWidth=2.2;ctx.lineJoin='round';ctx.beginPath();data.forEach((d,i)=>{const x=pad.l+d.t/maxT*gw,y=pad.t+gh/2-d.v/maxV*(gh/2*.88);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.stroke();
}
window.addEventListener('load',()=>{updateLabels();});
