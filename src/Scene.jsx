import { forwardRef,useEffect,useImperativeHandle,useRef,useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { boundsFor,outlineFor,panelLayout,WOODS } from './model';
import { renderPanel } from './paint';
import { planInheritedCuts,reliefMap,sameCutSources } from './relief';
import { sculptedGeometry } from './sculpt';
import { solidAfterSaw,toPanel } from './saw';

const scale=.01;
const photo={width:4.7,height:4.7/(7360/4912),back:.62,anchorX:.674,anchorY:.325};
const photoDistance=(fov,aspect)=>Math.max(photo.height,photo.width/aspect)/(2*Math.tan(T.MathUtils.degToRad(fov)/2));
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
      if(m.map?.isCanvasTexture) sources.add(m.map);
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

function surfaceTexture(panel,woodImage,anisotropy,resolution=2048,referenceImage=null) {
  const texture=new T.CanvasTexture(renderPanel(panel,woodImage,resolution,referenceImage));
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=anisotropy;
  return texture;
}

function woodMaterial(parameters) {
  const material=new T.MeshStandardMaterial(parameters);
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        vec3 grain = texture2D(map, vMapUv).rgb;
        float value = dot(grain, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb *= mix(0.56, 1.23, smoothstep(0.04, 0.56, value));
      #endif
    `);
  };
  return material;
}

function panelMesh(panel,woodImage,materials,cutSources,referenceImage) {
  const w=panel.width*scale,h=panel.height*scale;
  const relief=reliefMap(panel,cutSources);
  const hasRaster=relief?.heights||relief?.inherited;
  const hasSaw=Boolean(relief?.saw?.length);
  const bevel=hasSaw?0:Math.min(.00035,panel.depth*scale*.1,w*.01,h*.01);
  const shapes=hasSaw&&!hasRaster ? solidAfterSaw(panel,relief.saw).map(item=>{
    const from=path=>shapeFrom(path.map(p=>toPanel(panel,p)),w,h);
    const shape=from(item.outer);
    shape.holes=item.holes.map(from);
    return shape;
  }) : [shapeFrom(outlineFor(panel),w,h)];
  const geometry=hasRaster ? sculptedGeometry(panel,relief) :
    new T.ExtrudeGeometry(shapes,{
      depth:Math.max(.0005,panel.depth*scale-2*bevel),bevelEnabled:bevel>0,
      bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,
    });
  if(!hasRaster) {
    geometry.translate(0,0,bevel);
    const pos=geometry.getAttribute('position'), uv=geometry.getAttribute('uv');
    const groups=[...geometry.groups];
    geometry.clearGroups();
    for(const {start,count,materialIndex} of groups) {
      for(let i=start;i<start+count;i++) {
        if(materialIndex===0)uv.setXY(i,pos.getX(i)/w+.5,pos.getY(i)/h+.5);
        else uv.setXY(i,uv.getY(i)*5.5,uv.getX(i)*.78+.5);
      }
      if(materialIndex===0) {
        geometry.addGroup(start,count/2,1);
        geometry.addGroup(start+count/2,count/2,0);
      } else geometry.addGroup(start,count,1);
    }
  }
  const photographic=Boolean(panel.reference&&referenceImage?.naturalWidth);
  const texture=photographic && !panel.strokes.some(stroke=>!stroke.profile)
    ? materials.artPhotos[panel.reference] : surfaceTexture(panel,woodImage,materials.anisotropy,2048,referenceImage);
  const wood=WOODS[panel.wood];
  const edge=new T.Color(wood.color).lerp(new T.Color(panel.color),.17);
  const strength=photographic?.09:.18+.45*panel.grain;
  const mesh=new T.Mesh(geometry,[
    new T.MeshPhysicalMaterial({
      map:texture,roughness:wood.roughness,roughnessMap:materials.roughness,
      normalMap:panel.width>=panel.height?materials.crossNormal:materials.normal,normalScale:new T.Vector2(strength,strength),
      clearcoat:photographic?.17:.12,clearcoatRoughness:.48,
      emissiveMap:photographic?texture:null,emissive:photographic?'#efeae1':'#000000',
      emissiveIntensity:photographic?.12:0,
    }),
    woodMaterial({
      map:materials.wood,color:edge,roughness:wood.roughness,normalMap:materials.normal,
      roughnessMap:materials.roughness,normalScale:new T.Vector2(.29,.29),
    }),
  ]);
  mesh.castShadow=true;
  mesh.receiveShadow=!photographic||Boolean(relief);
  return mesh;
}

function frameMesh(frame,bounds,materials) {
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
  const pos=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const vertical=Math.abs(x)/outerW>Math.abs(y)/outerH;
    uv.setXY(i,((vertical?x:y)+z)*5.4+.5,(vertical?y:x)*.86+.5);
  }
  const wood=WOODS[frame.wood];
  const mesh=new T.Mesh(geometry,woodMaterial({
    color:new T.Color(wood.color).lerp(new T.Color(frame.tint),.68),roughness:wood.roughness,
    map:materials.wood,normalMap:materials.normal,roughnessMap:materials.roughness,normalScale:new T.Vector2(.27,.27),
  }));
  mesh.position.z=bevel;
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  return mesh;
}

function backdrop(view,materials) {
  const set=new T.Group();
  if(!rooms.includes(view)) return set;
  if(view==='living') {
    const bg=new T.Mesh(new T.PlaneGeometry(photo.width,photo.height),new T.MeshBasicMaterial({
      map:materials.photo,toneMapped:false,
    }));
    bg.position.z=-photo.back;
    set.add(bg);
    return set;
  }
  const evening=view==='evening';
  box(set,18,6,.1,0,2.7,-.092,evening?'#67695e':'#d7cdb8').castShadow=false;
  box(set,18,.1,12,0,-.055,5.9,evening?'#584335':'#ad9173').castShadow=false;
  box(set,18,.065,.028,0,.033,-.027,evening?'#595549':'#b0a18a');
  if(!evening) {
    box(set,1.3,.44,.42,-1.7,.24,.89,'#7c5e47');
    box(set,1.20,.06,.36,-1.7,.05,.89,'#48382e');
    return set;
  }
  const sofa='#756451',seat='#8a775f';
  box(set,2.5,.32,.78,0,.22,.52,sofa);
  box(set,2.4,.43,.20,0,.57,.25,sofa);
  for(const x of [-.73,0,.73]) box(set,.70,.13,.61,x,.43,.56,seat);
  for(const x of [-1.17,1.17]) box(set,.21,.33,.79,x,.49,.51,sofa);
  box(set,.45,.43,.18,-.83,.66,.42,'#4d564c').rotation.z=.15;
  box(set,.40,.39,.18,.83,.62,.44,'#c0aa8c').rotation.z=-.12;
  box(set,.035,1.55,.035,1.65,.78,.26,'#6d5640');
  box(set,.36,.025,.36,1.65,.015,.26,'#6d5640');
  const shade=new T.Mesh(new T.CylinderGeometry(.13,.25,.25,32),new T.MeshStandardMaterial({
    color:'#dbbd8c',roughness:.7,emissive:'#a85e24',emissiveIntensity:.7,
  }));
  shade.position.set(1.65,1.47,.26);
  set.add(shade);
  const lamp=new T.PointLight('#ffc38a',9,3);
  lamp.position.set(1.65,1.37,.46);
  set.add(lamp);
  return set;
}

function fit(s) {
  if(!s.bounds) return;
  const {camera,controls,view,bounds}=s;
  const room=rooms.includes(view);
  controls.enableRotate=view!=='living';
  controls.enablePan=view!=='living';
  if(view==='living') {
    const distance=photoDistance(camera.fov,camera.aspect)-photo.back;
    controls.target.set(0,0,0);
    controls.minDistance=distance*.64;
    controls.maxDistance=distance*1.04;
    camera.position.set(0,0,distance);
    controls.update();
    return;
  }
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

const Scene=forwardRef(function Scene({project,view,woodImage,referenceImages},ref) {
  const host=useRef(null), engine=useRef(null);
  const [unavailable,setUnavailable]=useState(false);
  const [photoStatus,setPhotoStatus]=useState('loading');
  useEffect(()=>{
    const el=host.current;
    let renderer;
    try { renderer=new T.WebGLRenderer({antialias:true,alpha:true}); } catch {
      setUnavailable(true);
      return;
    }
    renderer.setClearColor(0x282820,0);
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.05;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.025,140);
    const controls=new OrbitControls(camera,renderer.domElement);
    controls.enableDamping=true;controls.dampingFactor=.085;
    controls.maxPolarAngle=Math.PI*.84;
    const ambience=new T.HemisphereLight('#f3f4ea','#9d8a76',1.72);
    scene.add(ambience);
    const key=new T.DirectionalLight('#fff1dc',2.38);
    key.position.set(-2.8,5.0,4.6);
    key.castShadow=true;
    const shadowSize=Math.min(3072,renderer.capabilities.maxTextureSize);
    key.shadow.mapSize.set(shadowSize,shadowSize);
    key.shadow.camera.left=-5;key.shadow.camera.right=5;
    key.shadow.camera.top=5;key.shadow.camera.bottom=-4;
    key.shadow.normalBias=.0008;key.shadow.bias=-.0001;
    scene.add(key,key.target);
    const fill=new T.DirectionalLight('#e2e8ff',.63);
    fill.position.set(3,1,2);
    scene.add(fill);
    const s={renderer,scene,camera,controls,ambience,key,view:'studio',w:1,h:1,dirty:true,meshes:new Map()};
    const loader=new T.TextureLoader();
    const anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());
    function loadTexture(path,{color=false,repeat=false,isPhoto=false}={}) {
      const t=loader.load(path,()=>{
        s.dirty=true;
        if(isPhoto&&engine.current===s)setPhotoStatus('ready');
      },undefined,()=>{if(isPhoto&&engine.current===s)setPhotoStatus('error');});
      if(color)t.colorSpace=T.SRGBColorSpace;
      t.anisotropy=anisotropy;
      if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;
      return t;
    }
    s.materials={anisotropy,
      photo:loadTexture('/assets/soggiorno.webp',{color:true,isPhoto:true}),
      artPhotos:Object.fromEntries(['estuario','duna'].map(id=>[id,loadTexture('/assets/'+id+'-superficie.webp',{color:true})])),
      wood:loadTexture('/assets/wood.webp',{color:true,repeat:true}),
      normal:loadTexture('/assets/wood-normal.webp',{repeat:true}),
      crossNormal:loadTexture('/assets/wood-normal.webp',{repeat:true}),
      roughness:loadTexture('/assets/wood-roughness.webp',{repeat:true}),
    };
    s.materials.crossNormal.center.set(.5,.5);
    s.materials.crossNormal.rotation=Math.PI/2;
    engine.current=s;
    const resize=()=>{
      const w=el.clientWidth,h=el.clientHeight;
      if(!w||!h) return;
      const refit=s.w<=1||s.h<=1||Math.abs((w/h)/(s.w/s.h)-1)>.08;
      s.w=w;s.h=h;
      renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1)*1.22,2.4,3300/Math.max(w,h)));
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
      for(const texture of [s.materials.photo,...Object.values(s.materials.artPhotos),s.materials.wood,s.materials.normal,s.materials.crossNormal,s.materials.roughness])texture.dispose();
      renderer.dispose();renderer.domElement.remove();engine.current=null;
    };
  },[]);
  useEffect(()=>{
    const s=engine.current;
    if(!s) return;
    const all=panelLayout(project.panels);
    const inherited=planInheritedCuts(all);
    const shown=all.filter(({panel})=>panel.visible);
    const bounds=boundsFor(project.panels);
    const art=new T.Group(), nextMeshes=new Map();
    for(const [index,entry] of shown.entries()) {
      const {panel,z}=entry;
      const cached=s.meshes.get(panel.id);
      const cutSources=inherited.get(panel.id);
      const referenceImage=referenceImages[panel.reference];
      const reusable=cached?.panel===panel && cached.woodImage===woodImage && cached.referenceImage===referenceImage && sameCutSources(cached.cutSources,cutSources);
      const mesh=reusable?cached.mesh:panelMesh(panel,woodImage,s.materials,cutSources,referenceImage);
      nextMeshes.set(panel.id,{panel,woodImage,mesh,cutSources,referenceImage});
      mesh.position.set((panel.x-bounds.x)*scale,(panel.y-bounds.y)*scale,
        z*scale + (view==='exploded'?index*.15:0)+index*.00008);
      art.add(mesh);
    }
    if(project.frame.profile!=='none' && view!=='exploded') art.add(frameMesh(project.frame,bounds,s.materials));
    if(view==='living') {
      art.position.set((photo.anchorX-.5)*photo.width,(.5-photo.anchorY)*photo.height,-.13);
      art.rotation.set(.015,-.13,-.033);
      const shadow=new T.Mesh(new T.PlaneGeometry(bounds.width*scale+.85,bounds.height*scale+.85),new T.ShadowMaterial({
        opacity:.27,depthWrite:false,
      }));
      shadow.position.z=-.008;
      shadow.receiveShadow=true;
      art.add(shadow);
    } else art.position.y=rooms.includes(view)?1.66:0;
    if(s.art)dispose(s.art);
    s.meshes=nextMeshes;
    s.scene.add(art);s.art=art;s.dirty=true;
    const previous=s.bounds;
    s.bounds=bounds;
    if(s.view!==view || !previous || Math.abs(previous.width-bounds.width)>10 || Math.abs(previous.height-bounds.height)>10) {
      if(s.room) dispose(s.room);
      s.view=view;
      s.room=backdrop(view,s.materials);
      s.scene.add(s.room);
      s.ambience.intensity=view==='evening'?1.08:1.72;
      s.key.intensity=view==='evening'?1.26:2.38;
      s.key.target.position.copy(art.position);
      s.key.position.copy(art.position).add(new T.Vector3(-3.2,4.0,4.8));
      const span=Math.max(.56,Math.max(bounds.width,bounds.height)*scale*.72+.27);
      const shadowCamera=s.key.shadow.camera;
      shadowCamera.left=-span; shadowCamera.right=span;
      shadowCamera.top=span; shadowCamera.bottom=-span;
      shadowCamera.updateProjectionMatrix();
      fit(s);
    }
  },[project,view,woodImage,referenceImages]);
  useImperativeHandle(ref,()=>({
    reset(){ const s=engine.current; if(s){fit(s);s.dirty=true;} },
    async exportPng() {
      const s=engine.current;
      if(!s||s.w<=1||s.h<=1) throw Error('Apri l’anteprima 3D prima di esportare.');
      const {renderer,scene,camera,w,h}=s;
      const ratio=renderer.getPixelRatio(), limit=Math.min(4096,renderer.capabilities.maxTextureSize), k=limit/Math.max(w,h);
      const photographic=s.view==='living';
      if(photographic&&!s.materials.photo.image)throw Error('La fotografia è ancora in caricamento.');
      const oldAlpha=renderer.getClearAlpha(), oldColor=renderer.getClearColor(new T.Color());
      const oldAspect=camera.aspect, oldZ=camera.position.z;
      const outW=photographic?limit:Math.round(w*k),outH=photographic?Math.round(limit*photo.height/photo.width):Math.round(h*k);
      if(photographic) {
        const zoom=(oldZ+photo.back)/photoDistance(camera.fov,oldAspect);
        camera.aspect=outW/outH;
        camera.position.z=photoDistance(camera.fov,camera.aspect)*zoom-photo.back;
        camera.updateProjectionMatrix();
      }
      renderer.setPixelRatio(1);
      renderer.setSize(outW,outH,false);
      renderer.setClearColor(s.view==='living'?0x262920:0x35362d,1);
      const snapshots=[];
      let result;
      try {
        const quality=Math.min(limit,Math.max(2048,Math.floor(Math.sqrt(78e6/Math.max(1,s.meshes.size)))));
        for(const {mesh,panel,woodImage,referenceImage} of s.meshes.values()) {
          const material=mesh.material[0];
          if(material.map===s.materials.artPhotos[panel.reference])continue;
          const high=surfaceTexture(panel,woodImage,s.materials.anisotropy,quality,referenceImage);
          snapshots.push({material,original:material.map,emissive:material.emissiveMap,high});
          material.map=high;
          if(material.emissiveMap)material.emissiveMap=high;
        }
        renderer.render(scene,camera);
        result=new Promise(resolve=>renderer.domElement.toBlob(resolve,'image/png'));
      } finally {
        for(const {material,original,emissive,high} of snapshots){material.map=original;material.emissiveMap=emissive;high.dispose();}
        if(photographic) {
          camera.aspect=oldAspect;camera.position.z=oldZ;camera.updateProjectionMatrix();
        }
        renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);
        renderer.setClearColor(oldColor,oldAlpha);s.dirty=true;
      }
      const blob=await result;
      if(!blob?.size)throw Error('Impossibile creare il PNG.');
      return blob;
    },
  }),[]);
  return <div ref={host} className="scene" aria-label="Anteprima interattiva del quadro in 3D">
    {!unavailable && view==="living" && photoStatus!=="ready" && <div className="scene-message">{photoStatus==="loading"?"Caricamento fotografia…":"Fotografia non disponibile."}</div>}
    {unavailable && <div className="scene-message"><strong>Anteprima 3D non disponibile</strong><span>Serve un browser con WebGL 2. Puoi continuare a disegnare nella vista 2D.</span></div>}
  </div>;
});
export default Scene;
