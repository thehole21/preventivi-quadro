import { useLayoutEffect, useRef } from 'react';
import { applyStroke,drawPreview,panelPixels,smoothOutline } from './paint';

export default function DrawPanel({panel,woodImage,tool,brush,onStroke,onOutline,onNotice}) {
  const canvas=useRef(null), marks=useRef(null), active=useRef(null);
  const [width,height]=panelPixels(panel,1250);
  const editing=tool==='outline';
  function repaint() {
    if(canvas.current && marks.current) drawPreview(canvas.current.getContext('2d'),panel,woodImage,marks.current,
      editing ? active.current?.points : null,editing);
  }
  useLayoutEffect(()=>{
    active.current=null;
    const surface=document.createElement('canvas');
    surface.width=width;surface.height=height;
    const ctx=surface.getContext('2d');
    for(const stroke of panel.strokes) applyStroke(ctx,stroke);
    marks.current=surface;
    repaint();
  },[panel,woodImage,tool,width,height]);
  function coords(event,box) {
    return [Math.min(1,Math.max(0,(event.clientX-box.left)/box.width)),
      Math.min(1,Math.max(0,(event.clientY-box.top)/box.height)),
      event.pointerType==='pen' ? Math.max(.05,event.pressure || .45) : .65];
  }
  function down(event) {
    if(active.current || event.button!==0) return;
    const box=event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current={...brush,erase:tool==='erase',points:[coords(event,box)],pointerId:event.pointerId};
    if(!editing) applyStroke(marks.current.getContext('2d'),active.current);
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
    if(!editing) applyStroke(marks.current.getContext('2d'),stroke,from);
    repaint();
  }
  function finish(event,discard=false) {
    const stroke=active.current;
    if(!stroke || stroke.pointerId!==event.pointerId) return;
    active.current=null;
    if(discard) {
      const ctx=marks.current.getContext('2d');
      ctx.clearRect(0,0,width,height);
      for(const saved of panel.strokes) applyStroke(ctx,saved);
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
