import * as T from 'three';
import { outlineFor } from './model';
import { sampleHeight,solidDepth } from './relief';

function outlineDistance(u,v,points) {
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

export function sculptedGeometry(panel,map) {
  const {w,h}=map;
  const nodes=[],vertices=[];
  const outline=outlineFor(panel);
  const reliefUnit=Math.min(panel.width,panel.height);
  const pitch=w+1;
  for(let y=0;y<=h;y++)for(let x=0;x<=w;x++) {
    const u=x/w,v=y/h;
    const z=panel.depth+sampleHeight(x,y,map);
    const distance=panel.shape==='rectangle' ? 1 : outlineDistance(u,v,outline);
    const value=Math.min(distance,(z-solidDepth)/reliefUnit);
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
    let index=slots.get(node.id);
    if(index===undefined) {
      index=vertices.length;
      vertices.push(node);
      slots.set(node.id,index);
    }
    return index;
  }
  function clipTriangle(a,b,c) {
    if(a.value<0 && b.value<0 && c.value<0)return;
    const nodes=[a,b,c];
    const polygon=[];
    for(let i=0;i<3;i++){
      const before=nodes[(i+2)%3],point=nodes[i];
      if((point.value>=0)!==(before.value>=0))polygon.push(crossing(before,point));
      if(point.value>=0)polygon.push(point);
    }
    const ids=[...new Set(polygon.map(vertex))];
    if(ids.length<3)return;
    for(let i=1;i<ids.length-1;i++)faces.push(ids[0],ids[i],ids[i+1]);
    for(let i=0;i<ids.length;i++){
      const first=ids[i],last=ids[(i+1)%ids.length];
      const key=Math.min(first,last)*(nodesPerSurface)+Math.max(first,last);
      if(!outlineEdges.delete(key))outlineEdges.set(key,[first,last]);
    }
  }
  // Enough room for every lattice point plus every possible edge intersection.
  const nodesPerSurface=nodes.length*5;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*pitch+x;
    const a=nodes[i],b=nodes[i+1],c=nodes[i+pitch+1],d=nodes[i+pitch];
    clipTriangle(a,c,b);
    clipTriangle(a,d,c);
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
