import { forwardRef,useEffect,useImperativeHandle,useRef,useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { boundsFor,outlineFor,panelLayout,WOODS } from './model';
import { renderPanel } from './paint';
import { reliefMap } from './relief';
import { sculptedGeometry } from './sculpt';

const scale=.01;
const vectors={
  studio:[.27,.16,1], front:[0,0,1], side:[.88,.18,.65], exploded:[.66,.25,1],
  gallery:[.12,.025,1], living:[.24,.015,1], evening:[-.24,.015,1],
};
export const rooms=['gallery','living','evening'];

function dispose(root) {
  const sources=new Set();
  root.traverse(o=>{
    o.geometry?.dispose();
    const materials=o.material ? [o.material].flat() : [];
    for(const m of materials) {
      if(m.map) sources.add(m.map);
      m.dispose();
    }
  });
  for(const map of sources) map.dispose();
  root.removeFromParent();
}

function box(parent,w,h,d,x,y,z,color,roughness=.85) {
  const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness}));
  m.position.set(x,y,z);
  m.castShadow=true;
  m.receiveShadow=true;
  parent.add(m);
  return m;
}

function shapeFrom(points,width,height) {
  const path=new T.Shape();
  points.forEach(([x,y],i)=>{
    const u=(x-.5)*width,v=(.5-y)*height;
    if(i) path.lineTo(u,v); else path.moveTo(u,v);
  });
  path.closePath();
  return path;
}

function panelMesh(panel,woodImage) {
  const w=panel.width*scale,h=panel.height*scale;
  const relief=reliefMap(panel);
  const geometry=relief ? sculptedGeometry(panel,relief) : new T.ExtrudeGeometry(shapeFrom(outlineFor(panel),w,h),{depth:panel.depth*scale,bevelEnabled:false});
  const pos=geometry.getAttribute('position'), uv=geometry.getAttribute('uv');
  for(let i=0;i<pos.count;i++) uv.setXY(i,pos.getX(i)/w+.5,pos.getY(i)/h+.5);
  const texture=new T.CanvasTexture(renderPanel(panel,woodImage));
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const wood=WOODS[panel.wood];
  const edge=new T.Color(wood.color).lerp(new T.Color(panel.color),.32);
  const mesh=new T.Mesh(geometry,[new T.MeshStandardMaterial({map:texture,roughness:wood.roughness}),
    new T.MeshStandardMaterial({color:edge,roughness:wood.roughness})]);
  mesh.castShadow=true;mesh.receiveShadow=true;
  return mesh;
}

function frameMesh(frame,bounds) {
  const w=bounds.width*scale,h=bounds.height*scale;
  const innerGap=frame.profile==='float' ? .013 : .0005;
  const lip=frame.width*scale;
  const radius=frame.profile==='bevel' ? lip*.23 : frame.profile==='round' ? lip*.33 : 0;
  const outerW=w/2+innerGap+lip,outerH=h/2+innerGap+lip;
  const innerW=w/2+innerGap+radius,innerH=h/2+innerGap+radius;
  const shape=shapeFrom([[0,0],[1,0],[1,1],[0,1]],outerW*2,outerH*2);
  const hole=new T.Path();
  hole.moveTo(-innerW,-innerH);
  hole.lineTo(innerW,-innerH);
  hole.lineTo(innerW,innerH);
  hole.lineTo(-innerW,innerH);
  hole.closePath();
  shape.holes.push(hole);
  const d=frame.depth*scale;
  const bevel=Math.min(radius,d*.35);
  const geometry=new T.ExtrudeGeometry(shape,{depth:Math.max(.001,d-2*bevel),bevelEnabled:bevel>0,
    bevelThickness:bevel,bevelSize:bevel,bevelSegments:frame.profile==='round'?5:1});
  const wood=WOODS[frame.wood];
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({
    color:new T.Color(wood.color).lerp(new T.Color(frame.tint),.68),roughness:wood.roughness,
  }));
  mesh.position.z=bevel;
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  return mesh;
}

function backdrop(view) {
  const set=new T.Group();
  if(!rooms.includes(view)) return set;
  const evening=view==='evening',living=view!=='gallery';
  box(set,18,6,.1,0,2.7,-.092,evening?'#67695e':living?'#c2af97':'#d7cdb8').castShadow=false;
  box(set,18,.1,12,0,-.055,5.9,evening?'#584335':'#ad9173').castShadow=false;
  box(set,18,.065,.028,0,.033,-.027,evening?'#595549':'#b0a18a');
  if(!living) {
    box(set,1.3,.44,.42,-1.7,.24,.89,'#7c5e47');
    box(set,1.20,.06,.36,-1.7,.05,.89,'#48382e');
    return set;
  }
  const sofa=evening?'#756451':'#9a8570',seat=evening?'#8a775f':'#b6a18b';
  box(set,2.5,.32,.78,0,.22,.52,sofa);
  box(set,2.4,.43,.20,0,.57,.25,sofa);
  for(const x of [-.73,0,.73]) box(set,.70,.13,.61,x,.43,.56,seat);
  for(const x of [-1.17,1.17]) box(set,.21,.33,.79,x,.49,.51,sofa);
  box(set,.45,.43,.18,-.83,.66,.42,evening?'#4d564c':'#777b67').rotation.z=.15;
  box(set,.40,.39,.18,.83,.62,.44,'#c0aa8c').rotation.z=-.12;
  box(set,.035,1.55,.035,1.65,.78,.26,'#6d5640');
  box(set,.36,.025,.36,1.65,.015,.26,'#6d5640');
  const shade=new T.Mesh(new T.CylinderGeometry(.13,.25,.25,32),new T.MeshStandardMaterial({
    color:'#dbbd8c',roughness:.7,emissive:evening?'#a85e24':'#24150b',emissiveIntensity:evening?.7:.09,
  }));
  shade.position.set(1.65,1.47,.26);
  set.add(shade);
  if(evening) {
    const lamp=new T.PointLight('#ffc38a',9,3);
    lamp.position.set(1.65,1.37,.46);
    set.add(lamp);
  }
  return set;
}

function fit(s) {
  if(!s.bounds) return;
  const {camera,controls,view,bounds}=s;
  const room=rooms.includes(view);
  const target=new T.Vector3(0,room?1.20:0,0);
  const vertical=Math.max(bounds.height*scale,room?2.55:.33);
  const horizontal=Math.max(bounds.width*scale,room?3.5:.33);
  const fov=T.MathUtils.degToRad(camera.fov);
  const diagonal=Math.max(vertical,horizontal/Math.max(.4,camera.aspect));
  const distance=diagonal/(2*Math.tan(fov/2))*(room?1.21:view==='side'?1.09:1.32);
  const heading=new T.Vector3(...vectors[view]).normalize().multiplyScalar(distance);
  camera.position.copy(target).add(heading);
  controls.target.copy(target);
  controls.minDistance=Math.max(.12,distance/9);
  controls.maxDistance=Math.max(15,distance*6);
  controls.update();
}

const Scene=forwardRef(function Scene({project,view,woodImage},ref) {
  const host=useRef(null), engine=useRef(null);
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{
    const el=host.current;
    let renderer;
    try { renderer=new T.WebGLRenderer({antialias:true,alpha:true}); } catch {
      setUnavailable(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
    renderer.setClearColor(0x282820,0);
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.22;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.025,140);
    const controls=new OrbitControls(camera,renderer.domElement);
    controls.enableDamping=true;controls.dampingFactor=.085;
    controls.maxPolarAngle=Math.PI*.84;
    const ambience=new T.HemisphereLight('#f0eadc','#8d8779',2.45);
    scene.add(ambience);
    const key=new T.DirectionalLight('#fff0d9',2.35);
    key.position.set(-2.8,5.0,4.6);
    key.castShadow=true;
    key.shadow.mapSize.set(1536,1536);
    key.shadow.camera.left=-5;key.shadow.camera.right=5;
    key.shadow.camera.top=5;key.shadow.camera.bottom=-4;
    key.shadow.normalBias=.002;key.shadow.bias=-.0002;
    scene.add(key);
    const fill=new T.DirectionalLight('#e2e8ff',.63);
    fill.position.set(3,1,2);
    scene.add(fill);
    const s={renderer,scene,camera,controls,ambience,key,view:'studio',w:1,h:1,dirty:true};
    engine.current=s;
    const resize=()=>{
      const w=el.clientWidth,h=el.clientHeight;
      if(!w||!h) return;
      const refit=s.w<=1||s.h<=1||Math.abs((w/h)/(s.w/s.h)-1)>.08;
      s.w=w;s.h=h;
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      if(refit) fit(s);
      s.dirty=true;
    };
    const obs=new ResizeObserver(resize);obs.observe(el);resize();
    let id=0;
    const render=()=>{
      id=requestAnimationFrame(render);
      if(!el.clientWidth||!el.clientHeight) return;
      const moved=controls.update();
      if(moved||s.dirty) renderer.render(scene,camera);
      s.dirty=false;
    };
    render();
    return ()=>{
      cancelAnimationFrame(id);obs.disconnect();controls.dispose();
      if(s.art)dispose(s.art);if(s.room)dispose(s.room);
      renderer.dispose();renderer.domElement.remove();engine.current=null;
    };
  },[]);
  useEffect(()=>{
    const s=engine.current;
    if(!s) return;
    if(s.art)dispose(s.art);
    const all=panelLayout(project.panels);
    const shown=all.filter(({panel})=>panel.visible);
    const bounds=boundsFor(project.panels);
    const art=new T.Group();
    for(const [index,entry] of shown.entries()) {
      const {panel,z}=entry;
      const mesh=panelMesh(panel,woodImage);
      mesh.position.set((panel.x-bounds.x)*scale,(panel.y-bounds.y)*scale,
        z*scale + (view==='exploded'?index*.15:0)+index*.00008);
      art.add(mesh);
    }
    if(project.frame.profile!=='none' && view!=='exploded') art.add(frameMesh(project.frame,bounds));
    art.position.y=rooms.includes(view)?1.66:0;
    s.scene.add(art);s.art=art;s.dirty=true;
    const previous=s.bounds;
    s.bounds=bounds;
    if(s.view!==view || !previous || Math.abs(previous.width-bounds.width)>10 || Math.abs(previous.height-bounds.height)>10) {
      if(s.room) dispose(s.room);
      s.view=view;
      s.room=backdrop(view);
      s.scene.add(s.room);
      s.ambience.intensity=view==='evening'?1.28:2.45;
      s.key.intensity=view==='evening'?1.26:2.35;
      fit(s);
    }
  },[project,view,woodImage]);
  useImperativeHandle(ref,()=>({
    reset(){ const s=engine.current; if(s){fit(s);s.dirty=true;} },
    async exportPng() {
      const s=engine.current;
      if(!s||s.w<=1||s.h<=1) throw Error('Apri l’anteprima 3D prima di esportare.');
      const {renderer,scene,camera,w,h}=s;
      const ratio=renderer.getPixelRatio(), k=2560/Math.max(w,h);
      const oldAlpha=renderer.getClearAlpha(), oldColor=renderer.getClearColor(new T.Color());
      renderer.setPixelRatio(1);
      renderer.setSize(Math.round(w*k),Math.round(h*k),false);
      renderer.setClearColor(0x35362d,1);
      let result;
      try {
        renderer.render(scene,camera);
        result=new Promise(resolve=>renderer.domElement.toBlob(resolve,'image/png'));
      } finally {
        renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);
        renderer.setClearColor(oldColor,oldAlpha);s.dirty=true;
      }
      const blob=await result;
      if(!blob?.size)throw Error('Impossibile creare il PNG.');
      return blob;
    },
  }),[]);
  return <div ref={host} className="scene" aria-label="Anteprima interattiva del quadro in 3D">
    {unavailable && <div className="scene-message"><strong>Anteprima 3D non disponibile</strong><span>Serve un browser con WebGL 2. Puoi continuare a disegnare nella vista 2D.</span></div>}
  </div>;
});
export default Scene;
