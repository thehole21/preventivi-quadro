import { boundsFor, clamp, outlineFor, panelLayout, WOODS } from './model';

export function panelPixels(panel, limit=1024) {
  const scale = limit / Math.max(panel.width,panel.height);
  return [Math.max(1,Math.round(panel.width*scale)),Math.max(1,Math.round(panel.height*scale))];
}

export function trace(ctx, points, w, h) {
  ctx.beginPath();
  points.forEach(([x,y],i) => i ? ctx.lineTo(x*w,y*h) : ctx.moveTo(x*w,y*h));
  ctx.closePath();
}

function stamp(ctx, stroke, x, y, pressure) {
  const radius = Math.max(.45, stroke.size * Math.min(ctx.canvas.width,ctx.canvas.height) / 490 * (.42+.8*pressure));
  ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
  const base = stroke.erase ? '#000000' : stroke.color;
  if (stroke.softness > .03) {
    const gradient = ctx.createRadialGradient(x,y,radius*(1-stroke.softness)*.85,x,y,radius);
    gradient.addColorStop(0,base);
    gradient.addColorStop(1,base+'00');
    ctx.fillStyle = gradient;
  } else ctx.fillStyle = base;
  ctx.globalAlpha = stroke.opacity * (stroke.erase ? .76 : .32) * (.5+.5*pressure);
  ctx.beginPath();
  ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.fill();
}

export function applyStroke(ctx, stroke, from=0) {
  const {width:w,height:h}=ctx.canvas;
  const points=stroke.points;
  if (!points.length) return;
  ctx.save();
  if (from===0) stamp(ctx,stroke,points[0][0]*w,points[0][1]*h,points[0][2]);
  const step = Math.max(1,stroke.size*Math.min(w,h)/1400);
  for (let i=Math.max(1,from);i<points.length;i++) {
    const [u,v,p]=points[i-1], [x,y,q]=points[i];
    const count=Math.max(1,Math.ceil(Math.hypot((x-u)*w,(y-v)*h)/step));
    for (let j=1;j<=count;j++) {
      const t=j/count;
      stamp(ctx,stroke,(u+(x-u)*t)*w,(v+(y-v)*t)*h,p+(q-p)*t);
    }
  }
  ctx.restore();
}

export function paintBase(ctx,panel,woodImage) {
  const {width:w,height:h}=ctx.canvas;
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle=panel.color;
  if (panel.gradient) {
    const a=panel.angle*Math.PI/180;
    const dx=Math.cos(a),dy=Math.sin(a), reach=(Math.abs(dx*w)+Math.abs(dy*h))/2;
    const gradient=ctx.createLinearGradient(w/2-dx*reach,h/2-dy*reach,w/2+dx*reach,h/2+dy*reach);
    gradient.addColorStop(0,panel.color);
    gradient.addColorStop(1,panel.colorTo);
    ctx.fillStyle=gradient;
  }
  ctx.fillRect(0,0,w,h);
  if (woodImage?.complete && woodImage.naturalWidth && panel.grain) {
    ctx.save();
    ctx.globalCompositeOperation='soft-light';
    ctx.globalAlpha=panel.grain;
    ctx.drawImage(woodImage,0,0,w,h);
    ctx.restore();
  }
}

export function renderPanel(panel,woodImage) {
  const face=document.createElement('canvas'), marks=document.createElement('canvas');
  [face.width,face.height]=panelPixels(panel);
  marks.width=face.width; marks.height=face.height;
  paintBase(face.getContext('2d'),panel,woodImage);
  const markCtx=marks.getContext('2d');
  for(const stroke of panel.strokes) applyStroke(markCtx,stroke);
  face.getContext('2d').drawImage(marks,0,0);
  return face;
}

export function drawPreview(ctx,panel,woodImage,marks,outline,editing) {
  const {width:w,height:h}=ctx.canvas;
  ctx.clearRect(0,0,w,h);
  ctx.save();
  if (!editing) {
    trace(ctx,outlineFor(panel),w,h);
    ctx.clip();
  }
  paintBase(ctx,panel,woodImage);
  ctx.drawImage(marks,0,0);
  ctx.restore();
  if (!editing) return;
  ctx.save();
  trace(ctx,outlineFor(panel),w,h);
  ctx.fillStyle='#10130f6c';
  ctx.fill('evenodd');
  ctx.strokeStyle='#fbf1d7b0';
  ctx.lineWidth=Math.max(2,Math.min(w,h)*.006);
  ctx.setLineDash([12,10]);
  ctx.stroke();
  if (outline?.length) {
    ctx.beginPath();
    outline.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));
    ctx.strokeStyle='#fff7da';
    ctx.setLineDash([]);
    ctx.stroke();
  }
  ctx.restore();
}

export function smoothOutline(points) {
  if(points.length<4) return points.map(([x,y])=>[x,y]);
  const step=Math.max(1,Math.floor(points.length/220));
  const filtered=points.filter((_,i)=>i%step===0).map(([x,y],i,a) => {
    const before=a[(i+a.length-1)%a.length], after=a[(i+1)%a.length];
    return [clamp((before[0]+x*4+after[0])/6,0,1),clamp((before[1]+y*4+after[1])/6,0,1)];
  });
  return filtered;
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
    ctx.drawImage(renderPanel(panel,woodImage),0,0,w,h);
    ctx.restore();
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error('Impossibile creare il PNG.')),'image/png'));
}
