import { useEffect,useMemo,useRef,useState } from 'react';
import { createRoot } from 'react-dom/client';
import Icon from './Icon';
import Scene,{rooms} from './Scene';
import DrawPanel from './DrawPanel';
import { exportFlat,planInheritedCuts,reliefMap } from './relief';
import { MILL_PROFILES } from './mill';
import { boundsFor,panelLayout,preset,makePanel,makeId,normalizeProject,updateOriginalPreset,WOODS,PROFILES,SHAPES,palette,STORAGE_KEY,clamp } from './model';
import './style.css';

const views=[
  ['studio','Studio'],['front','Frontale'],['side','Tre quarti'],['exploded','Esploso'],
  ['gallery','Galleria'],['living','Soggiorno'],['evening','Luce serale'],
];
const references=[
  ['estuario','Estuario','Estuario.jpg'],['duna','Duna','Duna.jpg'],['basalto','Basalto','Basalto.webp'],
];

function load() {
  try {
    const raw=localStorage.getItem(STORAGE_KEY);
    if(raw)return updateOriginalPreset(normalizeProject(JSON.parse(raw)));
  } catch { /* Start with an editable example if storage is unavailable. */ }
  return preset();
}
function saveFile(blob,name) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function IconButton({icon,label,onClick,disabled=false}) {
  return <button type="button" className="icon-btn" title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon name={icon} size={16}/></button>;
}
function Num({label,value,onChange,min,max,step=.1,unit='cm'}) {
  const [field,setField]=useState(String(value));
  useEffect(()=>setField(String(value)),[value]);
  function commit() {
    const number=Number(field.replace(',','.'));
    if(field.trim() && Number.isFinite(number)) {
      const next=Math.round(clamp(number,min,max)*100)/100;
      setField(String(next));
      if(next!==value)onChange(next);
    }else setField(String(value));
  }
  return <label className="field">{label}<span className="measure">
    <input type="text" inputMode="decimal" value={field} onChange={e=>setField(e.target.value)}
      onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>
    <span>{unit}</span>
  </span></label>;
}
function Color({label,value,onChange}) {
  return <label className="field">{label}<span className="color-field"><input type="color" value={value}
    onChange={e=>onChange(e.target.value)}/><span>{value.toUpperCase()}</span></span></label>;
}
function Select({label,value,onChange,options}) {
  return <label className="field">{label}<select value={value} onChange={e=>onChange(e.target.value)}>
    {options.map(([id,text])=><option key={id} value={id}>{text}</option>)}
  </select></label>;
}
function Modal({title,onClose,children}) {
  const dialog=useRef(null);
  useEffect(()=>{dialog.current.showModal();},[]);
  return <dialog ref={dialog} onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div className="dialog-content"><div className="dialog-head"><h2>{title}</h2><IconButton icon="close" label="Chiudi" onClick={onClose}/></div>{children}</div>
  </dialog>;
}
function App() {
  const [history,setHistory]=useState(()=>({past:[],current:load(),future:[]}));
  const project=history.current;
  const [selected,setSelected]=useState(project.panels.at(-1).id);
  const [tab,setTab]=useState('panel');
  const [view,setView]=useState('studio');
  const [tool,setTool]=useState('brush');
  const [drawing,setDrawing]=useState(false);
  const [modal,setModal]=useState(null);
  const [notice,setNotice]=useState('');
  const [saved,setSaved]=useState(true);
  const [woodImage,setWoodImage]=useState(null);
  const [referenceImages,setReferenceImages]=useState({});
  const [busy,setBusy]=useState(false);
  const [brush,setBrush]=useState({color:'#e4bc83',size:32,opacity:.73,softness:.72,workDepth:0});
  const [pickedStroke,setPickedStroke]=useState('last');
  const [mill,setMill]=useState({profile:'round',diameter:45,depth:.5});
  const [draftSaw,setDraftSaw]=useState([]);
  const [saw,setSaw]=useState({kerf:2,closed:false,smooth:false,snap:false,emptyInside:false});
  const scene=useRef(null), fileInput=useRef(null);
  const panel=project.panels.find(p=>p.id===selected) ?? project.panels.at(-1);
  const at=project.panels.indexOf(panel);
  const sculptable=panel.strokes.map((stroke,index)=>({stroke,index})).filter(({stroke})=>!stroke.erase);
  const selectableStrokes=tool==='mill'?sculptable.filter(({stroke})=>stroke.profile):sculptable;
  const activeStroke=selectableStrokes.find(({index})=>String(index)===pickedStroke)??selectableStrokes.at(-1);
  const changeStroke=patch=>panelPatch({strokes:panel.strokes.map((stroke,i)=>i===activeStroke?.index?{...stroke,...patch}:stroke)});
  const updateDepth=workDepth=>changeStroke({workDepth});
  const bounds=boundsFor(project.panels);
  const layout=useMemo(()=>panelLayout(project.panels),[project.panels]);
  const inherited=useMemo(()=>planInheritedCuts(layout),[layout]);
  const cuts=useMemo(()=>reliefMap(panel,inherited.get(panel.id)),[panel,inherited]);
  const lockedSources=cuts?.inheritedFrom??[];
  const depth=Math.max(...layout.map(p=>p.end),project.frame.profile==='none'?0:project.frame.depth);
  const number=v=>v.toLocaleString('it-IT',{maximumFractionDigits:2});

  useEffect(()=>{
    const img=new Image();
    img.onload=()=>setWoodImage(img);
    img.src='/assets/wood.webp';
    const surfaces=['estuario','duna'].map(id=>{
      const reference=new Image();
      reference.onload=()=>setReferenceImages(previous=>({...previous,[id]:reference}));
      reference.src='/assets/'+id+'-superficie.webp';
      return reference;
    });
    return ()=>{img.onload=null; for(const reference of surfaces)reference.onload=null;};
  },[]);
  useEffect(()=>{
    try { localStorage.setItem(STORAGE_KEY,JSON.stringify(project));setSaved(true); }
    catch { setSaved(false); }
  },[project]);
  useEffect(()=>{
    if(!notice)return;
    const timeout=setTimeout(()=>setNotice(''),4200);
    return ()=>clearTimeout(timeout);
  },[notice]);

  function update(transform) {
    setHistory(h=>({past:[...h.past.slice(-49),h.current], current:transform(h.current),future:[]}));
  }
  function undo() {
    setHistory(h=>h.past.length ? {past:h.past.slice(0,-1),current:h.past.at(-1),future:[h.current,...h.future]} : h);
  }
  function redo() {
    setHistory(h=>h.future.length ? {past:[...h.past,h.current],current:h.future[0],future:h.future.slice(1)} : h);
  }
  useEffect(()=>{
    function key(e) {
      if(e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable=true]'))return;
      if(!(e.ctrlKey||e.metaKey)||!['z','y'].includes(e.key.toLowerCase()))return;
      e.preventDefault();
      if(e.key.toLowerCase()==='y'||e.shiftKey)redo();else undo();
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[]);
  function panelPatch(patch) {
    update(p=>({...p,panels:p.panels.map(item=>item.id===panel.id?{...item,...patch}:item)}));
  }
  const framePatch=patch=>update(p=>({...p,frame:{...p.frame,...patch}}));
  function choose(id) { setSelected(id);setTab('panel');setDraftSaw([]); }
  function add(duplicate=false) {
    const p=makePanel(duplicate ? {...panel,id:makeId(),name:panel.name+' · copia',support:panel.id} :
      {name:'Pannello '+(project.panels.length+1),width:panel.width,height:panel.height,support:panel.id,color:palette[project.panels.length%palette.length]});
    update(old=>({...old,panels:[...old.panels,p]}));choose(p.id);
  }
  function move(delta) {
    update(p=>{
      const panels=[...p.panels];
      if(at+delta<0||at+delta>=panels.length)return p;
      [panels[at],panels[at+delta]]=[panels[at+delta],panels[at]];
      return {...p,panels:panels.map((x,i)=>x.support && x.support!=='@prev' && !panels.slice(0,i).some(b=>b.id===x.support)
        ? {...x,support:i?'@prev':null} : x)};
    });
  }
  function remove() {
    if(project.panels.length<=1)return;
    update(p=>({...p,panels:p.panels.filter(x=>x.id!==panel.id).map(x=>x.support===panel.id?{...x,support:panel.support}:x)}));
    choose(project.panels[at>0?at-1:1].id);
  }
  function start(next) {
    update(()=>next);choose(next.panels.at(-1).id);setDrawing(false);setView('studio');setModal(null);
  }
  const fileStem=project.name.replace(/[^\p{L}\p{N}-]+/gu,'-').replace(/^-|-$/g,'') || 'quadro';
  async function png() {
    setBusy(true);
    try {
      let blob;
      if(drawing) blob=await exportFlat(project,woodImage,referenceImages);
      else {
        try { blob=await scene.current.exportPng(); }
        catch { blob=await exportFlat(project,woodImage,referenceImages);setNotice('Esportata la vista frontale 2D.'); }
      }
      saveFile(blob,fileStem+'.png');
    }catch(error){setNotice(error.message);}
    finally{setBusy(false);}
  }
  async function importProject(e) {
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    try{start(normalizeProject(JSON.parse(await file.text())));setNotice('Progetto aperto.');}
    catch {setNotice('Il file selezionato non è un progetto JoFa Lab valido.');}
  }
  function activate(which) {setTool(which);setDrawing(true);setTab('panel');}
  function addSawPoint([x,y]) {
    const snap=(p,length)=>clamp(Math.round(p*length*2)/(length*2),0,1);
    const point=saw.snap?[snap(x,panel.width),snap(y,panel.height)]:[x,y];
    setDraftSaw(previous=>{
      const last=previous.at(-1);
      return last&&Math.hypot(last[0]-point[0],last[1]-point[1])<.0002?previous:[...previous,point];
    });
  }
  function applySaw() {
    if(draftSaw.length<(saw.closed?3:2))return;
    panelPatch({saws:[...(panel.saws??[]),{points:draftSaw,kerf:saw.kerf,closed:saw.closed,smooth:saw.smooth,emptyInside:saw.closed&&saw.emptyInside}]});
    setDraftSaw([]);
  }
  const drawBrush=tool==='mill'
    ? {...brush,profile:mill.profile,diameter:mill.diameter,workDepth:-Math.min(mill.depth,panel.depth)}
    : {...brush,workDepth:tool==='brush'?clamp(brush.workDepth,-panel.depth,100):0};
  function camera(key) {setView(key);setDrawing(false);}

  return <div className="app">
    <header className="top">
      <div className="brand"><div className="brand-mark" aria-hidden="true"><i/><i/><i/></div><div>JoFa <span>|</span> Studio <small>LAB</small></div></div>
      <div className="project-id"><input aria-label="Nome del progetto" value={project.name} maxLength={90}
        onChange={e=>update(p=>({...p,name:e.target.value}))}/>
        <small><i className={saved?'saved-dot':'unsaved-dot'}/>{saved?'Salvato su questo dispositivo':'Salva una copia JSON'}</small></div>
      <div className="top-actions">
        <IconButton icon="undo" label="Annulla" disabled={!history.past.length} onClick={undo}/>
        <IconButton icon="redo" label="Ripristina" disabled={!history.future.length} onClick={redo}/>
        <span className="divider"/>
        <IconButton icon="open" label="Apri progetto JSON" onClick={()=>fileInput.current.click()}/>
        <IconButton icon="save" label="Scarica progetto JSON" onClick={()=>saveFile(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),fileStem+'.jofa.json')}/>
        <button className="primary" onClick={png} disabled={busy}><Icon name="download" size={16}/>{busy?'Esportazione…':'Esporta PNG'}</button>
        <input hidden type="file" ref={fileInput} accept=".json,application/json" onChange={importProject}/>
      </div>
    </header>

    <main className="workspace">
      <aside className="left pane">
        <div className="left-head"><div className="eyebrow"><Icon name="layers" size={15}/> Assemblaggio</div><h1>Pannelli</h1></div>
        <div className="layers">
          {[...layout].reverse().map(({panel:item,z},index)=><div key={item.id} className={'layer '+(item.id===panel.id?'active':'')}>
            <button type="button" onClick={()=>choose(item.id)} className="layer-main" aria-pressed={item.id===panel.id}>
              <span className="material-chip" style={{'--wood-color':item.color}}/>
              <span className="layer-label"><strong>{item.name}</strong><small>{number(item.depth)} cm <i/> Quota {number(z)}</small></span>
            </button>
            <IconButton icon={item.visible?'eye':'eyeOff'} label={(item.visible?'Nascondi ':'Mostra ')+item.name}
              onClick={()=>update(p=>({...p,panels:p.panels.map(x=>x.id===item.id?{...x,visible:!x.visible}:x)}))}/>
          </div>)}
        </div>
        <button className="add-layer" onClick={()=>add()}><Icon name="plus" size={17}/> Aggiungi pannello</button>
        <div className="left-end">
          <button className="quiet" onClick={()=>setModal('reference')}><Icon name="book" size={16}/> Foto di riferimento</button>
          <button className="quiet" onClick={()=>setModal('new')}><Icon name="file" size={16}/> Nuovo progetto</button>
        </div>
      </aside>

      <section className={'viewport '+(rooms.includes(view)&&!drawing?'in-room':'')} aria-label="Area di lavoro">
        <div className="scene-top">
          <div className="mode-toggle">
            <button className={!drawing?'selected':''} aria-pressed={!drawing} onClick={()=>setDrawing(false)}><Icon name="cube" size={15}/> Anteprima 3D</button>
            <button className={drawing?'selected':''} aria-pressed={drawing} onClick={()=>activate('brush')}><Icon name="brush" size={15}/> Disegno</button>
          </div>
          <div className="camera-actions">
            {!drawing&&<IconButton icon="reset" label="Reimposta inquadratura" onClick={()=>scene.current.reset()}/>}
          </div>
        </div>
        <div className={'three-host '+(drawing?'concealed':'')}><Scene ref={scene} project={project} view={view} woodImage={woodImage} referenceImages={referenceImages}/></div>
        {drawing&&<DrawPanel panel={panel} cuts={cuts} woodImage={woodImage} referenceImage={referenceImages[panel.reference]} tool={tool} brush={drawBrush}
          draftSaw={draftSaw} saw={saw} onSawPoint={addSawPoint}
          onStroke={stroke=>{setPickedStroke('last');panelPatch({strokes:[...panel.strokes,stroke]});}}
          onOutline={outline=>panelPatch({shape:'custom',outline})} onNotice={setNotice}/>}
        <div className="scene-bottom">
          {drawing ? <div className="tool-dock">
            {[['brush','Pennello'],['mill','Fresa'],['saw','Seghetto'],['erase','Gomma'],['outline','Contorno']].map(([key,label])=><button key={key}
              aria-pressed={tool===key} className={tool===key?'selected':''} onClick={()=>activate(key)}><Icon name={key} size={16}/>{label}</button>)}
          </div> : <div className="view-dock" aria-label="Inquadrature">
            {views.map(([key,label])=><button key={key} aria-pressed={view===key} className={view===key?'selected':''} onClick={()=>camera(key)}>{label}</button>)}
          </div>}
          <div className="stage-note">{drawing ? tool==='outline'?'Traccia il perimetro · Chiusura automatica':tool==='saw'?'Tocca il pannello per aggiungere i punti della guida':tool==='mill'?'Traccia il percorso della fresa':'Penna con pressione · Anche mouse e tocco' : view==='living'?'Fotografia reale · Scorri per avvicinarti':'Trascina per ruotare · Scorri per avvicinarti'}</div>
        </div>
      </section>

      <aside className="right pane">
        <div className="inspector-tabs">
          <button className={tab==='panel'?'selected':''} onClick={()=>setTab('panel')}><Icon name="layers" size={16}/> Pannello</button>
          <button className={tab==='frame'?'selected':''} onClick={()=>setTab('frame')}><Icon name="frame" size={16}/> Cornice</button>
        </div>
        {tab==='panel'?<div className="inspector-body">
          <section className="block">
            <div className="block-title"><h2>Pannello attivo</h2><div className="inline-actions">
              <IconButton icon="up" label="Porta avanti" disabled={at===project.panels.length-1} onClick={()=>move(1)}/>
              <IconButton icon="down" label="Porta indietro" disabled={at===0} onClick={()=>move(-1)}/>
              <IconButton icon="copy" label="Duplica pannello" onClick={()=>add(true)}/>
              <IconButton icon="trash" label="Rimuovi pannello" disabled={project.panels.length===1} onClick={remove}/>
            </div></div>
            {lockedSources.length>0&&<div className="inherited-cut">
              <strong><Icon name="lock" size={14}/> Tagli ereditati · bloccati</strong>
              <p>Per modificare il percorso, apri il pannello di origine.</p>
              <div>{lockedSources.map(source=><button type="button" key={source.id} onClick={()=>choose(source.id)}>
                {source.name}<Icon name="arrow" size={13}/>
              </button>)}</div>
            </div>}
            <input className="panel-name" aria-label="Nome pannello" value={panel.name} maxLength={70} onChange={e=>panelPatch({name:e.target.value})}/>
            <div className="fields cols3">
              <Num label="Larghezza" min={1} max={1000} value={panel.width} onChange={width=>panelPatch({width})}/>
              <Num label="Altezza" min={1} max={1000} value={panel.height} onChange={height=>panelPatch({height})}/>
              <Num label="Spessore" min={.1} max={100} value={panel.depth} onChange={depth=>panelPatch({depth})}/>
            </div>
          </section>
          <section className="block">
            <h2>Sagoma e posizione</h2>
            <div className="fields cols2">
              <Select label="Sagoma" value={panel.shape} options={Object.entries(SHAPES)} onChange={shape=>{
                if(shape==='custom')activate('outline');
                else panelPatch({shape});
              }}/>
              <Select label="Appoggio" value={panel.support??''} onChange={support=>panelPatch({support:support||null})}
                options={[['','Sul fondo'],...(at?[['@prev','Precedente'],...project.panels.slice(0,at).map(p=>[p.id,p.name])]:[])]}/>
              <Num label="Spostamento X" min={-1000} max={1000} value={panel.x} onChange={x=>panelPatch({x})}/>
              <Num label="Spostamento Y" min={-1000} max={1000} value={panel.y} onChange={y=>panelPatch({y})}/>
              {['upper','lower'].includes(panel.shape)&&<Num label="Quota sagoma" min={-80} max={80} unit="%" value={Math.round(panel.bias*100)} onChange={n=>panelPatch({bias:n/100})}/>}
            </div>
            <button className="subaction" onClick={()=>activate('outline')}><Icon name="outline" size={15}/> Disegna contorno <Icon name="arrow" size={14}/></button>
          </section>
          <section className="block">
            <h2>Legno e colore</h2>
            {panel.reference&&<button className="subaction small-action" onClick={()=>panelPatch({reference:null})}>Superficie fotografica · Usa colore personalizzato</button>}
            <div className="fields cols2">
              <Select label="Essenza" value={panel.wood} onChange={wood=>panelPatch({wood})} options={Object.entries(WOODS).map(([id,w])=>[id,w.label])}/>
              <Color label="Colore base" value={panel.color} onChange={color=>panelPatch({color,reference:null})}/>
            </div>
            <div className="swatches">
              {palette.map(color=><button key={color} type="button" title={color} aria-label={'Applica colore '+color}
                aria-pressed={color===panel.color} style={{background:color}} onClick={()=>panelPatch({color,reference:null})}/>)}
            </div>
            <button className="subaction small-action" onClick={()=>panelPatch({color:WOODS[panel.wood].color,gradient:false,reference:null})}>Usa il colore naturale del legno</button>
            <label className="range"><span>Venatura <b>{Math.round(panel.grain*100)}%</b></span><input type="range" min="0" max="1" step=".01"
              value={panel.grain} onChange={e=>panelPatch({grain:+e.target.value})}/></label>
            <label className="toggle"><input type="checkbox" checked={panel.gradient} onChange={e=>panelPatch({gradient:e.target.checked,reference:null})}/><span>Sfumatura di base</span></label>
            {panel.gradient&&<div className="fields cols2">
              <Color label="Colore finale" value={panel.colorTo} onChange={colorTo=>panelPatch({colorTo})}/>
              <Num label="Angolo" min={0} max={360} unit="°" value={panel.angle} onChange={angle=>panelPatch({angle})}/>
            </div>}
          </section>
          {drawing&&tool==='mill'&&<section className="block brush-block">
            <h2>Fresa</h2>
            <Select label="Profilo della fresa" value={mill.profile}
              options={Object.entries(MILL_PROFILES).map(([id,value])=>[id,value.name])}
              onChange={profile=>setMill(previous=>({...previous,profile}))}/>
            <p className="muted">{MILL_PROFILES[mill.profile].hint}</p>
            <div className="fields cols2 tool-fields">
              <Num label="Diametro fresa" min={5} max={500} unit="mm" value={mill.diameter}
                onChange={diameter=>setMill(previous=>({...previous,diameter}))}/>
              <Num label="Profondità di scavo" min={.01} max={panel.depth} value={Math.min(panel.depth,mill.depth)}
                onChange={depth=>setMill(previous=>({...previous,depth}))}/>
            </div>
            <button type="button" className="subaction" onClick={()=>setMill(previous=>({...previous,depth:panel.depth}))}>Imposta tutto lo spessore</button>
            {activeStroke?.stroke.profile&&<div className="edit-stroke">
              <Select label="Lavorazione già disegnata" value={String(activeStroke.index)}
                options={selectableStrokes.map(({index})=>[String(index),'Tratto '+(index+1)])} onChange={setPickedStroke}/>
              <Select label="Profilo del tratto" value={activeStroke.stroke.profile}
                options={Object.entries(MILL_PROFILES).map(([id,value])=>[id,value.name])} onChange={profile=>changeStroke({profile})}/>
              <div className="fields cols2">
                <Num label="Diametro del tratto" min={5} max={500} unit="mm" value={activeStroke.stroke.diameter}
                  onChange={diameter=>changeStroke({diameter})}/>
                <Num label="Profondità del tratto" min={.01} max={panel.depth} value={-activeStroke.stroke.workDepth}
                  onChange={depth=>updateDepth(-depth)}/>
              </div>
            </div>}
          </section>}
          {drawing&&tool==='saw'&&<section className="block brush-block">
            <h2>Seghetto alternativo</h2>
            <p className="muted">Tocca per posare i punti. Applica la guida per ottenere un taglio passante alla larghezza della lama.</p>
            <div className="tool-fields"><Num label="Larghezza lama" min={.5} max={20} unit="mm" value={saw.kerf}
              onChange={kerf=>setSaw(previous=>({...previous,kerf}))}/></div>
            {[['smooth','Raccorda i punti'],['closed','Chiudi percorso'],['snap','Aggancia a griglia di 5 mm'],...(saw.closed?[['emptyInside','Rimuovi l’interno']]:[])].map(([key,label])=>
              <label className="toggle" key={key}><input type="checkbox" checked={saw[key]}
                onChange={e=>setSaw(previous=>({...previous,[key]:e.target.checked}))}/><span>{label}</span></label>)}
            <div className="depth-shortcuts">
              <button type="button" disabled={draftSaw.length<(saw.closed?3:2)} onClick={applySaw}>Applica taglio</button>
              <button type="button" disabled={!draftSaw.length} onClick={()=>setDraftSaw(previous=>previous.slice(0,-1))}>Togli ultimo punto</button>
            </div>
            {(panel.saws??[]).map((cut,i)=><div className="own-saw" key={i}>
              <span>Taglio {i+1} · {number(cut.kerf)} mm</span>
              <IconButton icon="trash" label={'Elimina taglio '+(i+1)} onClick={()=>panelPatch({saws:panel.saws.filter((_,index)=>index!==i)})}/>
            </div>)}
          </section>}
          {drawing&&['outline','brush','erase'].includes(tool)&&<section className="block brush-block">
            <h2>{tool==='outline'?'Contorno libero':'Pennello e sfumatura'}</h2>
            {tool==='outline'?<p className="muted">Traccia una sagoma chiusa sul pannello. La sagoma corrisponde al taglio e attraversa tutto lo spessore.</p>:<>
              <Color label="Colore pennello" value={brush.color} onChange={color=>setBrush(b=>({...b,color}))}/>
              {[['size','Diametro',1,180,1],['softness','Morbidezza',0,1,.01],['opacity','Intensità',.01,1,.01]].map(([key,label,min,max,step])=>
                <label key={key} className="range"><span>{label} <b>{key==='size'?brush[key]:Math.round(100*brush[key])+'%'}</b></span>
                  <input type="range" min={min} max={max} step={step} value={brush[key]} onChange={e=>setBrush(b=>({...b,[key]:+e.target.value}))}/></label>)}
              {tool==='brush'&&<div className="engraving">
                <h3>Scavo e rilievo</h3>
                <Num label="Profondità nuovo tratto" min={-panel.depth} max={100} value={clamp(brush.workDepth,-panel.depth,100)}
                  onChange={workDepth=>setBrush(b=>({...b,workDepth}))}/>
                <div className="depth-shortcuts">
                  <button type="button" onClick={()=>setBrush(b=>({...b,workDepth:0}))}>Solo colore</button>
                  <button type="button" onClick={()=>setBrush(b=>({...b,workDepth:-panel.depth}))}>Taglio passante</button>
                </div>
                <p className="muted">Negativo scava, positivo solleva. Con la morbidezza regoli il profilo dei bordi.</p>
                {activeStroke&&<div className="edit-stroke">
                  <Select label="Tratto già disegnato" value={String(activeStroke.index)}
                    options={selectableStrokes.map(({index})=>[String(index),'Tratto '+(index+1)])} onChange={setPickedStroke}/>
                  <Num label="Profondità del tratto" min={-panel.depth} max={100} value={activeStroke.stroke.workDepth??0} onChange={updateDepth}/>
                  <button type="button" className="subaction small-action" onClick={()=>updateDepth(-panel.depth)}>Rendi questo tratto passante</button>
                </div>}
              </div>}
            </>}
          </section>}
        </div>:<div className="inspector-body">
          <section className="block"><h2>Profilo</h2>
            <div className="profile-options">
              {Object.entries(PROFILES).map(([profile,label])=><button key={profile} aria-pressed={project.frame.profile===profile}
                className={project.frame.profile===profile?'selected':''} onClick={()=>framePatch({profile})}><span className={'profile '+profile}/>{label}</button>)}
            </div>
          </section>
          {project.frame.profile!=='none'&&<section className="block"><h2>Materiale e misure</h2><div className="fields cols2">
            <Select label="Essenza" value={project.frame.wood} options={Object.entries(WOODS).map(([id,w])=>[id,w.label])} onChange={wood=>framePatch({wood,tint:WOODS[wood].color})}/>
            <Color label="Tinta" value={project.frame.tint} onChange={tint=>framePatch({tint})}/>
            <Num label="Larghezza" min={.2} max={35} value={project.frame.width} onChange={width=>framePatch({width})}/>
            <Num label="Profondità" min={.2} max={50} value={project.frame.depth} onChange={depth=>framePatch({depth})}/>
          </div></section>}
        </div>}
      </aside>
    </main>
    <footer className="statusbar"><span><Icon name="layers" size={13}/> {project.panels.length} {project.panels.length===1?'pannello':'pannelli'}</span>
      <span>{number(bounds.width)} × {number(bounds.height)} × {number(depth)} cm</span>
      <span className="status-last">{drawing?'Disegno del pannello':views.find(([key])=>key===view)?.[1]}</span></footer>
    {notice&&<div className="notice" role="status">{notice}</div>}
    {modal&&<Modal title={modal==='new'?'Nuovo progetto':'Foto di riferimento'} onClose={()=>setModal(null)}>
      {modal==='new'&&<button className="new-blank" onClick={()=>start(preset('vuoto'))}><Icon name="plus"/> Pannello vuoto <Icon name="arrow"/></button>}
      <div className="reference-grid">{references.map(([key,label,photo])=><div key={key} className="reference-card">
        <img src={'/assets/'+photo} alt={label+' di JoFa Studio'}/><strong>{label}</strong>
        {modal==='new'&&<button onClick={()=>start(preset(key))}>Usa come base <Icon name="arrow" size={14}/></button>}
      </div>)}</div>
      {modal==='new'&&<p className="muted">I modelli riprendono le palette e i rilievi delle opere. Puoi cambiare ogni pannello e annullare il cambio di progetto.</p>}
    </Modal>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
