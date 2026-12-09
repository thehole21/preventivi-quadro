import { MILL_PROFILES } from './mill';
import estuarioContours from './estuario-contorni.json';
import dunaContours from './duna-contorni.json';

export const WOODS = {
  pino: { label: 'Pino', color: '#cda975', roughness: .69 },
  betulla: { label: 'Betulla', color: '#dec49f', roughness: .63 },
  rovere: { label: 'Rovere', color: '#b2895a', roughness: .71 },
  noce: { label: 'Noce', color: '#78533d', roughness: .62 },
  frassino: { label: 'Frassino', color: '#c9b196', roughness: .74 },
};
export const PROFILES = { none: 'Senza cornice', flat: 'Dritta', bevel: 'Smussata', round: 'Arrotondata', float: 'A cassetta' };
export const SHAPES = { rectangle: 'Rettangolo', ellipse: 'Ellisse', upper: 'Sponda superiore', lower: 'Sponda inferiore', custom: 'Personalizzato' };
export const STORAGE_KEY = 'jofa-lab-project-v1';
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const makeId = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
export const palette = ['#d7c3a6','#a5bba8','#6b9587','#42685e','#243830','#c78e68','#e8e1d0','#292a26'];
export const defaultFrame = { profile:'bevel', wood:'rovere', tint:'#79654a', width:2.6, depth:4 };

export function makePanel(overrides = {}) {
  return { id:makeId(), name:'Pannello', width:200, height:100, depth:1.6, x:0, y:0, wood:'pino',
    color:'#a5bba8', gradient:false, colorTo:'#42685e', angle:28, grain:.20, visible:true,
    shape:'rectangle', outline:[], bias:0, support:null, reference:null, strokes:[], saws:[], ...overrides };
}

const themes = {
  estuario: ['Estuario', '#263a33', '#60897b', '#a8c0ab', '#839d91', '#d2d7bc'],
  duna: ['Duna', '#72513c', '#9c6a48', '#c48e59', '#bb8769', '#dfb890'],
  basalto: ['Basalto', '#141b1a', '#363c37', '#777965', '#54584e', '#aba796'],
  vuoto: ['Nuovo quadro', '#cda975'],
};

function basePreset(key = 'estuario') {
  const [name, base, north, top, south, bottom] = themes[key] ?? themes.estuario;
  const root = makePanel({ name:'Fondale', color:base, depth:1.8, grain:.18 });
  if (key === 'vuoto') return { version:1, name, panels:[root], frame:{...defaultFrame, profile:'none'} };
  const n = makePanel({ name:'Sponda superiore', shape:'upper', color:north, colorTo:base, gradient:true, depth:1.4, support:root.id });
  const s = makePanel({ name:'Sponda inferiore', shape:'lower', color:south, colorTo:north, gradient:true, depth:1.3, support:root.id });
  const nt = makePanel({ name:'Rilievo superiore', shape:'upper', bias:-.18, color:top, colorTo:north, gradient:true, depth:1.5, support:n.id });
  const st = makePanel({ name:'Rilievo inferiore', shape:'lower', bias:.17, color:bottom, colorTo:south, gradient:true, depth:1.45, support:s.id });
  return { version:1, name, panels:[root,n,s,nt,st], frame:{...defaultFrame} };
}

const photographed={
  estuario:{contours:estuarioContours, tones:['#313335','#575956','#758c85','#94aca2','#a5bdb1','#b9cac2','#d5c9b8']},
  duna:{contours:dunaContours, tones:['#67452e','#b4744d','#c98e69','#d2a17b','#dec1a1','#e6ceac']},
};

export function preset(key='estuario') {
  if(!Object.hasOwn(photographed,key))return basePreset(key);
  const {contours,tones}=photographed[key];
  const base=makePanel({name:'Fondale',color:tones[0],reference:key,depth:1.15,grain:.25});
  const panels=[base];
  let support=base.id;
  for(const [index,shapes] of contours.entries()) {
    const group=shapes.map((outline,i)=>makePanel({
      name:'Rilievo '+(index+1)+(shapes.length>1?' · '+(i+1):''),
      shape:'custom',outline,support,reference:key,color:tones[index+1],
      depth:.32,grain:.24,
    }));
    if(group.length) {
      panels.push(...group);
      support=group[0].id;
    }
  }
  return {version:1,name:themes[key][0],panels,frame:{...defaultFrame,width:1.8,depth:key==='estuario'?2.95:2.65}};
}

export function updateOriginalPreset(project) {
  const key=project.name.toLowerCase();
  if(!Object.hasOwn(photographed,key)||project.panels.length!==5)return project;
  const legacy=basePreset(key);
  const matches=(a,b)=>Object.keys(b).filter(key=>!['id','support'].includes(key))
    .every(key=>JSON.stringify(a[key])===JSON.stringify(b[key]));
  if(!matches(project.frame,legacy.frame))return project;
  const equivalent=project.panels.every((p,i)=>{
    const original=legacy.panels[i];
    return matches(p,original) &&
      project.panels.findIndex(layer=>layer.id===p.support)===legacy.panels.findIndex(layer=>layer.id===original.support);
  });
  return equivalent?preset(key):project;
}

export function outlineFor(panel) {
  if (panel.shape === 'custom' && panel.outline.length >= 3) return panel.outline;
  if (panel.shape === 'ellipse') {
    return Array.from({length:96}, (_,i) => {
      const t = i / 96 * Math.PI * 2;
      return [.5 + .499 * Math.cos(t), .5 + .499 * Math.sin(t)];
    });
  }
  const rectangle = [[0,0],[1,0],[1,1],[0,1]];
  if (!['upper','lower'].includes(panel.shape)) return rectangle;
  const curve = Array.from({length:97}, (_,i) => {
    const x = i / 96;
    const edge = .48 + .18*Math.sin(x*5.2+.22) - .07*Math.sin(x*13.4-.7) + .048*Math.sin(x*28.5+.7) + .014*Math.cos(x*52);
    return [x, clamp(edge + (panel.shape === 'upper' ? -.063 : .064) + panel.bias, .04, .96)];
  });
  return panel.shape === 'upper' ? [[0,0],[1,0],...curve.reverse()] : [...curve,[1,1],[0,1]];
}

export function panelLayout(panels) {
  const completed = new Map();
  return panels.map((panel, index) => {
    const previous = panels[index-1];
    const support = panel.support === '@prev' ? previous?.id : panel.support;
    const z = completed.get(support)?.end ?? 0;
    const entry = { panel, z, end:z+panel.depth };
    completed.set(panel.id, entry);
    return entry;
  });
}

export function boundsFor(panels) {
  const minX = Math.min(...panels.map(p => p.x-p.width/2));
  const maxX = Math.max(...panels.map(p => p.x+p.width/2));
  const minY = Math.min(...panels.map(p => p.y-p.height/2));
  const maxY = Math.max(...panels.map(p => p.y+p.height/2));
  return { minX,maxX,minY,maxY,width:maxX-minX,height:maxY-minY,x:(minX+maxX)/2,y:(minY+maxY)/2 };
}

export function normalizeProject(value) {
  if (value?.version !== 1 || !Array.isArray(value.panels) || !value.panels.length) throw Error('File progetto non valido');
  const seen = new Set();
  const number = (v, min, max, fallback) => typeof v === 'number' && Number.isFinite(v) ? clamp(v,min,max) : fallback;
  const color = (v, fallback) => /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  const position = p => [number(p?.[0],0,1,0), number(p?.[1],0,1,0)];
  const panels = value.panels.map(raw => {
    const defaults = makePanel();
    const id = typeof raw?.id === 'string' && !seen.has(raw.id) ? raw.id : defaults.id;
    const support = raw?.support === '@prev' || seen.has(raw?.support) ? raw.support : null;
    seen.add(id);
    return { ...defaults, id, support, name:String(raw?.name || 'Pannello').slice(0,70),
      width:number(raw?.width,1,1000,200), height:number(raw?.height,1,1000,100), depth:number(raw?.depth,.1,100,1.6),
      x:number(raw?.x,-1000,1000,0), y:number(raw?.y,-1000,1000,0), angle:number(raw?.angle,0,360,0), bias:number(raw?.bias,-.8,.8,0),
      color:color(raw?.color,defaults.color), colorTo:color(raw?.colorTo,defaults.colorTo), grain:number(raw?.grain,0,1,.20),
      gradient:raw?.gradient === true, visible:raw?.visible !== false,
      reference:Object.hasOwn(photographed,raw?.reference)?raw.reference:null,
      wood:Object.hasOwn(WOODS,raw?.wood) ? raw.wood : defaults.wood,
      shape:Object.hasOwn(SHAPES,raw?.shape) ? raw.shape : defaults.shape,
      outline:Array.isArray(raw?.outline) ? raw.outline.filter(Array.isArray).map(position) : [],
      strokes:Array.isArray(raw?.strokes) ? raw.strokes.filter(s => Array.isArray(s?.points) && s.points.length).map(s => ({
        points:s.points.map(p => [...position(p),number(p?.[2],.03,1,.5)]), size:number(s.size,1,180,28),
        opacity:number(s.opacity,.01,1,.7), softness:number(s.softness,0,1,.65), color:color(s.color,'#42685e'), erase:s.erase === true,
        workDepth:number(s.workDepth,-100,100,0),
        profile:Object.hasOwn(MILL_PROFILES,s.profile)?s.profile:null, diameter:number(s.diameter,5,500,35),
      })) : [],
      saws:Array.isArray(raw?.saws) ? raw.saws.filter(s=>Array.isArray(s?.points)&&s.points.length>=2).map(s=>({
        points:s.points.map(position),kerf:number(s.kerf,.5,20,2),closed:s.closed===true&&s.points.length>=3,smooth:s.smooth===true,emptyInside:s.emptyInside===true,
      })) : [],
    };
  });
  const f = value.frame ?? {};
  return { version:1, name:String(value.name || 'Nuovo quadro').slice(0,90), panels,
    frame:{ profile:Object.hasOwn(PROFILES,f.profile) ? f.profile : defaultFrame.profile,
      wood:Object.hasOwn(WOODS,f.wood) ? f.wood : defaultFrame.wood, tint:color(f.tint,defaultFrame.tint),
      width:number(f.width,.2,35,defaultFrame.width), depth:number(f.depth,.2,50,defaultFrame.depth) } };
}
