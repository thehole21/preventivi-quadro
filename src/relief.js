import { boundsFor,clamp,outlineFor,panelLayout,WOODS } from './model';
import { applyStroke,panelPixels,renderPanel,trace } from './paint';

function isInside(x,y,points) {
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++) {
    const [a,b]=points[i], [c,d]=points[j];
    if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}

export function reliefMap(panel) {
  const working=panel.strokes.filter(stroke=>stroke.workDepth&&!stroke.erase);
  if(!working.length) return null;
  const [rw,rh]=panelPixels(panel,320);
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
  const points=outlineFor(panel);
  const solid=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;
    solid[i]=heights[i]>-panel.depth+.0001 && isInside((x+.5)/w,(y+.5)/h,points) ? 1 : 0;
  }
  return {w,h,heights,solid};
}

export function topOfPanel(panel,map,x,y) {
  const {w,h,heights,solid}=map;
  let sum=0,count=0;
  for(let j=y-1;j<=y;j++)for(let i=x-1;i<=x;i++) {
    if(i<0||j<0||i>=w||j>=h||!solid[j*w+i])continue;
    sum+=heights[j*w+i];count++;
  }
  return Math.max(.005,panel.depth+(count?sum/count:0));
}

export function punchImage(face,map,panel) {
  if(!map)return face;
  const {w,h,heights}=map;
  const ctx=face.getContext('2d');
  const dx=face.width/w,dy=face.height/h;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    if(heights[y*w+x]<=-panel.depth+.0001) {
      ctx.clearRect(Math.floor(x*dx),Math.floor(y*dy),Math.ceil((x+1)*dx)-Math.floor(x*dx),Math.ceil((y+1)*dy)-Math.floor(y*dy));
    }
  }
  return face;
}

export async function exportFlat(project,woodImage) {
  const bounds=boundsFor(project.panels);
  const border=project.frame.profile==='none' ? 0 : project.frame.width+(project.frame.profile==='float'?1.3:0);
  const density=2400/Math.max(bounds.width+border*2,bounds.height+border*2);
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
    ctx.drawImage(punchImage(renderPanel(panel,woodImage),reliefMap(panel),panel),0,0,w,h);
    ctx.restore();
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error('Impossibile creare il PNG.')),'image/png'));
}
