export const MILL_PROFILES={
  flat:{name:'Fresa piatta',hint:'Fondo piano e pareti nette'},
  round:{name:'Fresa tonda',hint:'Solco arrotondato, bordi morbidi'},
  vee:{name:'Fresa a V',hint:'Incisione con fianchi inclinati'},
  soft:{name:'Scavo sfumato',hint:'Transizione graduale fino alla superficie'},
};

function profileAt(kind,r) {
  if(r>=1)return 0;
  if(kind==='flat')return r<.9 ? 1 : (1-r)*10;
  if(kind==='round')return Math.sqrt(1-r*r);
  if(kind==='vee')return 1-r;
  return (1-r*r)**2;
}

export function millStroke(panel,stroke,w,h,result) {
  const weights=new Float32Array(w*h);
  const points=stroke.points;
  const dx=panel.width/w,dy=panel.height/h;
  const radius=stroke.diameter/20;
  for(let i=0;i<points.length;i++){
    const [u,v]=points[Math.max(0,i-1)], [x,y]=points[i];
    const ax=u*panel.width,ay=v*panel.height;
    const bx=x*panel.width,by=y*panel.height;
    const vx=bx-ax,vy=by-ay,d=vx*vx+vy*vy;
    const minX=Math.max(0,Math.floor((Math.min(ax,bx)-radius)/dx));
    const maxX=Math.min(w-1,Math.ceil((Math.max(ax,bx)+radius)/dx));
    const minY=Math.max(0,Math.floor((Math.min(ay,by)-radius)/dy));
    const maxY=Math.min(h-1,Math.ceil((Math.max(ay,by)+radius)/dy));
    for(let row=minY;row<=maxY;row++)for(let col=minX;col<=maxX;col++){
      const px=(col+.5)*dx-ax,py=(row+.5)*dy-ay;
      const t=d?Math.max(0,Math.min(1,(px*vx+py*vy)/d)):0;
      const shape=profileAt(stroke.profile,Math.hypot(px-vx*t,py-vy*t)/radius);
      const n=row*w+col;
      weights[n]=Math.max(weights[n],shape);
    }
  }
  for(let i=0;i<result.length;i++)result[i]+=weights[i]*stroke.workDepth;
}
