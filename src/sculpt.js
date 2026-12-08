import * as T from 'three';
import { topOfPanel } from './relief';

export function sculptedGeometry(panel,map) {
  const {w,h,solid}=map;
  const pos=[],uv=[],top=[],edges=[];
  const frontIds=new Map(),backIds=new Map();
  function add(x,y,z) {
    const index=pos.length/3, u=x/w,v=y/h;
    pos.push((u-.5)*panel.width*.01,(.5-v)*panel.height*.01,z*.01);
    uv.push(u,1-v);
    return index;
  }
  function vertex(x,y,front) {
    const table=front?frontIds:backIds;
    const key=y*(w+1)+x;
    if(!table.has(key))table.set(key,add(x,y,front?topOfPanel(panel,map,x,y):0));
    return table.get(key);
  }
  function wall(x1,y1,x2,y2) {
    const a=add(x1,y1,topOfPanel(panel,map,x1,y1)), b=add(x2,y2,topOfPanel(panel,map,x2,y2));
    const c=add(x2,y2,0),d=add(x1,y1,0);
    edges.push(a,b,c,a,c,d);
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const s=y*w+x;
    if(!solid[s])continue;
    const a=vertex(x,y,true),b=vertex(x+1,y,true),c=vertex(x+1,y+1,true),d=vertex(x,y+1,true);
    const e=vertex(x,y,false),f=vertex(x+1,y,false),g=vertex(x+1,y+1,false),i=vertex(x,y+1,false);
    top.push(a,c,b,a,d,c);edges.push(e,f,g,e,g,i);
    if(!y||!solid[s-w])wall(x,y,x+1,y);
    if(x===w-1||!solid[s+1])wall(x+1,y,x+1,y+1);
    if(y===h-1||!solid[s+w])wall(x+1,y+1,x,y+1);
    if(!x||!solid[s-1])wall(x,y+1,x,y);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex([...top,...edges]);
  geometry.addGroup(0,top.length,0);
  geometry.addGroup(top.length,edges.length,1);
  geometry.computeVertexNormals();
  return geometry;
}
