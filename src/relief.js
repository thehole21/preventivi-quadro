import { boundsFor,clamp,outlineFor,panelLayout,WOODS } from './model';
import { applyStroke,panelPixels,renderPanel,trace } from './paint';

export const solidDepth=.006;

export function sampleHeight(x,y,{w,h,heights}) {
  const u=Math.max(0,Math.min(w-1,x-.5)),v=Math.max(0,Math.min(h-1,y-.5));
  const i=Math.floor(u),j=Math.floor(v), a=u-i,b=v-j;
  const right=Math.min(i+1,w-1),below=Math.min(j+1,h-1);
  return (1-b)*((1-a)*heights[j*w+i]+a*heights[j*w+right])+
    b*((1-a)*heights[below*w+i]+a*heights[below*w+right]);
}

export function reliefMap(panel) {
  const working=panel.strokes.filter(stroke=>stroke.workDepth&&!stroke.erase);
  if(!working.length) return null;
  const [rw,rh]=panelPixels(panel,440);
  const w=Math.max(8,rw),h=Math.max(8,rh);
  const raster=document.createElement('canvas');
  raster.width=w;raster.height=h;
  const ctx=raster.getContext('2d',{willReadFrequently:true});
  const heights=new Float32Array(w*h);
  for(const stroke of working) {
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

function punchImage(face,map,panel) {
  if(!map?.hasCuts)return face;
  const {w,h}=map,pitch=w+1;
  const values=new Float32Array(pitch*(h+1));
  for(let y=0;y<=h;y++)for(let x=0;x<=w;x++) values[y*pitch+x]=panel.depth+sampleHeight(x,y,map)-solidDepth;
  const path=new Path2D();
  const dx=face.width/w,dy=face.height/h;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*pitch+x, a=values[i],b=values[i+1],c=values[i+pitch+1],d=values[i+pitch];
    if(a>=0&&b>=0&&c>=0&&d>=0)continue;
    const A={x:x*dx,y:y*dy,value:a},B={x:(x+1)*dx,y:y*dy,value:b};
    const C={x:(x+1)*dx,y:(y+1)*dy,value:c},D={x:x*dx,y:(y+1)*dy,value:d};
    addCutTriangle(path,[A,B,C]);addCutTriangle(path,[A,C,D]);
  }
  const ctx=face.getContext('2d');
  ctx.globalCompositeOperation='destination-out';
  ctx.fill(path);
  ctx.globalCompositeOperation='source-over';
  return face;
}

export async function exportFlat(project,woodImage) {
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
  for(const {panel} of panelLayout(project.panels).sort((a,b)=>a.end-b.end)) {
    if(!panel.visible)continue;
    const w=panel.width*density,h=panel.height*density;
    const x=(panel.x-panel.width/2-bounds.minX+border)*density;
    const y=(bounds.maxY-panel.y-panel.height/2+border)*density;
    ctx.save();ctx.translate(x,y);
    trace(ctx,outlineFor(panel),w,h);ctx.clip();
    ctx.drawImage(punchImage(renderPanel(panel,woodImage,Math.min(4096,Math.ceil(Math.max(w,h)))),reliefMap(panel),panel),0,0,w,h);
    ctx.restore();
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error('Impossibile creare il PNG.')),'image/png'));
}
