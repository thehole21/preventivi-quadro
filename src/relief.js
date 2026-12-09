import { boundsFor,clamp,outlineFor,panelLayout,WOODS } from './model';
import { applyStroke,panelPixels,renderPanel,trace } from './paint';
import { localSawPaths,projectedSawPaths,sawCanvasPath,unionSawPaths } from './saw';
import { millStroke } from './mill';

export const solidDepth=.006;

const localMaps=new WeakMap(), combinedMaps=new WeakMap();
const noCuts=Object.freeze([]);

// Geometry still follows the physical stack when a panel is hidden for inspection.
export function planInheritedCuts(layout) {
  const sources=layout.filter(({panel})=>(panel.saws?.length||panel.strokes.some(s=>s.workDepth<0&&!s.erase)));
  return new Map(layout.map(({panel,z})=>[panel.id,sources.filter(source=>
    source.end<=z+1e-8 &&
    Math.abs(panel.x-source.panel.x)<(panel.width+source.panel.width)/2 &&
    Math.abs(panel.y-source.panel.y)<(panel.height+source.panel.height)/2
  ).map(source=>source.panel)]));
}

export function sameCutSources(a,b) {
  return a.length===b.length && a.every((panel,i)=>panel===b[i]);
}
export function outlineDistance(u,v,points) {
  let inside=false;
  let distance=Infinity;
  for(let i=0,j=points.length-1;i<points.length;j=i++) {
    const [x,y]=points[j], [endX,endY]=points[i];
    const dx=endX-x,dy=endY-y, square=dx*dx+dy*dy;
    if(square===0)continue;
    const t=Math.max(0,Math.min(1,((u-x)*dx+(v-y)*dy)/square));
    distance=Math.min(distance,(u-x-t*dx)**2+(v-y-t*dy)**2);
    if((y>v)!==(endY>v) && u<x+(v-y)*dx/dy)inside=!inside;
  }
  return (inside?1:-1)*Math.sqrt(distance);
}



export function sampleHeight(x,y,{w,h,heights}) {
  if(!heights)return 0;
  const u=Math.max(0,Math.min(w-1,x-.5)),v=Math.max(0,Math.min(h-1,y-.5));
  const i=Math.floor(u),j=Math.floor(v), a=u-i,b=v-j;
  const right=Math.min(i+1,w-1),below=Math.min(j+1,h-1);
  return (1-b)*((1-a)*heights[j*w+i]+a*heights[j*w+right])+
    b*((1-a)*heights[below*w+i]+a*heights[below*w+right]);
}

function gridSize(panel) {
  const [w,h]=panelPixels(panel,440);
  return [Math.max(8,w),Math.max(8,h)];
}

function ownRelief(panel) {
  if(localMaps.has(panel))return localMaps.get(panel);
  const map=rasterizeRelief(panel);
  localMaps.set(panel,map);
  return map;
}

function rasterizeRelief(panel) {
  const working=panel.strokes.filter(stroke=>stroke.workDepth&&!stroke.erase);
  if(!working.length) return null;
  const [w,h]=gridSize(panel);
  const raster=document.createElement('canvas');
  raster.width=w;raster.height=h;
  const ctx=raster.getContext('2d',{willReadFrequently:true});
  const heights=new Float32Array(w*h);
  for(const stroke of working) {
    if(stroke.profile) {
      millStroke(panel,stroke,w,h,heights);
      continue;
    }
    ctx.clearRect(0,0,w,h);
    applyStroke(ctx,{...stroke,color:'#ffffff',opacity:1});
    const pixels=ctx.getImageData(0,0,w,h).data;
    // The full-depth core stays at the chosen depth while a soft brush feathers its shoulders.
    for(let i=0;i<heights.length;i++) {
      const strength=clamp(pixels[i*4+3]/165,0,1);
      heights[i]+=strength*stroke.workDepth;
    }
  }
  return {w,h,heights,hasCuts:working.some(stroke=>stroke.workDepth<0)};
}

const cutMargin=.006;

export function reliefMap(panel,sources=noCuts) {
  const own=ownRelief(panel);
  if(!sources.length&&!panel.saws?.length)return own;
  const cached=combinedMaps.get(panel);
  if(cached && sameCutSources(cached.sources,sources))return cached.map;
  const [w,h]=own?[own.w,own.h]:gridSize(panel);
  const pitch=w+1;
  const inherited=new Float32Array(pitch*(h+1)).fill(1);
  const inheritedFrom=[], sawSources=[];
  const targetOutline=panel.shape==='rectangle'?null:outlineFor(panel);

  for(const source of sources) {
    const saw=projectedSawPaths(panel,source);
    if(saw.length)sawSources.push(...saw);
    const raw=ownRelief(source);
    if(!raw?.hasCuts) {
      if(saw.length)inheritedFrom.push(source);
      continue;
    }
    const sourceOutline=source.shape==='rectangle'?null:outlineFor(source);
    const unit=Math.min(source.width,source.height);
    let touches=false;
    for(let y=0;y<=h;y++) {
      const v=.5+(source.y-panel.y+(y/h-.5)*panel.height)/source.height;
      for(let x=0;x<=w;x++) {
        const u=.5+(panel.x-source.x+(x/w-.5)*panel.width)/source.width;
        const depth=sampleHeight(u*raw.w,v*raw.h,raw);
        let edge=Math.min(u,v,1-u,1-v);
        if(sourceOutline && edge>=0)edge=outlineDistance(u,v,sourceOutline);
        const value=Math.max((depth+cutMargin)/unit,-edge);
        const index=y*pitch+x;
        inherited[index]=Math.min(inherited[index],value);
        if(value<0 && !touches && (!targetOutline || outlineDistance(x/w,y/h,targetOutline)>=0)) touches=true;
      }
    }
    if(touches||saw.length)inheritedFrom.push(source);
  }

  const inheritedSaw=unionSawPaths(sawSources);
  const saw=unionSawPaths([...localSawPaths(panel),...inheritedSaw]);
  const hasRasterCut=inherited.some(value=>value<0);
  const map=inheritedFrom.length||saw.length?{
    w,h,heights:own?.heights??null,hasCuts:hasRasterCut||Boolean(own?.hasCuts),
    inherited:hasRasterCut?inherited:null,inheritedFrom,saw,inheritedSaw,
  }:own;
  combinedMaps.set(panel,{sources,map});
  return map;
}

function addCutTriangle(path,nodes) {
  if(nodes.every(p=>p.value>=0))return;
  const polygon=[];
  for(let i=0;i<3;i++) {
    const a=nodes[(i+2)%3],b=nodes[i];
    if((a.value<0)!==(b.value<0)) {
      const t=a.value/(a.value-b.value);
      polygon.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
    }
    if(b.value<0)polygon.push(b);
  }
  path.moveTo(polygon[0].x,polygon[0].y);
  for(const p of polygon.slice(1))path.lineTo(p.x,p.y);
  path.closePath();
}

export function cutPath(map,panel,width,height,{inheritedOnly=false}={}) {
  if(!map?.hasCuts || (inheritedOnly&&!map.inherited))return null;
  const {w,h}=map,pitch=w+1;
  const values=new Float32Array(pitch*(h+1));
  const unit=Math.min(panel.width,panel.height);
  for(let y=0;y<=h;y++)for(let x=0;x<=w;x++) {
    const i=y*pitch+x;
    const own=inheritedOnly?1:(panel.depth+sampleHeight(x,y,map)-solidDepth)/unit;
    values[i]=Math.min(own,map.inherited?.[i]??1);
  }
  const path=new Path2D();
  const dx=width/w,dy=height/h;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*pitch+x, a=values[i],b=values[i+1],c=values[i+pitch+1],d=values[i+pitch];
    if(a>=0&&b>=0&&c>=0&&d>=0)continue;
    const A={x:x*dx,y:y*dy,value:a},B={x:(x+1)*dx,y:y*dy,value:b};
    const C={x:(x+1)*dx,y:(y+1)*dy,value:c},D={x:x*dx,y:(y+1)*dy,value:d};
    addCutTriangle(path,[A,B,C]);addCutTriangle(path,[A,C,D]);
  }
  return path;
}

function punchImage(face,map,panel) {
  const raster=cutPath(map,panel,face.width,face.height);
  const saw=sawCanvasPath(panel,map?.saw,face.width,face.height);
  if(!raster&&!saw)return face;
  const ctx=face.getContext('2d');
  ctx.globalCompositeOperation='destination-out';
  if(raster)ctx.fill(raster);
  if(saw)ctx.fill(saw,'nonzero');
  ctx.globalCompositeOperation='source-over';
  return face;
}

export async function exportFlat(project,woodImage,referenceImages) {
  const bounds=boundsFor(project.panels);
  const border=project.frame.profile==='none' ? 0 : project.frame.width+(project.frame.profile==='float'?1.3:0);
  const density=4096/Math.max(bounds.width+border*2,bounds.height+border*2);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round((bounds.width+border*2)*density));
  canvas.height=Math.max(1,Math.round((bounds.height+border*2)*density));
  const ctx=canvas.getContext('2d');
  if(border) {
    ctx.fillStyle=project.frame.tint || WOODS[project.frame.wood].color;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.clearRect(border*density,border*density,bounds.width*density,bounds.height*density);
  }
  const layout=panelLayout(project.panels);
  const inherited=planInheritedCuts(layout);
  for(const {panel} of layout.sort((a,b)=>a.end-b.end)) {
    if(!panel.visible)continue;
    const w=panel.width*density,h=panel.height*density;
    const x=(panel.x-panel.width/2-bounds.minX+border)*density;
    const y=(bounds.maxY-panel.y-panel.height/2+border)*density;
    ctx.save();ctx.translate(x,y);
    trace(ctx,outlineFor(panel),w,h);ctx.clip();
    ctx.drawImage(punchImage(renderPanel(panel,woodImage,Math.min(4096,Math.ceil(Math.max(w,h))),referenceImages[panel.reference]),reliefMap(panel,inherited.get(panel.id)),panel),0,0,w,h);
    ctx.restore();
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error('Impossibile creare il PNG.')),'image/png'));
}
