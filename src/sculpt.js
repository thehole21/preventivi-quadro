import * as T from 'three';
import { outlineFor } from './model';
import { outlineDistance,sampleHeight,solidDepth } from './relief';
import { sawTriangleClipper,toPanel,toWorld } from './saw';

export function sculptedGeometry(panel,map) {
  const {w,h}=map;
  const nodes=[],vertices=[];
  const outline=outlineFor(panel);
  const reliefUnit=Math.min(panel.width,panel.height);
  const pitch=w+1;
  const saw=map.saw?.length?sawTriangleClipper(panel,map.saw,w,h):null;
  for(let y=0;y<=h;y++)for(let x=0;x<=w;x++) {
    const u=x/w,v=y/h;
    const z=panel.depth+sampleHeight(x,y,map);
    const distance=panel.shape==='rectangle' ? 1 : outlineDistance(u,v,outline);
    const value=Math.min(distance,(z-solidDepth)/reliefUnit,map.inherited?.[y*pitch+x]??1);
    nodes.push({u,v,z,value,id:nodes.length});
  }
  const crossings=new Map();
  function crossing(a,b) {
    if(Math.abs(a.value)<1e-10)return a;
    if(Math.abs(b.value)<1e-10)return b;
    const key=Math.min(a.id,b.id)*nodes.length+Math.max(a.id,b.id);
    let point=crossings.get(key);
    if(!point) {
      const t=a.value/(a.value-b.value);
      point={u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t,z:a.z+(b.z-a.z)*t,id:nodes.length+crossings.size};
      crossings.set(key,point);
    }
    return point;
  }

  const faces=[], outlineEdges=new Map();
  const slots=new Map();
  function vertex(node) {
    const point=saw?toWorld(panel,node.u,node.v):null;
    const slot=point?point.X+','+point.Y:node.id;
    let index=slots.get(slot);
    if(index===undefined) {
      index=vertices.length;
      vertices.push(node);
      slots.set(slot,index);
    }
    return index;
  }
  const nodesPerSurface=nodes.length*8+(map.saw?.length??0)*1000;
  function face(a,b,c) {
    if(a===b||b===c||a===c)return;
    const p=vertices[a],q=vertices[b],r=vertices[c];
    const area=(q.v-p.v)*(r.u-p.u)-(q.u-p.u)*(r.v-p.v);
    if(Math.abs(area)<1e-14)return;
    const ids=area>0?[a,b,c]:[a,c,b];
    faces.push(...ids);
    for(let i=0;i<3;i++){
      const first=ids[i],last=ids[(i+1)%3];
      const key=Math.min(first,last)*nodesPerSurface+Math.max(first,last);
      if(!outlineEdges.delete(key))outlineEdges.set(key,[first,last]);
    }
  }
  function clipTriangle(a,b,c,vectorEdge) {
    if(a.value<0 && b.value<0 && c.value<0)return;
    const corners=[a,b,c],polygon=[];
    for(let i=0;i<3;i++){
      const before=corners[(i+2)%3],point=corners[i];
      if((point.value>=0)!==(before.value>=0))polygon.push(crossing(before,point));
      if(point.value>=0)polygon.push(point);
    }
    if(!vectorEdge) {
      const ids=[...new Set(polygon.map(vertex))];
      for(let i=1;i<ids.length-1;i++)face(ids[0],ids[i],ids[i+1]);
      return;
    }
    const determinant=(b.u-a.u)*(c.v-a.v)-(c.u-a.u)*(b.v-a.v);
    function project(point) {
      const [u,v]=toPanel(panel,point);
      const beta=((u-a.u)*(c.v-a.v)-(c.u-a.u)*(v-a.v))/determinant;
      const gamma=((b.u-a.u)*(v-a.v)-(u-a.u)*(b.v-a.v))/determinant;
      return vertex({u,v,z:a.z+(b.z-a.z)*beta+(c.z-a.z)*gamma});
    }
    for(const shape of saw.trim(polygon)) {
      const contour=shape.outer.map(point=>new T.Vector2(point.X,point.Y));
      const holes=shape.holes.map(path=>path.map(point=>new T.Vector2(point.X,point.Y)));
      const cells=T.ShapeUtils.triangulateShape(contour,holes);
      const ids=[...contour,...holes.flat()].map(p=>project({X:p.x,Y:p.y}));
      for(const [a,b,c] of cells)face(ids[a],ids[b],ids[c]);
    }
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const edge=saw?.crossing(x,y);
    if(saw&&!edge&&saw.inside(x+.5,y+.5))continue;
    const i=y*pitch+x;
    const a=nodes[i],b=nodes[i+1],c=nodes[i+pitch+1],d=nodes[i+pitch];
    clipTriangle(a,c,b,edge);
    clipTriangle(a,d,c,edge);
  }

  const position=[],uv=[],materialIds=[], count=vertices.length;
  function push(node,z,texU=node.u,texV=1-node.v) {
    position.push((node.u-.5)*panel.width*.01,(.5-node.v)*panel.height*.01,z*.01);
    uv.push(texU,texV);
  }
  const top = node => Math.max(.002,node.z);
  for(const node of vertices) push(node,top(node));
  for(const node of vertices) push(node,0);
  for(let i=0;i<faces.length;i+=3)materialIds.push(faces[i]+count,faces[i+2]+count,faces[i+1]+count);
  for(const [a,b] of outlineEdges.values()){
    const first=vertices[a],last=vertices[b],i=position.length/3;
    const alongX=Math.abs(last.u-first.u)*panel.width>=Math.abs(last.v-first.v)*panel.height;
    const texA=alongX?first.u:first.v,texB=alongX?last.u:last.v;
    push(first,top(first),texA,top(first)/12);
    push(last,top(last),texB,top(last)/12);
    push(last,0,texB,0);
    push(first,0,texA,0);
    materialIds.push(i,i+2,i+1,i,i+3,i+2);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex([...faces,...materialIds]);
  geometry.addGroup(0,faces.length,0);
  geometry.addGroup(faces.length,materialIds.length,1);
  geometry.computeVertexNormals();
  return geometry;
}
