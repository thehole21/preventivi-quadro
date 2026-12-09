import { useLayoutEffect, useMemo, useRef } from 'react';
import { applyStroke,drawPreview,panelPixels,smoothOutline,trace } from './paint';
import { cutPath } from './relief';
import { outlineFor } from './model';
import { sawCanvasPath,sawGuide } from './saw';

export default function DrawPanel({panel,cuts,woodImage,referenceImage,tool,brush,draftSaw,saw,onSawPoint,onStroke,onOutline,onNotice}) {
  const canvas=useRef(null), marks=useRef(null), active=useRef(null);
  const [width,height]=panelPixels(panel,1250);
  const editing=tool==='outline';
  const sawPath=useMemo(()=>sawCanvasPath(panel,cuts?.saw,width,height),[cuts,panel,width,height]);
  const lockedPath=useMemo(()=>cutPath(cuts,panel,width,height,{inheritedOnly:true}),[cuts,panel,width,height]);
  function repaint() {
    if(!canvas.current || !marks.current)return;
    const ctx=canvas.current.getContext('2d');
    drawPreview(ctx,panel,woodImage,marks.current,editing?active.current?.points:null,editing,referenceImage);
    if(lockedPath||sawPath) {
      ctx.save();
      trace(ctx,outlineFor(panel),width,height);
      ctx.clip();
      ctx.globalCompositeOperation='destination-out';
      if(lockedPath)ctx.fill(lockedPath);
      if(sawPath)ctx.fill(sawPath);
      ctx.restore();
    }
    if(tool==='saw'&&draftSaw.length) {
      const guide=sawGuide(draftSaw,saw);
      ctx.save();
      ctx.beginPath();
      guide.forEach(([u,v],i)=>i?ctx.lineTo(u*width,v*height):ctx.moveTo(u*width,v*height));
      if(saw.closed&&guide.length>=3)ctx.closePath();
      ctx.strokeStyle='#191b14';
      ctx.lineWidth=5;
      ctx.stroke();
      ctx.strokeStyle='#f9d589';
      ctx.lineWidth=2.2;
      ctx.stroke();
      ctx.fillStyle='#ffe2a1';
      ctx.strokeStyle='#211c13';
      for(const [u,v] of draftSaw) {
        ctx.beginPath();ctx.arc(u*width,v*height,6,0,Math.PI*2);ctx.fill();ctx.stroke();
      }
      ctx.restore();
    }
  }
  function mark(ctx,stroke,from=0) {
    if(!stroke.profile)applyStroke(ctx,stroke,from);
    else {
      const size=stroke.diameter*.049/Math.min(panel.width,panel.height)*1000;
      applyStroke(ctx,{...stroke,color:'#312b20',opacity:.58,size,softness:stroke.profile==='flat'?.12:.66},from);
    }
  }
  useLayoutEffect(()=>{
    active.current=null;
    const surface=document.createElement('canvas');
    surface.width=width;surface.height=height;
    const ctx=surface.getContext('2d');
    for(const stroke of panel.strokes) mark(ctx,stroke);
    marks.current=surface;
    repaint();
  },[panel,woodImage,referenceImage,tool,width,height,lockedPath,sawPath,draftSaw,saw]);
  function coords(event,box) {
    return [Math.min(1,Math.max(0,(event.clientX-box.left)/box.width)),
      Math.min(1,Math.max(0,(event.clientY-box.top)/box.height)),
      event.pointerType==='pen' ? Math.max(.05,event.pressure || .45) : .65];
  }
  function down(event) {
    if(active.current || event.button!==0) return;
    const box=event.currentTarget.getBoundingClientRect();
    const point=coords(event,box);
    if(tool==='saw') {
      onSawPoint(point);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current={...brush,erase:tool==='erase',points:[point],pointerId:event.pointerId};
    if(!editing) mark(marks.current.getContext('2d'),active.current);
    repaint();
  }
  function move(event) {
    const stroke=active.current;
    if(!stroke || stroke.pointerId!==event.pointerId) return;
    const box=event.currentTarget.getBoundingClientRect();
    const events=event.nativeEvent.getCoalescedEvents?.();
    const points=(events?.length ? events : [event]).map(item=>coords(item,box));
    const from=stroke.points.length;
    stroke.points.push(...points);
    if(!editing) mark(marks.current.getContext('2d'),stroke,from);
    repaint();
  }
  function finish(event,discard=false) {
    const stroke=active.current;
    if(!stroke || stroke.pointerId!==event.pointerId) return;
    active.current=null;
    if(discard) {
      const ctx=marks.current.getContext('2d');
      ctx.clearRect(0,0,width,height);
      for(const saved of panel.strokes) mark(ctx,saved);
      repaint();
      return;
    }
    const {pointerId,...saved}=stroke;
    if(!editing) onStroke(saved);
    else {
      const xx=saved.points.map(p=>p[0]), yy=saved.points.map(p=>p[1]);
      if(saved.points.length>4 && Math.max(...xx)-Math.min(...xx)>.025 && Math.max(...yy)-Math.min(...yy)>.025) onOutline(smoothOutline(saved.points));
      else onNotice('Traccia una sagoma più ampia. Il contorno si chiude quando sollevi la penna.');
      repaint();
    }
  }
  return <div className="drawing-stage">
    <div className="drawing-surface" style={{'--ratio':panel.width/panel.height}}>
      <canvas ref={canvas} width={width} height={height} aria-label="Superficie di disegno del pannello"
        onPointerDown={down} onPointerMove={move} onPointerUp={finishOnRelease} onPointerCancel={e=>finish(e,true)}
        onLostPointerCapture={e=>finish(e,true)} />
    </div>
  </div>;
  function finishOnRelease(e){finish(e);}
}
