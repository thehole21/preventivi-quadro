import Clipper from 'clipper-lib';
import { outlineFor } from './model';

const units=10000;
const rawCache=new WeakMap();
const fillRule=Clipper.PolyFillType.pftNonZero;

export function toWorld(panel,u,v) {
  return {X:Math.round((panel.x+(u-.5)*panel.width)*units),Y:Math.round((-panel.y+(v-.5)*panel.height)*units)};
}

export function toPanel(panel,{X,Y}) {
  return [(X/units-panel.x)/panel.width+.5,(Y/units+panel.y)/panel.height+.5];
}

function run(subject,cut,operation,groups=false) {
  if(!subject.length)return [];
  const clipper=new Clipper.Clipper();
  clipper.AddPaths(subject,Clipper.PolyType.ptSubject,true);
  clipper.AddPaths(cut,Clipper.PolyType.ptClip,true);
  if(groups) {
    const tree=new Clipper.PolyTree();
    clipper.Execute(operation,tree,fillRule,fillRule);
    return Clipper.JS.PolyTreeToExPolygons(tree);
  }
  const paths=new Clipper.Paths();
  clipper.Execute(operation,paths,fillRule,fillRule);
  return paths;
}

function silhouette(panel) {
  return outlineFor(panel).map(([u,v])=>toWorld(panel,u,v));
}

export function localSawPaths(panel) {
  if(rawCache.has(panel))return rawCache.get(panel);
  const cuts=[];
  for(const saw of panel.saws??[]) {
    const line=sawGuide(saw.points,saw).map(([u,v])=>toWorld(panel,u,v));
    if(line.length<2)continue;
    const offset=new Clipper.ClipperOffset(2,2);
    const end=saw.closed
      ? saw.emptyInside?Clipper.EndType.etClosedPolygon:Clipper.EndType.etClosedLine
      : Clipper.EndType.etOpenButt;
    offset.AddPath(line,Clipper.JoinType.jtRound,end);
    const paths=new Clipper.Paths();
    offset.Execute(paths,saw.kerf*units/20);
    cuts.push(...paths);
  }
  const result=cuts.length ? run(cuts,[silhouette(panel)],Clipper.ClipType.ctIntersection) : [];
  rawCache.set(panel,result);
  return result;
}

export function projectedSawPaths(panel,source) {
  return run(localSawPaths(source),[silhouette(panel)],Clipper.ClipType.ctIntersection);
}

export function unionSawPaths(paths) {
  return paths.length?run(paths,[],Clipper.ClipType.ctUnion):[];
}

export function solidAfterSaw(panel,paths) {
  return run([silhouette(panel)],paths,Clipper.ClipType.ctDifference,true);
}

export function sawCanvasPath(panel,paths,width,height) {
  if(!paths?.length)return null;
  const result=new Path2D();
  for(const polygon of paths){
    for(const [i,p] of polygon.entries()) {
      const [x,y]=toPanel(panel,p);
      if(i)result.lineTo(x*width,y*height);else result.moveTo(x*width,y*height);
    }
    result.closePath();
  }
  return result;
}

export function sawTriangleClipper(panel,paths,w,h) {
  const edges=new Uint8Array(w*h);
  const coordinates=paths.map(path=>path.map(p=>{
    const [u,v]=toPanel(panel,p);
    return [u*w,v*h];
  }));
  let xMin=w, xMax=0, yMin=h, yMax=0;
  for(const line of coordinates)for(let i=0;i<line.length;i++) {
    const [x,y]=line[i], [u,v]=line[(i+1)%line.length];
    xMin=Math.min(xMin,x);xMax=Math.max(xMax,x);
    yMin=Math.min(yMin,y);yMax=Math.max(yMax,y);
    const steps=Math.max(1,Math.ceil(2*Math.max(Math.abs(x-u),Math.abs(y-v))));
    for(let j=0;j<=steps;j++) {
      const t=j/steps,a=Math.floor(x+(u-x)*t),b=Math.floor(y+(v-y)*t);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const px=a+dx,py=b+dy;
        if(px>=0&&px<w&&py>=0&&py<h)edges[py*w+px]=1;
      }
    }
  }
  return {
    crossing:(x,y)=>Boolean(edges[y*w+x]),
    inside(x,y) {
      if(x<xMin||x>xMax||y<yMin||y>yMax)return false;
      const p=toWorld(panel,x/w,y/h);
      return paths.reduce((inside,path)=>inside!==(Clipper.Clipper.PointInPolygon(p,path)!==0),false);
    },
    trim(polygon) {
      return run([polygon.map(point=>toWorld(panel,point.u,point.v))],paths,Clipper.ClipType.ctDifference,true);
    },
  };
}

export function sawGuide(points,{closed=false,smooth=false}={}) {
  if(!smooth||points.length<3)return points;
  const guide=[];
  const loop=closed&&points.length>=3;
  const at=i=>points[loop?(i+points.length)%points.length:Math.max(0,Math.min(points.length-1,i))];
  for(let i=0;i<points.length-(loop?0:1);i++){
    const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2);
    const count=Math.max(8,Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])*150));
    for(let n=0;n<count;n++){
      const t=n/count,t2=t*t,t3=t2*t;
      guide.push([0,1].map(k=>Math.max(0,Math.min(1,.5*((2*b[k])+(-a[k]+c[k])*t+
        (2*a[k]-5*b[k]+4*c[k]-d[k])*t2+(-a[k]+3*b[k]-3*c[k]+d[k])*t3)))));
    }
  }
  if(!loop)guide.push(points.at(-1));
  return guide;
}
