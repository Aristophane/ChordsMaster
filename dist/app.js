import { mod, TUNINGS, INSTRUMENTS, instrumentId, courseName, octaveCourse, maxOpenNote, noteName, frenchName, chordLabel, analyze, guitarNotes, findFingering, transposeGuitar, intervalName } from './music.js?v=instruments';
import { createChordPDF, createCollectionPDF } from './pdf.js?v=instruments';
import { collections, openCollection } from './collections.js?v=ukulele';
import { shortcuts, lookupChord, searchChords, chordPositions } from './chord-picker.js?v=positions';
import { fretInlayRows } from './fret-inlays.js?v=instruments';
import { readNotebook, mergeNotebook, visibleChords, reorderInFolder, folderName, chordSignature, createShareURL, readShare } from './notebook.js?v=instruments';

const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STORAGE='chordsmaster.carnet.v2', LEGACY_STORAGE='chordsmaster.carnet.v1';
const GRID_STORAGE='chordsmaster.carnet.columns', MAX_GRID_COLUMNS=6, MIN_CARD_WIDTH=166;
const state={mode:'guitar',tuningId:'standard',tuning:[...TUNINGS[0].notes],frets:[...INSTRUMENTS.guitar.frets],pianoNotes:[],preference:'sharp',french:true,allowOmit:true,chosenKey:null,transpose:0,range:0,showNotes:false,pianoLabels:true,saved:[],folders:[],folder:'all',saveFolder:'',checked:new Set()};
let shared=null,sharedHash='',sharedChecked=new Set(),folderEdit=null;
let creatingShare=false,sharedRequest=0;
const currentNotebook=()=>({version:2,chords:state.saved,folders:state.folders});
const filteredChords=()=>visibleChords(state.saved,state.folder);
const isSharedLocation=()=>location.hash.startsWith('#partage=')||location.hash.startsWith('#p=');
const notebookHref=id=>id==='all'?'#carnet/tous':id===''?'#carnet/sans-dossier':`#carnet/dossier/${encodeURIComponent(JSON.stringify(id))}`;
let currentRoute=null;
let result, chosen, audioContext, toastTimer, pendingDeletion;
let storageUnreadable=false;
const instrument=()=>instrumentId(state.tuning);
const activeTab=()=>state.mode==='piano'?'piano':instrument();
const drafts=new Map();
const courseLabel=s=>(instrument()==='charango'?'Paire ':'Corde ')+(state.tuning.length-s);
const notes=()=>state.mode==='guitar'?guitarNotes(state.frets,state.tuning):[...state.pianoNotes];
const displayNote=(n,octave=false)=>noteName(n,state.preference,state.french,octave);

function notify(message,error=false,undo=false){
  clearTimeout(toastTimer);
  $('toast').classList.toggle('error',error);
  $('toast').textContent=message;
  if(undo){const button=document.createElement('button');button.textContent='Annuler';button.style.cssText='color:inherit;text-decoration:underline;margin-left:15px';button.onclick=undoDelete;$('toast').append(button);}
  $('toast').hidden=false;
  toastTimer=setTimeout(()=>{$('toast').hidden=true;pendingDeletion=null;},undo?9000:4500);
}

function readStorage(){
  try {const raw=localStorage.getItem(STORAGE)??localStorage.getItem(LEGACY_STORAGE);const data=raw?readNotebook(JSON.parse(raw)):{chords:[],folders:[]};state.saved=data.chords;state.folders=data.folders;storageUnreadable=false;}
  catch{state.saved=[];storageUnreadable=true;setTimeout(()=>notify('Le carnet existant est illisible ou inaccessible. Exportez vos nouvelles idées en JSON avant de fermer.',true),300);}
}
function persist(){
  if(storageUnreadable){notify('La sauvegarde locale est inaccessible. Utilisez la sauvegarde JSON pour garder votre carnet.',true);return false;}
  try{localStorage.setItem(STORAGE,JSON.stringify(currentNotebook()));return true;}catch{notify('La sauvegarde locale est indisponible ou pleine. Votre carnet peut être exporté en JSON.',true);return false;}
}

function update(){
  const current=notes();
  result=analyze(current,state.preference,state.allowOmit);
  chosen=result.candidates.find(c=>c.key===state.chosenKey)||result.candidates[0]||null;
  state.chosenKey=chosen?.key||null;
  renderAnalysis();renderGuitar();renderPositions();renderPiano();renderPicker();
  const count=state.mode==='piano'?current.length:state.frets.filter(f=>f!==null).length;
  const unit=state.mode==='piano'?'notes':instrument()==='charango'?'paires':'cordes';
  $('note-count').innerHTML=count+' <span>/ '+(state.mode==='piano'?6:state.tuning.length)+' '+unit+'</span>';
  $('guitar-controls').hidden=false;
  document.querySelector('.range-field').hidden=state.mode!=='guitar';
  $('guitar-area').hidden=state.mode!=='guitar';
  $('custom-tuning').hidden=state.tuningId!=='custom';
  $('piano-editor-intro').hidden=state.mode!=='piano';
  document.querySelectorAll('[data-mode]').forEach(b=>{const active=b.dataset.mode===activeTab();b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;});
  $('sync-label').hidden=state.mode==='piano';
  const mapped=state.mode==='guitar'?state.frets:findFingering(current,state.tuning,state.frets);
  $('piano-mapping').textContent=current.length&&!mapped?'Position impossible sur ce manche avec cet accordage.':'';
  $('transpose-value').textContent=state.transpose>0?'+'+state.transpose:state.transpose;
  $('transpose-plural').textContent=Math.abs(state.transpose)>1?'s':'';
  $('transpose-down').disabled=$('transpose-up').disabled=$('clear-button').disabled=current.length===0;
  $('play-button').disabled=$('save-button').disabled=current.length===0;
  $('saved-count').textContent=state.saved.length;
}

function renderAnalysis(){
  const symbol=$('chord-symbol');
  symbol.className='';
  if(chosen){
    symbol.textContent=noteName(chosen.root,state.preference)+chosen.suffix;
    if(chosen.bass!==chosen.root){
      const bass=document.createElement('span');
      bass.className='symbol-bass';
      bass.textContent='/'+noteName(chosen.bass,state.preference);
      symbol.append(bass);
    }
    symbol.classList.toggle('long-symbol',symbol.textContent.length>7);
    $('chord-title').textContent=frenchName(chosen.rootName)+' '+chosen.title;
    $('chord-inversion').textContent=chosen.inversion;
    $('chord-inversion').hidden=false;
    $('tone-list').innerHTML=chosen.tones.filter(t=>t.present).map(t=>`<span class="tone ${t.degree==='1'?'root':''}"><strong>${esc(displayNote(t.pc))}</strong><small>${esc(t.degree)}</small></span>`).join('');
    $('omission-note').hidden=!chosen.omitted.length;
    $('omission-note').textContent='Quinte juste omise · sans 5';
  }else{
    symbol.classList.add('unknown-symbol');
    symbol.textContent=result.kind==='empty'?'—':result.kind==='single'?displayNote(result.notes[0]):result.kind==='interval'?intervalName(result.notes):'Notes libres';
    $('chord-title').textContent=result.kind==='empty'?'Sélectionnez vos notes':result.kind==='single'?'Note / octaves':result.kind==='interval'?'Intervalle':'Aucune formule exacte du catalogue';
    $('chord-inversion').hidden=true;
    $('tone-list').innerHTML=(result.pcs||[]).map(pc=>`<span class="tone"><strong>${esc(displayNote(pc))}</strong><small>note</small></span>`).join('');
    $('omission-note').hidden=true;
  }
  const bass=result.notes[0];
  $('bass-note').textContent=bass===undefined?'—':displayNote(bass,true);
  $('alternatives').hidden=result.candidates.length<2;
  $('chord-alternative').innerHTML=result.candidates.map(c=>`<option value="${esc(c.key)}" ${c.key===chosen?.key?'selected':''}>${esc(chordLabel(c,state.preference))}${c.omitted.length?' · sans 5':''}</option>`).join('');
}

const search=$('chord-search'),suggestions=$('chord-results'),types=$('chord-types');
const picker=$('chord-picker'),toggle=$('picker-toggle'),roots=$('chord-roots');
let matches=[],highlight=0,pickerRoot=0;
const symbolFor=(root,suffix)=>noteName(root,state.preference)+suffix;
const naturals=[0,2,4,5,7,9,11];
for(let i=0;i<12;i++){
  const button=document.createElement('button');
  button.type='button';
  button.dataset.root=i;
  if(!naturals.includes(i)){
    button.className='accidental';
    button.style.left=(naturals.indexOf(i-1)+1)*100/7+'%';
  }
  roots.append(button);
}
for(const suffix of shortcuts){
  const button=document.createElement('button');
  button.type='button';
  button.dataset.suffix=suffix;
  button.textContent=suffix===''?'Majeur':suffix==='m'?'Mineur':suffix;
  types.append(button);
}
function renderPicker(){
  if(chosen)pickerRoot=chosen.root;
  if(picker.hidden)return;
  for(const key of roots.children){
    const i=Number(key.dataset.root);
    key.textContent=displayNote(i);
    key.setAttribute('aria-pressed',String(i===pickerRoot));
  }
  for(const button of types.children){
    const suffix=button.dataset.suffix;
    button.title=symbolFor(pickerRoot,suffix);
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(suffix===chosen?.suffix));
  }
}
function closePicker(restore=false){
  if(picker.hidden)return;
  picker.hidden=true;
  toggle.setAttribute('aria-expanded','false');
  search.value='';closeSearch();
  if(restore)toggle.focus({preventScroll:true});
}
toggle.onclick=e=>{
  if(!picker.hidden){closePicker();return;}
  picker.hidden=false;
  toggle.setAttribute('aria-expanded','true');
  renderPicker();
  if(e.detail===0||matchMedia('(pointer: fine)').matches)search.focus({preventScroll:true});
};
document.addEventListener('pointerdown',e=>{
  if(!picker.contains(e.target)&&!toggle.contains(e.target))closePicker();
});
document.addEventListener('focusin',e=>{
  if(!picker.contains(e.target)&&!toggle.contains(e.target))closePicker();
});
document.querySelector('.chord-identity').addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!picker.hidden){e.preventDefault();closePicker(true);}
  else if(e.target===toggle&&['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();closePicker();stepChord(e.key==='ArrowRight'?1:-1);
  }
});
function showChord(root,suffix){
  const position=lookupChord(root,suffix,state);
  if(!position){
    notify('Aucune position trouvée pour '+symbolFor(root,suffix)+' dans cet accordage. Essayez le piano.',true);
    renderPicker();return false;
  }
  Object.assign(state,position,{transpose:0});
  if(position.frets){
    state.range=position.frets.some(f=>f>12)?'all':0;
    $('fret-range').value=String(state.range);
  }
  update();revealSelection();return true;
}
function stepChord(direction){
  const root=pickerRoot,i=shortcuts.indexOf(chosen?.suffix);
  const next=(i<0?(direction>0?-1:shortcuts.length):i)+direction;
  const len=shortcuts.length;
  showChord(mod(root+Math.floor(next/len)),shortcuts[(next+len)%len]);
}
roots.onclick=e=>{
  if(e.target.dataset.root!==undefined)showChord(Number(e.target.dataset.root),chosen?.suffix||'');
};
types.onclick=e=>{
  const suffix=e.target.dataset.suffix;
  if(suffix!==undefined&&showChord(pickerRoot,suffix))closePicker(true);
};
function closeSearch(){
  $('chord-options').hidden=false;
  suggestions.hidden=true;search.setAttribute('aria-expanded','false');
  search.removeAttribute('aria-activedescendant');
}
function highlightMatch(i){
  highlight=i;
  [...suggestions.children].forEach((el,j)=>el.setAttribute('aria-selected',String(j===i)));
  if(matches.length){
    search.setAttribute('aria-activedescendant','suggestion-'+i);
    suggestions.children[i].scrollIntoView({block:'nearest'});
  }else search.removeAttribute('aria-activedescendant');
}
function suggest(){
  const query=search.value.trim();
  if(!query){closeSearch();return;}
  $('chord-options').hidden=true;
  matches=searchChords(query);
  suggestions.innerHTML=matches.map(({root,chord},i)=>
    `<div id="suggestion-${i}" role="option" data-match="${i}"><strong>${symbolFor(root,chord.suffix)}</strong><span>${noteName(root,state.preference,true)} ${chord.title}</span></div>`).join('')||
    '<div class="no-match">Aucun accord trouvé</div>';
  suggestions.hidden=false;search.setAttribute('aria-expanded','true');highlightMatch(0);
}
function pickMatch(index){
  const match=matches[index];if(!match)return;
  if(showChord(match.root,match.chord.suffix))closePicker(true);
}
search.addEventListener('input',suggest);
search.addEventListener('focus',suggest);
search.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&search.value){e.preventDefault();e.stopPropagation();search.value='';closeSearch();return;}
  if(suggestions.hidden||!matches.length)return;
  if(e.key==='Enter'){e.preventDefault();pickMatch(highlight);}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();highlightMatch((highlight+matches.length+(e.key==='ArrowDown'?1:-1))%matches.length);
  }
});
suggestions.addEventListener('mousedown',e=>e.preventDefault());
suggestions.addEventListener('click',e=>{
  const option=e.target.closest('[data-match]');
  if(option)pickMatch(Number(option.dataset.match));
});

function labelForMidi(midi,withOctave=false){
  return displayNote(midi,withOctave);
}
function renderGuitar(){
  const start=state.range==='all'?1:Number(state.range)+1;
  const end=state.range==='all'?24:Number(state.range)+12;
  const count=end-start+1;
  const board=$('fretboard');board.style.setProperty('--frets',count);
  board.style.setProperty('--strings',state.tuning.length);
  board.classList.toggle('paired',instrument()==='charango');
  board.setAttribute('aria-label','Manche · '+INSTRUMENTS[instrument()].name);
  board.style.minWidth=state.range==='all'?'1150px':'';
  board.classList.toggle('show-all-notes',state.showNotes);
  let html='<span class="board-edge fret-label">0</span>';
  for(let f=start;f<=end;f++)html+=`<span class="fret-label ${f===12||f===24?'octave':''}">${f}</span>`;
  for(let s=state.tuning.length-1;s>=0;s--){
    const n=state.tuning[s];
    html+=`<span class="string-label" title="${courseLabel(s)} · ${courseName(state.tuning,s,state.preference,state.french)}">${esc(noteName(n,state.preference))}<small>${Math.floor(n/12)-1}${octaveCourse(state.tuning,s)?'/'+Math.floor(n/12):''}</small></span><button class="mute-button ${state.frets[s]===null?'muted':''}" data-mute="${s}" aria-label="Rendre la ${courseLabel(s).toLowerCase()} muette" aria-pressed="${state.frets[s]===null}">×</button>`;
    for(const f of [0,...Array.from({length:count},(_,i)=>start+i)]){
      const midi=n+f,selected=state.frets[s]===f;
      const root=chosen&&mod(midi)===chosen.root;
      html+=`<button class="fret-cell ${f===0?'open-string ':''}${selected?'selected ':''}${root?'is-root':''}" style="--string-size:${[1,1.2,1.5,1.8,2.2,2.6][state.tuning.length-1-s]}px" data-string="${s}" data-fret="${f}" aria-label="${courseLabel(s)}, ${f===0?'à vide':'case '+f}, ${esc(labelForMidi(midi,true))}${octaveCourse(state.tuning,s)?' et '+labelForMidi(midi+12,true):''}" aria-pressed="${selected}"><span class="fret-note">${selected||f!==0?esc(labelForMidi(midi)):'○'}</span></button>`;
    }
  }
  html+='<span class="board-edge"></span>';
  for(let f=start;f<=end;f++)html+=`<span class="fret-marker">${'<span></span>'.repeat(fretInlayRows(f).length)}</span>`;
  const focused=document.activeElement;const focusString=focused?.dataset.string,focusFret=focused?.dataset.fret,focusMute=focused?.dataset.mute;
  board.innerHTML=html;
  if(focusString!==undefined)board.querySelector(`[data-string="${focusString}"][data-fret="${focusFret}"]`)?.focus({preventScroll:true});
  else if(focusMute!==undefined)board.querySelector(`[data-mute="${focusMute}"]`)?.focus({preventScroll:true});
}
const positionList=$('position-list');
let positionKey='',positions=[],showEntireNeck=false;
function positionDiagram(frets){
  const pressed=frets.filter(f=>f>0);
  const low=Math.min(...pressed),high=Math.max(0,...pressed);
  const start=high<=4?1:Math.min(low,21),columns=Math.max(4,high-start+1);
  const step=72/columns,height=(frets.length-1)*8,top=24-height/2;
  let grid='',marks='';
  for(let i=0;i<=columns;i++)grid+='M'+(12+i*step)+' '+top+'v'+height;
  frets.forEach((f,s)=>{
    const y=top+height-s*8;
    grid+='M12 '+y+'h72';
    if(f===null){
      marks+=`<path d="M3 ${y-2}l4 4m0 -4l-4 4" stroke="var(--muted)"/>`;
      return;
    }
    const x=f===0?5:12+(f-start+.5)*step;
    const color=mod(state.tuning[s]+f)===chosen.root?'var(--accent)':'var(--sage)';
    marks+=`<circle cx="${x}" cy="${y}" r="3" stroke="${color}" fill="${f?color:'none'}"/>`;
  });
  const range=high===0?'À vide':low===high?'Case '+low:'Cases '+low+'–'+high;
  const bass=mod(Math.min(...guitarNotes(frets,state.tuning)));
  const name=symbolFor(chosen.root,chosen.suffix)+(bass===chosen.root?'':'/'+noteName(bass,state.preference));
  const caption=$('include-inversions').checked?name+' · '+range.replace(/^Cases? /,''):range;
  const description=[...frets].reverse().map(f=>f===null?'muette':f===0?'à vide':f).join(', ');
  const svg=`<svg viewBox="0 0 86 48" aria-hidden="true"><path d="${grid}" stroke="#c6c2b4" stroke-width=".9"/>
    ${start===1?`<path d="M12 ${top}v${height}" stroke="#a49e8c" stroke-width="2.5"/>`:''}${marks}</svg>`;
  return {svg,caption,label:name+', '+range+', de haut en bas, '+description};
}
function renderPositions(){
  const visible=state.mode==='guitar'&&!!chosen;
  $('positions').hidden=!visible;
  if(!visible){positionKey='';return;}
  const inversions=$('include-inversions').checked;
  const key=[state.tuning,chosen.key,inversions].join('|');
  const current=frets=>frets.every((f,s)=>f===state.frets[s]);
  // Keep the list stable while comparing positions, including a custom starting shape.
  if(key!==positionKey||!positions.some(current)){
    if(state.range!=='all')showEntireNeck=false;
    positions=chordPositions(state.frets,state.tuning,inversions);
    positionKey=key;
  }
  const hadFocus=positionList.contains(document.activeElement);
  positionList.innerHTML=positions.map((frets,i)=>{
    const {svg,caption,label}=positionDiagram(frets);
    return `<button type="button" role="radio" data-position="${i}" aria-checked="${current(frets)}" tabindex="${current(frets)?0:-1}"
      aria-label="${esc(label)}" title="${esc(label)}">${svg}<span>${esc(caption)}</span></button>`;
  }).join('');
  const selected=positionList.querySelector('[aria-checked="true"]');
  if(hadFocus)selected.focus({preventScroll:true});
  requestAnimationFrame(revealPosition);
}
function revealPosition(){
  const selected=positionList.querySelector('[aria-checked="true"]');
  if(!selected||!positionList.clientWidth)return;
  const left=selected.offsetLeft-3,right=selected.offsetLeft+selected.offsetWidth+3;
  if(left<positionList.scrollLeft)positionList.scrollLeft=left;
  else if(right>positionList.scrollLeft+positionList.clientWidth)positionList.scrollLeft=right-positionList.clientWidth;
}
function selectPosition(index){
  state.frets=[...positions[index]];
  const high=state.frets.some(f=>f>12),low=state.frets.some(f=>f>0&&f<=12);
  if(!showEntireNeck)state.range=high?(low?'all':12):0;
  $('fret-range').value=String(state.range);
  update();revealSelection();
}
$('include-inversions').addEventListener('change',renderPositions);
positionList.addEventListener('click',e=>{
  const button=e.target.closest('[data-position]');
  if(button)selectPosition(Number(button.dataset.position));
});
positionList.addEventListener('keydown',e=>{
  const i=Number(e.target.dataset.position),n=positions.length;
  const prev=(i+n-1)%n,next=(i+1)%n;
  const index={ArrowLeft:prev,ArrowUp:prev,ArrowRight:next,ArrowDown:next,Home:0,End:n-1}[e.key];
  if(!Number.isInteger(index))return;
  e.preventDefault();selectPosition(index);
});
function renderPiano(){
  const current=notes(),min=current.length?Math.min(...current):36,max=current.length?Math.max(...current):83;
  const start=Math.max(24,Math.min(36,Math.floor(min/12)*12)),end=Math.min(107,Math.max(83,Math.floor(max/12)*12+11));
  const whites=Array.from({length:end-start+1},(_,i)=>start+i).filter(n=>[0,2,4,5,7,9,11].includes(mod(n)));
  let html='';
  const key=(n,black,extra='')=>{const doubles=current.filter(m=>m===n).length;return `<button class="piano-key ${black?'black':'white'} ${current.includes(n)?'selected':''} ${chosen&&mod(n)===chosen.root?'is-root':''}" data-midi="${n}" ${extra} aria-label="${esc(labelForMidi(n,true))}${doubles>1?', doublée '+doubles+' fois':''}" aria-pressed="${current.includes(n)}"><span>${state.pianoLabels?esc(labelForMidi(n)):''}</span>${doubles>1?`<span class="doubling">×${doubles}</span>`:''}${!black&&mod(n)===0?`<small>${Math.floor(n/12)-1}</small>`:''}</button>`;};
  for(const n of whites)html+=key(n,false);
  for(let n=start;n<=end;n++)if([1,3,6,8,10].includes(mod(n))){const index=whites.filter(w=>w<n).length;html+=key(n,true,`style="left:calc(4px + (100% - 8px) * ${index/whites.length} - (100% - 8px) * ${.3/whites.length});width:calc((100% - 8px) * ${.6/whites.length})"`);}
  const focused=document.activeElement?.dataset.midi;
  $('piano').style.minWidth=Math.max(680,whites.length*24)+'px';
  $('piano').innerHTML=html;
  if(focused!==undefined)$('piano').querySelector(`[data-midi="${focused}"]`)?.focus({preventScroll:true});
  $('piano-range-label').textContent=displayNote(start,true)+' — '+displayNote(end,true);
}

// On small screens an upper-neck voicing or a high reentrant tuning can
// otherwise open with every selected note outside the visible area.
function revealSelection(){
  requestAnimationFrame(()=>{
    for(const id of ['piano','fretboard']){
      const scroller=$(id).parentElement;
      if(!scroller.clientWidth)continue;
      const positions=[...$(id).querySelectorAll('[aria-pressed="true"]:not(.mute-button):not(.open-string)')]
        .map(cell=>cell.getBoundingClientRect().left-scroller.getBoundingClientRect().left+scroller.scrollLeft);
      const last=Math.max(...positions);
      const edge=id==='fretboard'?scroller.querySelector('.board-edge').offsetWidth:0;
      scroller.scrollLeft=last+48<=scroller.clientWidth?0:
        (Math.min(...positions)+last+40-scroller.clientWidth-edge)/2;
    }
  });
}
function rememberInstrument(){
  const {tuning,tuningId,frets,range,transpose,chosenKey,pianoNotes,mode}=state;
  drafts.set(instrument(),{tuning,tuningId,frets,range,transpose,chosenKey,pianoNotes,mode});
}
function renderTuningOptions(){
  $('tuning-select').innerHTML=TUNINGS.filter(t=>instrumentId(t.notes)===instrument()).map(t=>{
    const names=t.notes.map((_,s)=>courseName(t.notes,s,state.preference));
    return '<option value="'+t.id+'">'+t.name+' · '+names.join(' ')+'</option>';
  }).join('')+'<option value="custom">Personnalisé…</option>';
  $('tuning-select').value=state.tuningId;
  $('fret-range').value=String(state.range);
  if(state.tuningId==='custom')renderCustomTuning();
}
function selectTab(id){
  if(id==='piano'||id===instrument())return chooseMode(id==='piano'?'piano':'guitar');
  rememberInstrument();
  const model=INSTRUMENTS[id];
  Object.assign(state,drafts.get(id)||{
    tuningId:model.tuning,tuning:[...TUNINGS.find(t=>t.id===model.tuning).notes],
    frets:[...model.frets],mode:'guitar',range:0,transpose:0,chosenKey:null,pianoNotes:[]
  });
  renderTuningOptions();
  if(state.mode==='piano'){
    const mapped=findFingering(state.pianoNotes,state.tuning,state.frets);
    if(mapped){state.frets=mapped;state.mode='guitar';}
    else notify('Votre sélection au piano ne tient pas sur ce manche.',true);
  }
  update();revealSelection();
}
function chooseMode(mode){
  if(mode===state.mode)return;
  if(mode==='piano')state.pianoNotes=guitarNotes(state.frets,state.tuning);
  else{
    const fingering=findFingering(state.pianoNotes,state.tuning,state.frets);
    if(!fingering){notify('Ces hauteurs ne sont pas réalisables sur ce manche dans cet accordage. Retirez une note, transposez ou changez l’accordage.',true);return;}
    state.frets=fingering;
    if(state.frets.some(f=>f>12)&&!state.frets.some(f=>f!==null&&f>0&&f<13)){state.range=12;$('fret-range').value='12';}
    else if(state.frets.some(f=>f>12)){state.range='all';$('fret-range').value='all';}
  }
  state.mode=mode;update();revealSelection();
}
function changeTuning(){
  state.tuningId=$('tuning-select').value;
  if(state.tuningId!=='custom')state.tuning=[...TUNINGS.find(t=>t.id===state.tuningId).notes];
  else renderCustomTuning();
  state.transpose=0;state.chosenKey=null;update();
  if(state.mode==='guitar'&&notes().length)notify('Accordage modifié : les cases sont conservées, les hauteurs sont recalculées.');
}
function renderCustomTuning(){
  $('custom-strings').innerHTML=state.tuning.map((n,s)=>`<label>${courseLabel(s)}<select data-custom-string="${s}">${Array.from({length:maxOpenNote(state.tuning,s)-27},(_,i)=>28+i).map(m=>`<option value="${m}" ${m===n?'selected':''}>${esc(noteName(m,state.preference,false,true))}</option>`).join('')}</select></label>`).join('');
}
function transpose(amount){
  const current=notes();if(!current.length)return;
  const moved=current.map(n=>n+amount);
  if(moved.some(n=>n<24||n>107)){notify('La transposition dépasse la plage du clavier (Do1 à Si7).',true);return;}
  if(state.mode==='guitar'){
    const shifted=transposeGuitar(state.frets,state.tuning,amount);
    if(!shifted){notify('Ces hauteurs dépassent les possibilités de cet accordage sur 24 cases. Essayez le piano ou un autre accordage.',true);return;}
    const direct=state.frets.every((f,s)=>f===null||shifted[s]===f+amount);
    state.frets=shifted;
    if(!direct)notify('Une autre position conserve exactement les notes transposées et leurs octaves.');
    if(state.frets.some(f=>f>12)){
      state.range=state.frets.some(f=>f!==null&&f>0&&f<13)?'all':12;$('fret-range').value=String(state.range);
    }else{state.range=0;$('fret-range').value='0';}
  }else state.pianoNotes=moved;
  // Follow the chosen harmonic root across transposition, including ambiguous chords.
  state.chosenKey=chosen?`${mod(chosen.root+amount)}:${chosen.suffix}:${chosen.omitted.length?'no5':'full'}`:null;
  state.transpose+=amount;update();revealSelection();
}

async function playChord(chordNotes=notes()){
  if(!chordNotes.length)return;
  try{
    audioContext ||= new (window.AudioContext||window.webkitAudioContext)();
    await audioContext.resume();
    const master=audioContext.createGain();master.gain.value=.5/Math.sqrt(chordNotes.length);master.connect(audioContext.destination);
    const start=audioContext.currentTime+.02;
    [...chordNotes].sort((a,b)=>a-b).forEach((midi,index)=>{
      const frequency=440*2**((midi-69)/12),t=start+index*.025;
      for(const [multiple,volume] of [[1,.6],[2,.18],[3,.07]]){
        const oscillator=audioContext.createOscillator(),envelope=audioContext.createGain();
        oscillator.type='sine';oscillator.frequency.value=frequency*multiple;
        envelope.gain.setValueAtTime(0,t);envelope.gain.linearRampToValueAtTime(volume,t+.012);envelope.gain.exponentialRampToValueAtTime(.001,t+1.8);
        oscillator.connect(envelope);envelope.connect(master);oscillator.start(t);oscillator.stop(t+2);
      }
    });
    setTimeout(()=>master.disconnect(),2300);
  }catch{notify('La lecture audio n’est pas disponible dans ce navigateur.',true);}
}
function saveChord(){
  if(!notes().length)return;
  if(state.saved.length>=500){notify('Le carnet contient déjà 500 accords. Exportez-le avant d’en ajouter.',true);return;}
  const entry={id:crypto.randomUUID(),title:chosen?frenchName(chosen.rootName)+' '+chosen.title:result.kind==='single'?displayNote(result.notes[0]):result.kind==='interval'?intervalName(result.notes):'Notes libres',notes:notes(),mode:state.mode,tuningId:state.tuningId,tuning:[...state.tuning],frets:state.mode==='guitar'?[...state.frets]:findFingering(notes(),state.tuning,state.frets)||Array(state.tuning.length).fill(null),chordKey:chosen?.key||null,preference:state.preference,allowOmit:state.allowOmit,createdAt:new Date().toISOString(),folderId:state.saveFolder||null};
  const signature=e=>JSON.stringify([e.mode,e.tuning,[...e.notes].sort((a,b)=>a-b),e.frets,e.chordKey]);
  if(state.saved.some(e=>e.folderId===entry.folderId&&signature(e)===signature(entry))){notify('Cet accord et cette position sont déjà dans ce carnet.');return;}
  state.folder=state.saveFolder;
  state.saved.unshift(entry);state.checked.add(entry.id);
  const stored=persist();renderLibrary();update();
  if(stored)notify('Accord gardé dans votre carnet.');
}
function entryAnalysis(entry){const a=analyze(entry.notes,entry.preference,entry.allowOmit);return {a,c:a.candidates.find(c=>c.key===entry.chordKey)||a.candidates[0]||null};}
function miniGuitar(entry,c){
  const playable=entry.frets.some(f=>f!==null);
  if(!playable)return '<svg class="mini-guitar" viewBox="0 0 175 108" role="img" aria-label="Accord créé au piano"><g transform="translate(44 -5)"><path d="M5 25h76v52H5zM16 25v52m11-52v52m11-52v52m11-52v52m11-52v52m11-52v52" stroke="#c7c6b9"/><path d="M13 25v30h8V25m4 0v30h8V25m17 0v30h8V25m4 0v30h8V25" fill="#3d4138" stroke="none"/><text x="43" y="96" text-anchor="middle">PIANO</text></g></svg>';
  const used=entry.frets.filter(f=>f!==null&&f>0),min=used.length?Math.min(...used):1,max=used.length?Math.max(...used):4;
  const start=max<=4?1:Math.min(min,21),columns=Math.max(4,max-start+1);
  const strings=entry.frets.length,left=41,top=24,gap=14,height=(strings-1)*gap,width=Math.max(108,columns*22),step=width/columns;
  const size=left+width+26,position=[...entry.frets].reverse().map(f=>f===null?'muette':f).join(', ');
  let svg=`<svg class="mini-guitar" viewBox="0 0 ${size} ${height+38}" style="--diagram-min-width:${Math.round(size*.75)}px" role="img" aria-label="Manche horizontal, cases ${start} à ${start+columns-1}. ${INSTRUMENTS[instrumentId(entry.tuning)].name}, de haut en bas : ${position}.">`;
  for(let row=0;row<strings;row++)svg+=`<path class="diagram-string" d="M${left} ${top+row*gap}h${width}"/>`;
  for(let f=0;f<=columns;f++)svg+=`<path class="diagram-fret ${f===0&&start===1?'diagram-nut':''}" d="M${left+f*step} ${top}v${height}"/>`;
  for(let f=0;f<columns;f++)svg+=`<text class="fret-number" x="${left+(f+.5)*step}" y="13" text-anchor="middle">${start+f}</text>`;
  for(let f=0;f<columns;f++){
    const fret=start+f,rows=fretInlayRows(fret,strings),x=left+(f+.5)*step;
    if(!rows.length)continue;
    svg+=`<g class="diagram-inlay" data-fret="${fret}" aria-hidden="true">${rows.map(row=>`<circle cx="${x}" cy="${top+row*gap}" r="3"/>`).join('')}</g>`;
  }
  for(let s=strings-1;s>=0;s--){
    const f=entry.frets[s],y=top+(strings-1-s)*gap,isRoot=f!==null&&c&&mod(entry.tuning[s]+f)===c.root;
    svg+=`<text class="diagram-tuning" x="4" y="${y+3.5}">${esc(noteName(entry.tuning[s],entry.preference))}</text>`;
    if(f===null)svg+=`<text class="string-mute" x="29" y="${y+4}" text-anchor="middle">×</text>`;
    else if(f===0)svg+=`<circle class="open-string${isRoot?' root':''}" cx="29" cy="${y}" r="4"/>`;
    else svg+=`<circle class="fret-dot${isRoot?' root':''}" cx="${left+(f-start+.5)*step}" cy="${y}" r="5.2"/>`;
    svg+=`<text class="string-position" x="${left+width+14}" y="${y+3.5}" text-anchor="middle">${f===null?'×':f}</text>`;
  }
  return svg+'</svg>';
}

const gridControls=[...document.querySelectorAll('[data-grid-controls]')];
let preferredColumns=4;
try{
  const stored=Number(localStorage.getItem(GRID_STORAGE));
  if(Number.isInteger(stored)&&stored>=1&&stored<=MAX_GRID_COLUMNS)preferredColumns=stored;
}catch{/* Layout preferences are optional. */}
function refreshGridLayout(control){
  const grid=$(control.dataset.gridControls),width=grid.clientWidth;
  if(!width)return;
  const gap=parseFloat(getComputedStyle(grid).columnGap)||0;
  const limit=Math.max(1,Math.min(MAX_GRID_COLUMNS,Math.floor((width+gap)/(MIN_CARD_WIDTH+gap))));
  const columns=Math.min(preferredColumns,limit);
  if(grid.dataset.columns!==String(columns)){
    grid.dataset.columns=columns;
    grid.style.setProperty('--library-columns',columns);
    control.querySelector('output').textContent=`${columns} / ligne`;
  }
  control.querySelector('[data-grid-zoom="out"]').setAttribute('aria-disabled',String(columns>=limit));
  control.querySelector('[data-grid-zoom="in"]').setAttribute('aria-disabled',String(columns<=1));
  return columns;
}
const gridObserver=new ResizeObserver(entries=>{
  for(const {target} of entries){
    const control=gridControls.find(item=>item.dataset.gridControls===target.id);
    if(control)refreshGridLayout(control);
  }
});
for(const control of gridControls){
  gridObserver.observe($(control.dataset.gridControls));
  control.addEventListener('click',event=>{
    const button=event.target.closest('[data-grid-zoom]');
    if(!button||button.getAttribute('aria-disabled')==='true')return;
    const columns=refreshGridLayout(control);
    if(!columns||button.getAttribute('aria-disabled')==='true')return;
    preferredColumns=columns+(button.dataset.gridZoom==='in'?-1:1);
    try{localStorage.setItem(GRID_STORAGE,String(preferredColumns));}catch{/* Still apply zoom in this tab. */}
    gridControls.forEach(refreshGridLayout);
  });
}
function bookCover(href,name,count,tone){
  const length=name.length>42?'long':name.length>23?'medium':'short';
  return `<li><a class="notebook-link" href="${esc(href)}"><span class="notebook-object"><span class="notebook-cover" data-cover="${tone}"><span class="notebook-label"><span class="notebook-name" data-length="${length}">${esc(name)}</span></span></span></span><span class="notebook-count">${count}</span></a></li>`;
}
let shelfInstrument='guitar';
function renderCollections(id){
  shelfInstrument=id;
  const books=collections.filter(book=>book.instrument===id);
  document.querySelectorAll('[data-books]').forEach(button=>{
    const active=button.dataset.books===id;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  });
  $('collection-count').textContent=books.length+' cahiers · '+books.reduce((n,b)=>n+b.count,0)+' positions';
  $('collection-grid').innerHTML=books.map(book=>bookCover(book.hash,
    noteName(book.root,state.preference,true),book.count+' positions',id==='charango'?'sauge':'argile')).join('');
}
document.querySelectorAll('[data-books]').forEach(button=>button.addEventListener('click',()=>renderCollections(button.dataset.books)));
$('collection-pdf').addEventListener('click',()=>{
  const books=collections.filter(b=>b.instrument===shelfInstrument).map(b=>openCollection(b,state.preference));
  const file=new Blob([createCollectionPDF(books)],{type:'application/pdf'});
  download(file,'ChordsMaster-'+INSTRUMENTS[shelfInstrument].name+'.pdf');
});

function renderBookshelf(){
  const counts=new Map();
  for(const entry of state.saved){const id=entry.folderId||'';counts.set(id,(counts.get(id)||0)+1);}
  const books=counts.has('')?[...state.folders,{id:'',name:'Sans dossier'}]:state.folders;
  const colors=['sauge','argile','ardoise','prune','chataigne'];
  $('bookshelf-grid').innerHTML=books.map(book=>{
    const number=counts.get(book.id)||0,count=`${number} accord${number>1?'s':''}`;
    let color=0;for(const char of book.id)color=(Math.imul(31,color)+char.codePointAt(0))>>>0;
    const tone=book.id?colors[color%colors.length]:'kraft';
    return bookCover(notebookHref(book.id),book.name,count,tone);
  }).join('');
  $('bookshelf-empty').hidden=books.length>0;
  $('bookshelf-total').textContent=`(${state.saved.length})`;
}
function renderLibrary(){
  renderFolders();
  $('saved-count').textContent=state.saved.length;
  $('backup-button').disabled=!state.saved.length&&!state.folders.length;
  if($('carnet-page').hidden)return;
  if(!$('bookshelf-view').hidden){renderBookshelf();return;}
  const visible=filteredChords();
  $('notebook-title').textContent=state.folder==='all'?'Tous les accords':state.folders.find(f=>f.id===state.folder)?.name||'Sans dossier';
  state.checked=new Set([...state.checked].filter(id=>visible.some(e=>e.id===id)));
  $('library-count').textContent=visible.length+' accord'+(visible.length>1?'s':'');
  $('library-empty').hidden=visible.length>0;
  $('library-empty-title').textContent=state.folder==='all'?'Aucun accord enregistré.':'Aucun accord dans ce carnet.';
  $('export-count').textContent=state.checked.size;
  $('export-pdf').disabled=$('move-folder').disabled=!state.checked.size;
  $('share-button').disabled=creatingShare||!visible.length;
  $('select-all').checked=!!visible.length&&state.checked.size===visible.length;
  $('select-all').indeterminate=state.checked.size>0&&state.checked.size<visible.length;
  $('select-all').disabled=!visible.length;
  $('library-grid').innerHTML=visible.map(entry=>cardMarkup(entry)).join('');
}
function cardMarkup(entry,preview=false){
    const {c}=entryAnalysis(entry),symbol=c?chordLabel(c,entry.preference):entry.notes.map(n=>noteName(n,entry.preference)).filter((n,i,a)=>a.indexOf(n)===i).join(' · ');
    const tones=c?c.tones.filter(t=>t.present).map(t=>noteName(t.pc,entry.preference)):[...new Set(entry.notes.map(n=>noteName(n,entry.preference)))];
    const folderCaption=!preview&&state.folder==='all'?(state.folders.find(f=>f.id===entry.folderId)?.name||'Sans dossier'):'';
    const selected=(preview?sharedChecked:state.checked).has(entry.id);
    return `<article class="saved-card ${selected?'is-checked':''} ${preview?'shared-card':''}" data-id="${esc(entry.id)}"><div class="saved-card-header"><h2>${esc(symbol)}</h2><div class="card-tools">${preview?'':`<button class="drag-handle" data-move="${esc(entry.id)}" aria-label="Déplacer ${esc(symbol)}" aria-describedby="reorder-help" title="Glisser pour déplacer · flèches au clavier"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="5" r="1"/><circle cx="16" cy="5" r="1"/><circle cx="8" cy="12" r="1"/><circle cx="16" cy="12" r="1"/><circle cx="8" cy="19" r="1"/><circle cx="16" cy="19" r="1"/></svg></button>`}<label><span class="sr-only">Sélectionner ${esc(symbol)}</span><input type="checkbox" ${preview?'data-shared-select':'data-select'}="${esc(entry.id)}" ${selected?'checked':''}></label></div></div>${preview?`<p class="saved-title-input">${esc(entry.title)}</p>`:`<input class="saved-title-input" aria-label="Nom personnalisé de l’accord" maxlength="80" data-title="${esc(entry.id)}" value="${esc(entry.title)}">`}<div class="card-diagrams">${miniGuitar(entry,c)}</div><details class="saved-details"><summary>${INSTRUMENTS[instrumentId(entry.tuning)].name} · ${esc(entry.tuningId==='custom'?'Personnalisé':TUNINGS.find(t=>t.id===entry.tuningId)?.name||'Personnalisé')}${c?.omitted.length?' · sans 5':''}${folderCaption?`<span class="card-folder"> · ${esc(folderCaption)}</span>`:''}</summary><p class="tuning-caption">${entry.tuning.map((_,s)=>courseName(entry.tuning,s,entry.preference)).join(' – ')}</p><div class="saved-tones">${tones.map(t=>`<span>${esc(t)}</span>`).join('')}</div><p class="saved-midi">${[...entry.notes].sort((a,b)=>a-b).map(n=>noteName(n,entry.preference,false,true)).join(' · ')}${c?'<br>'+esc(c.inversion):''}</p></details><div class="saved-actions"><button class="load-chord" data-${preview?'shared-':''}load="${esc(entry.id)}">Ouvrir <span aria-hidden="true">↗</span></button><button data-${preview?'shared-':''}play="${esc(entry.id)}" aria-label="Écouter ${esc(symbol)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 12 8-12 8V4Z"/></svg></button>${preview?'':`<button data-delete="${esc(entry.id)}" aria-label="Supprimer ${esc(symbol)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/></svg></button>`}</div></article>`;
}
function reorderChord(sourceId,targetId,keyboard=false){
  // Another open tab may have added or edited chords while this card was dragged.
  let saved=state.saved;
  try{
    const raw=localStorage.getItem(STORAGE);
    if(raw){const fresh=readNotebook(JSON.parse(raw));if(fresh.chords.some(e=>e.id===sourceId)&&fresh.chords.some(e=>e.id===targetId)){saved=fresh.chords;state.folders=fresh.folders;}}
  }catch{/* Keep the in-memory collection if storage is unavailable. */}
  const reordered=reorderInFolder(saved,state.folder,sourceId,targetId);
  if(reordered===saved)return;
  state.saved=reordered;
  const stored=persist();renderLibrary();
  if(keyboard)[...$('library-grid').querySelectorAll('[data-move]')].find(el=>el.dataset.move===sourceId)?.focus();
  if(stored)notify('Accord déplacé · '+(filteredChords().findIndex(e=>e.id===sourceId)+1)+' / '+filteredChords().length);
}

let libraryDrag=null,dragFrame=0,suppressClickUntil=0;
function updateDropTarget(){
  const drag=libraryDrag;if(!drag?.active)return;
  const target=document.elementFromPoint(drag.x,drag.y)?.closest('.saved-card');
  const valid=target&&$('library-grid').contains(target)&&target!==drag.card?target:null;
  if(valid===drag.target)return;
  drag.target?.classList.remove('drop-target');
  drag.target=valid;valid?.classList.add('drop-target');
}
function dragAutoScroll(){
  const drag=libraryDrag;if(!drag?.active)return;
  const top=64,bottom=innerHeight-64;
  const delta=drag.y<top?-Math.ceil((top-drag.y)/4):drag.y>bottom?Math.ceil((drag.y-bottom)/4):0;
  if(delta){window.scrollBy(0,Math.max(-18,Math.min(18,delta)));updateDropTarget();}
  dragFrame=requestAnimationFrame(dragAutoScroll);
}
function endLibraryDrag(commit=false){
  const drag=libraryDrag;if(!drag)return;
  libraryDrag=null;cancelAnimationFrame(dragFrame);
  drag.ghost?.remove();drag.card.classList.remove('is-dragging');drag.target?.classList.remove('drop-target');
  document.body.classList.remove('sorting-chords');
  if(drag.card.hasPointerCapture(drag.pointerId))drag.card.releasePointerCapture(drag.pointerId);
  if(drag.active)suppressClickUntil=Date.now()+250;
  if(commit&&drag.active&&drag.target)reorderChord(drag.card.dataset.id,drag.target.dataset.id);
}
$('library-grid').addEventListener('pointerdown',e=>{
  if(e.button!==0||libraryDrag)return;
  const card=e.target.closest('.saved-card');if(!card)return;
  const handle=e.target.closest('[data-move]');
  if(e.pointerType==='touch'&&!handle)return;
  if(!handle&&e.target.closest('button,input,select,a,summary,details'))return;
  const diagram=e.target.closest('.card-diagrams');
  if(diagram&&diagram.scrollWidth>diagram.clientWidth)return;
  const rect=card.getBoundingClientRect();
  libraryDrag={card,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top,rect,active:false,target:null};
  card.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
  const drag=libraryDrag;if(!drag||e.pointerId!==drag.pointerId)return;
  drag.x=e.clientX;drag.y=e.clientY;
  if(!drag.active){
    if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<6)return;
    drag.active=true;drag.ghost=drag.card.cloneNode(true);
    drag.ghost.className='saved-card drag-ghost';drag.ghost.setAttribute('aria-hidden','true');drag.ghost.inert=true;
    drag.ghost.style.width=drag.rect.width+'px';document.body.append(drag.ghost);
    drag.card.classList.add('is-dragging');document.body.classList.add('sorting-chords');
    dragFrame=requestAnimationFrame(dragAutoScroll);
  }
  e.preventDefault();
  drag.ghost.style.transform=`translate(${drag.x-drag.offsetX}px, ${drag.y-drag.offsetY}px)`;
  updateDropTarget();
},{passive:false});
document.addEventListener('pointerup',e=>{if(libraryDrag&&e.pointerId===libraryDrag.pointerId)endLibraryDrag(true);});
document.addEventListener('pointercancel',()=>endLibraryDrag());
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&libraryDrag){e.preventDefault();endLibraryDrag();}});
$('library-grid').addEventListener('lostpointercapture',()=>endLibraryDrag());
window.addEventListener('blur',()=>endLibraryDrag());
$('library-grid').addEventListener('click',e=>{if(Date.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
$('library-grid').addEventListener('keydown',e=>{
  if(e.key==='Escape'&&libraryDrag){e.preventDefault();endLibraryDrag();return;}
  const handle=e.target.closest('[data-move]');if(!handle)return;
  const visible=filteredChords(),index=visible.findIndex(entry=>entry.id===handle.dataset.move);
  const columns=Number($('library-grid').dataset.columns)||1;
  const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns,Home:-index,End:visible.length-1-index};
  if(!(e.key in offsets))return;
  e.preventDefault();
  const to=Math.max(0,Math.min(visible.length-1,index+offsets[e.key]));
  if(to!==index)reorderChord(handle.dataset.move,visible[to].id,true);
});
function loadChord(entry){
  if(instrumentId(entry.tuning)!==instrument())rememberInstrument();
  Object.assign(state,{mode:entry.mode,tuningId:entry.tuningId,tuning:[...entry.tuning],frets:[...entry.frets],pianoNotes:[...entry.notes],preference:entry.preference,allowOmit:entry.allowOmit,chosenKey:entry.chordKey,transpose:0});
  state.range=entry.frets.some(f=>f>12)?'all':0;
  renderTuningOptions();$('accidentals').value=state.preference;$('omit-fifth').checked=state.allowOmit;
  update();location.hash='atelier';revealSelection();notify('Accord ouvert dans l’atelier.');
}
function deleteEntry(id){
  const index=state.saved.findIndex(e=>e.id===id);if(index<0)return;
  pendingDeletion={entry:state.saved[index],index,selected:state.checked.has(id)};
  state.saved.splice(index,1);state.checked.delete(id);const stored=persist();renderLibrary();if(stored)notify('Accord retiré du carnet.',false,true);
}
function undoDelete(){if(!pendingDeletion)return;const {entry,index,selected}=pendingDeletion;state.saved.splice(index,0,entry);if(selected)state.checked.add(entry.id);pendingDeletion=null;persist();renderLibrary();notify('Accord restauré.');}
function folderOptions(){return '<option value="">Sans dossier</option>'+state.folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');}
function renderFolders(){
  if(state.folder!=='all'&&state.folder&&!state.folders.some(f=>f.id===state.folder))state.folder='';
  if(state.saveFolder&&!state.folders.some(f=>f.id===state.saveFolder))state.saveFolder='';
  $('folder-filter').innerHTML=`<option value="all">Tous les accords (${state.saved.length})</option><option value="">Sans dossier (${state.saved.filter(e=>!e.folderId).length})</option>`+state.folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)} (${state.saved.filter(e=>e.folderId===f.id).length})</option>`).join('');
  $('folder-filter').value=state.folder;
  $('save-folder').innerHTML=folderOptions();$('save-folder').value=state.saveFolder;
  $('move-folder').innerHTML='<option value="_choose">Déplacer vers…</option>'+folderOptions();$('move-folder').value='_choose';
  $('rename-folder').hidden=$('delete-folder').hidden=state.folder==='all'||!state.folder;
}
function editFolder(rename=false){
  folderEdit=rename?state.folder:null;
  $(rename?'notebook-form-slot':'bookshelf-form-slot').append($('folder-form'));
  $('folder-form').hidden=false;$('folder-error').textContent='';
  $('folder-name').value=rename?state.folders.find(f=>f.id===folderEdit)?.name||'':'';
  $('folder-name').focus();
}
function commitFolder(e){
  e.preventDefault();const name=folderName($('folder-name').value);
  if(!name){$('folder-error').textContent='Indiquez un nom de carnet.';return;}
  if(state.folders.some(f=>f.id!==folderEdit&&f.name.toLocaleLowerCase('fr')===name.toLocaleLowerCase('fr'))){$('folder-error').textContent='Un carnet porte déjà ce nom.';return;}
  if(!folderEdit&&state.folders.length>=100){$('folder-error').textContent='La bibliothèque contient déjà 100 carnets.';return;}
  let created=null;
  if(folderEdit){const folder=state.folders.find(f=>f.id===folderEdit);if(!folder){$('folder-error').textContent='Ce carnet a été supprimé dans un autre onglet.';return;}folder.name=name;}
  else{created=crypto.randomUUID();state.folders.push({id:created,name});state.saveFolder=created;}
  const stored=persist();$('folder-form').hidden=true;renderLibrary();if(stored)notify(folderEdit?'Carnet renommé.':'Carnet créé.');
  if(created)[...$('bookshelf-grid').querySelectorAll('a')].find(a=>a.getAttribute('href')===notebookHref(created))?.focus();
  else $('rename-folder').focus();
}
function cancelFolderEdit(){$('folder-form').hidden=true;$(folderEdit?'rename-folder':'new-folder').focus();}
function removeFolder(){
  const folder=state.folders.find(f=>f.id===state.folder);if(!folder)return;
  if(!confirm(`Supprimer le carnet « ${folder.name} » ? Ses accords seront conservés dans « Sans dossier ».`))return;
  state.folders=state.folders.filter(f=>f.id!==folder.id);
  state.saved.forEach(e=>{if(e.folderId===folder.id)e.folderId=null;});
  if(pendingDeletion?.entry.folderId===folder.id)pendingDeletion.entry.folderId=null;
  state.folder='';state.saveFolder='';state.checked.clear();$('folder-form').hidden=true;
  const stored=persist();location.hash='#carnet';if(stored)notify('Carnet supprimé. Ses accords sont dans « Sans dossier ».');
}
function moveSelection(target){
  if(target==='_choose'||(target&&!state.folders.some(f=>f.id===target)))return;
  const count=state.checked.size;
  state.saved.forEach(e=>{if(state.checked.has(e.id))e.folderId=target||null;});
  const stored=persist();renderLibrary();if(stored)notify(count+' accord'+(count>1?'s déplacés.':' déplacé.'));
}
async function shareSelection(){
  if(creatingShare)return;
  creatingShare=true;$('share-button').disabled=true;
  try{
    const title=state.folders.find(f=>f.id===state.folder)?.name||'';
    const visible=filteredChords(),selected=visible.filter(e=>state.checked.has(e.id));
    const pendingURL=createShareURL(location.href,selected.length?selected:visible,title);
    // Start the clipboard request inside the click, before async compression
    // finishes, so browsers requiring transient user activation can accept it.
    let copying=null;
    if(navigator.clipboard?.write&&typeof ClipboardItem==='function'){
      const text=pendingURL.then(url=>new Blob([url],{type:'text/plain'}));text.catch(()=>{});
      try{copying=navigator.clipboard.write([new ClipboardItem({'text/plain':text})]).then(()=>true,()=>false);}catch{/* Try writeText below. */}
    }
    $('share-url').value=await pendingURL;
    // Plain text also covers clipboard integrations that do not handle
    // promised ClipboardItem data. The initial write remains a Safari fallback.
    await copyShare(copying?await copying:false);
  }catch(e){notify(e.message,true);}
  finally{creatingShare=false;$('share-button').disabled=!filteredChords().length;}
}
async function copyShare(fallbackCopied=false){
  let copied=fallbackCopied===true;
  try{await navigator.clipboard.writeText($('share-url').value);copied=true;}catch{/* Keep a confirmed ClipboardItem copy if user activation has expired. */}
  if(copied){$('share-result').hidden=true;notify('Lien copié.');}
  else{$('share-result').hidden=false;$('share-url').focus();$('share-url').select();notify('Sélectionnez le lien, puis copiez-le avec Ctrl+C ou le menu de votre appareil.');}
}
async function openShared(book){
  const hash=location.hash;
  $('collection-back').hidden=!book;
  $('shared-pdf').disabled=true;
  if(!book&&sharedHash===hash&&shared){renderShared();return;}
  const request=++sharedRequest;
  sharedHash=hash;shared=null;sharedChecked.clear();
  $('shared-error').hidden=true;$('shared-controls').hidden=true;$('shared-grid').innerHTML='';$('shared-title').textContent='Accords partagés';
  try{const incoming=book?openCollection(book,state.preference):await readShare(hash);if(request!==sharedRequest||location.hash!==hash)return;shared=incoming;sharedChecked=new Set(shared.chords.map(e=>e.id));}
  catch(e){if(request!==sharedRequest||location.hash!==hash)return;$('shared-error').textContent=e.message;}
  $('shared-folder').innerHTML=folderOptions()+'<option value="_new">Nouveau carnet…</option>';
  const existing=shared?.title&&state.folders.find(f=>f.name.toLocaleLowerCase('fr')===shared.title.toLocaleLowerCase('fr'));
  $('shared-folder').value=existing?existing.id:shared?.title?'_new':'';
  $('shared-folder-name').value=shared?.title||'';updateSharedFolder();renderShared();
}
function updateSharedFolder(){$('shared-folder-name').hidden=$('shared-folder').value!=='_new';}
function renderShared(){
  $('shared-error').hidden=!!shared;$('shared-controls').hidden=!shared;
  $('shared-title').textContent=shared?.title||'Accords partagés';
  $('shared-grid').innerHTML=shared?shared.chords.map(e=>cardMarkup(e,true)).join(''):'';
  $('shared-count').textContent=sharedChecked.size+' / '+(shared?.chords.length||0)+' sélectionnés';
  $('shared-pdf').disabled=$('import-shared').disabled=!sharedChecked.size;
  $('shared-pdf').textContent='PDF '+sharedChecked.size;
  $('shared-select-all').checked=!!shared&&sharedChecked.size===shared.chords.length;
  $('shared-select-all').indeterminate=!!sharedChecked.size&&sharedChecked.size<shared.chords.length;
}
function importShared(){
  if(!shared||!sharedChecked.size)return;
  try{
    let target=$('shared-folder').value,newFolder=null;
    if(target==='_new'){
      const name=folderName($('shared-folder-name').value);if(!name)throw Error('Indiquez le nom du nouveau carnet.');
      const existing=state.folders.find(f=>f.name.toLocaleLowerCase('fr')===name.toLocaleLowerCase('fr'));
      if(existing)target=existing.id;
      else{if(state.folders.length>=100)throw Error('La bibliothèque contient déjà 100 carnets.');newFolder={id:crypto.randomUUID(),name};target=newFolder.id;}
    }else if(target&&!state.folders.some(f=>f.id===target))throw Error('Ce carnet n’existe plus. Choisissez un autre carnet.');
    const signatures=new Set(state.saved.filter(e=>(e.folderId||'')===target).map(chordSignature));
    const incoming=shared.chords.filter(e=>sharedChecked.has(e.id)).filter(e=>{const key=chordSignature(e);if(signatures.has(key))return false;signatures.add(key);return true;}).map(e=>({...e,id:crypto.randomUUID(),folderId:target||null,createdAt:new Date().toISOString()}));
    if(state.saved.length+incoming.length>500)throw Error('Le carnet ne peut pas dépasser 500 accords.');
    if(!incoming.length){notify('Ces accords sont déjà dans ce carnet.');return;}
    if(newFolder)state.folders.push(newFolder);
    state.saved.unshift(...incoming);state.folder=target;state.saveFolder=target;state.checked=new Set(incoming.map(e=>e.id));
    const stored=persist();location.hash=notebookHref(target);
    if(stored)notify(incoming.length+' accord'+(incoming.length>1?'s ajoutés au carnet.':' ajouté au carnet.'));
  }catch(e){notify(e.message,true);}
}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function exportPDF(chords,checked,grid){try{const entries=chords.filter(e=>checked.has(e.id));if(!entries.length)return;const columns=Number($(grid).dataset.columns)||preferredColumns;download(new Blob([createChordPDF(entries,{columns})],{type:'application/pdf'}),'ChordsMaster-carnet.pdf');notify('Votre fiche PDF est prête.');}catch(error){console.error(error);notify('Le PDF n’a pas pu être généré. Votre carnet reste disponible.',true);}}
async function importJSON(file){
  if(!file)return;
  try{
    if(file.size>2_000_000)throw Error('Fichier trop volumineux (2 Mo maximum).');
    const incoming=readNotebook(JSON.parse(await file.text())),merged=mergeNotebook(currentNotebook(),incoming);
    state.saved=merged.chords;state.folders=merged.folders;state.folder='all';state.checked=new Set(merged.added.map(e=>e.id));
    const stored=persist();renderLibrary();if(stored)notify(merged.added.length+' accord'+(merged.added.length>1?'s importés.':' importé.'));
  }catch(e){notify(e.message||'Impossible de lire cette sauvegarde.',true);}finally{$('import-file').value='';}
}
function notebookAt(hash){
  if(hash===notebookHref('all'))return 'all';
  if(hash===notebookHref(''))return '';
  return state.folders.find(f=>notebookHref(f.id)===hash)?.id??null;
}
function navigate(){
  closePicker();
  let hash=location.hash;
  const library=hash==='#carnet'||hash.startsWith('#carnet/'),sharing=isSharedLocation();
  const shelf=hash==='#cahiers',book=collections.find(b=>b.hash===hash);
  if(shelf)renderCollections(currentRoute==='#atelier'||!currentRoute?instrument():shelfInstrument);
  if(book)shelfInstrument=book.instrument;
  const folder=library?notebookAt(hash):null;
  if(library&&folder===null&&hash!=='#carnet'){hash='#carnet';history.replaceState(null,'',hash);}
  const changed=currentRoute!==hash,focusPage=changed&&currentRoute!==null;
  currentRoute=hash;
  if(changed){$('folder-form').hidden=true;$('share-result').hidden=true;}
  if(folder!==null){
    if(state.folder!==folder)state.checked.clear();
    state.folder=folder;
    if(folder!=='all')state.saveFolder=folder;
  }
  $('collections-page').hidden=!shelf;
  $('atelier-page').hidden=library||sharing||shelf||!!book;
  $('carnet-page').hidden=!library;
  $('partage-page').hidden=!sharing&&!book;
  $('bookshelf-view').hidden=folder!==null;$('notebook-view').hidden=folder===null;
  document.querySelectorAll('[data-page]').forEach(a=>{
    const active=!sharing&&a.dataset.page===(library?'carnet':shelf||book?'cahiers':'atelier');
    a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  renderLibrary();
  if(!$('atelier-page').hidden){revealSelection();revealPosition();}
  if(sharing||book)openShared(book);
  if(focusPage&&(shelf||book||hash==='#atelier')){
    window.scrollTo(0,0);
    if(shelf||book)$(shelf?'collections-title':'shared-title').focus({preventScroll:true});
  }
  if(focusPage&&library){window.scrollTo(0,0);$(folder===null?'bookshelf-title':'notebook-title').focus({preventScroll:true});}
}

renderTuningOptions();
$('tuning-select').addEventListener('change',changeTuning);
$('custom-strings').addEventListener('change',e=>{if(e.target.dataset.customString!==undefined){state.tuning[Number(e.target.dataset.customString)]=Number(e.target.value);state.transpose=0;state.chosenKey=null;update();}});
$('fret-range').addEventListener('change',e=>{state.range=e.target.value;showEntireNeck=state.range==='all';renderGuitar();});
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>selectTab(b.dataset.mode)));
document.querySelector('[role="tablist"]').addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  const tabs=[...document.querySelectorAll('[data-mode]')];
  const index=tabs.findIndex(t=>t.dataset.mode===activeTab());
  selectTab(tabs[(index+tabs.length+(e.key==='ArrowRight'?1:-1))%tabs.length].dataset.mode);
  $(activeTab()+'-tab').focus();
});
$('fretboard').addEventListener('click',e=>{
  const cell=e.target.closest('[data-string]'),mute=e.target.closest('[data-mute]');
  if(cell){const s=Number(cell.dataset.string),f=Number(cell.dataset.fret);state.frets[s]=state.frets[s]===f?null:f;}
  else if(mute)state.frets[Number(mute.dataset.mute)]=null;
  else return;
  state.transpose=0;state.chosenKey=null;update();
});
$('fretboard').addEventListener('keydown',e=>{const b=e.target.closest('[data-string]');if(!b||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();let s=Number(b.dataset.string),f=Number(b.dataset.fret);if(e.key==='ArrowLeft'||e.key==='ArrowRight'){const visible=[0,...Array.from({length:state.range==='all'?24:12},(_,i)=>i+1+(state.range==='all'?0:Number(state.range)))];const next=visible.indexOf(f)+(e.key==='ArrowRight'?1:-1);f=visible[Math.max(0,Math.min(visible.length-1,next))];}else s=Math.max(0,Math.min(state.tuning.length-1,s+(e.key==='ArrowUp'?1:-1)));$('fretboard').querySelector(`[data-string="${s}"][data-fret="${f}"]`)?.focus();});
$('piano').addEventListener('click',e=>{
  const key=e.target.closest('[data-midi]');if(!key)return;
  if(state.mode==='guitar')chooseMode('piano');
  const midi=Number(key.dataset.midi),index=state.pianoNotes.indexOf(midi);
  if(index>=0)state.pianoNotes.splice(index,1);
  else if(state.pianoNotes.length<6)state.pianoNotes.push(midi);
  else{notify('Six notes sont déjà sélectionnées. Retirez-en une pour en choisir une autre.',true);return;}
  state.transpose=0;state.chosenKey=null;update();
});
$('piano').addEventListener('keydown',e=>{const b=e.target.closest('[data-midi]');if(!b||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();$('piano').querySelector(`[data-midi="${Number(b.dataset.midi)+(e.key==='ArrowRight'?1:-1)}"]`)?.focus();});
$('show-notes').addEventListener('change',e=>{state.showNotes=e.target.checked;renderGuitar();});
$('piano-labels').addEventListener('change',e=>{state.pianoLabels=e.target.checked;renderPiano();});
$('clear-button').addEventListener('click',()=>{state.frets=Array(state.tuning.length).fill(null);state.pianoNotes=[];state.transpose=0;state.chosenKey=null;update();});
$('chord-alternative').addEventListener('change',e=>{state.chosenKey=e.target.value;update();});
$('notation').addEventListener('change',e=>{state.french=e.target.value==='fr';update();});
$('accidentals').addEventListener('change',e=>{state.preference=e.target.value;renderTuningOptions();update();});
$('omit-fifth').addEventListener('change',e=>{state.allowOmit=e.target.checked;update();});
$('transpose-down').addEventListener('click',()=>transpose(-1));$('transpose-up').addEventListener('click',()=>transpose(1));
$('play-button').addEventListener('click',()=>playChord());$('save-button').addEventListener('click',saveChord);
$('guide-button').addEventListener('click',()=>$('guide-dialog').showModal());$('close-guide').addEventListener('click',()=>$('guide-dialog').close());
$('guide-dialog').addEventListener('click',e=>{if(e.target===$('guide-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
$('library-grid').addEventListener('change',e=>{
  if(e.target.dataset.select){const id=e.target.dataset.select;e.target.checked?state.checked.add(id):state.checked.delete(id);renderLibrary();}
  else if(e.target.dataset.title){const entry=state.saved.find(item=>item.id===e.target.dataset.title);if(entry){entry.title=e.target.value.trim()||'Mon accord';persist();}}
});
$('library-grid').addEventListener('input',e=>{
  if(!e.target.dataset.title)return;
  const entry=state.saved.find(item=>item.id===e.target.dataset.title);
  if(entry){entry.title=e.target.value.slice(0,80)||'Mon accord';persist();}
});
$('library-grid').addEventListener('click',e=>{const load=e.target.closest('[data-load]'),play=e.target.closest('[data-play]'),del=e.target.closest('[data-delete]');if(load)loadChord(state.saved.find(s=>s.id===load.dataset.load));else if(play)playChord(state.saved.find(s=>s.id===play.dataset.play).notes);else if(del)deleteEntry(del.dataset.delete);});
$('select-all').addEventListener('change',e=>{state.checked=e.target.checked?new Set(filteredChords().map(s=>s.id)):new Set();renderLibrary();});
$('folder-filter').addEventListener('change',e=>{location.hash=notebookHref(e.target.value);});
$('save-folder').addEventListener('change',e=>{state.saveFolder=e.target.value;});
$('new-folder').addEventListener('click',()=>editFolder());$('rename-folder').addEventListener('click',()=>editFolder(true));
$('folder-form').addEventListener('submit',commitFolder);$('cancel-folder').addEventListener('click',cancelFolderEdit);
$('folder-name').addEventListener('keydown',e=>{if(e.key==='Escape')cancelFolderEdit();});
$('delete-folder').addEventListener('click',removeFolder);$('move-folder').addEventListener('change',e=>moveSelection(e.target.value));
$('share-button').addEventListener('click',shareSelection);$('copy-share').addEventListener('click',copyShare);$('close-share').addEventListener('click',()=>{$('share-result').hidden=true;$('share-button').focus();});
$('shared-folder').addEventListener('change',updateSharedFolder);$('import-shared').addEventListener('click',importShared);
$('shared-select-all').addEventListener('change',e=>{sharedChecked=e.target.checked?new Set(shared.chords.map(e=>e.id)):new Set();renderShared();});
$('shared-grid').addEventListener('change',e=>{const id=e.target.dataset.sharedSelect;if(id){e.target.checked?sharedChecked.add(id):sharedChecked.delete(id);renderShared();}});
$('shared-grid').addEventListener('click',e=>{const load=e.target.closest('[data-shared-load]'),play=e.target.closest('[data-shared-play]');if(load)loadChord(shared.chords.find(s=>s.id===load.dataset.sharedLoad));else if(play)playChord(shared.chords.find(s=>s.id===play.dataset.sharedPlay).notes);});
$('export-pdf').addEventListener('click',()=>exportPDF(state.saved,state.checked,'library-grid'));
$('shared-pdf').addEventListener('click',()=>exportPDF(shared.chords,sharedChecked,'shared-grid'));
$('backup-button').addEventListener('click',()=>download(new Blob([JSON.stringify({...currentNotebook(),exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}),'ChordsMaster-sauvegarde.json'));
$('import-button').addEventListener('click',()=>$('import-file').click());$('import-file').addEventListener('change',e=>importJSON(e.target.files[0]));
window.addEventListener('hashchange',navigate);
window.addEventListener('resize',()=>{if(!$('atelier-page').hidden){revealSelection();revealPosition();}});
window.addEventListener('storage',e=>{if(e.key!==STORAGE)return;endLibraryDrag();readStorage();if(isSharedLocation())sharedHash='';navigate();});
readStorage();update();navigate();
