import { CHORDS, FLATS, SHARPS, mod, noteName, guitarNotes, instrumentId } from './music.js?v=instruments';
import { bookPositions } from './collections.js?v=ukulele';

export const shortcuts=['','m','7','m7','maj7','add9','6','m6','sus2','sus4','dim7','m7♭5'];
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s()]/g,'').replaceAll('♯','#').replaceAll('♭','b');
const catalog=SHARPS.flatMap((_,root)=>CHORDS.map(chord=>{
  const names=[SHARPS[root],FLATS[root],noteName(root,'sharp',true),noteName(root,'flat',true)];
  const aliases=names.flatMap(name=>[name+chord.suffix,name+chord.title]).map(normalize);
  return {root,chord,aliases};
}));

export function searchChords(query){
  const text=normalize(query.trim().replace(/^([A-Ga-g][#b♯♭]?)M(?=7|9|11|13)/,'$1maj'));
  if(!text)return [];
  const matches=catalog.filter(c=>c.aliases.some(alias=>alias.startsWith(text)));
  const score=c=>{
    if(c.aliases.includes(text))return -1;
    const rootMatch=[SHARPS[c.root],FLATS[c.root],noteName(c.root,'sharp',true),noteName(c.root,'flat',true)]
      .some(name=>text.startsWith(normalize(name)));
    const index=shortcuts.indexOf(c.chord.suffix);
    return (rootMatch?0:200)+(index<0?100:index);
  };
  return matches.sort((a,b)=>score(a)-score(b)||a.root-b.root);
}

// Enumerate exact pitch sets, including open strings, within a four-fret reach.
// The visitor gets a reused buffer and copies only the shapes it keeps.
function visitShapes(wanted,tuning,lastStart,visit){
  const mask=[...wanted].reduce((bits,pc)=>bits|(1<<pc),0);
  const frets=Array(tuning.length).fill(null);
  for(let start=1;start<=lastStart;start++){
    const choices=tuning.map(n=>[0,start,start+1,start+2,start+3]
      .filter(f=>f<=24&&wanted.has(mod(n+f))));
    function walk(s,used,bits){
      if(used+tuning.length-s<wanted.size)return;
      if(s===tuning.length){
        if(bits!==mask)return;
        const pressed=frets.filter(f=>f>0);
        const high=Math.max(0,...pressed),low=Math.min(high,...pressed);
        // Only visit each shape in its earliest possible window.
        if(start!==Math.max(1,high-3))return;
        const gap=frets.slice(frets.findIndex(f=>f!==null),frets.findLastIndex(f=>f!==null)+1).includes(null);
        const bass=mod(Math.min(...guitarNotes(frets,tuning)));
        visit(frets,{low,high,span:high-low,pressed:pressed.length,muted:tuning.length-used,gap,bass});
        return;
      }
      for(const f of choices[s]){
        frets[s]=f;
        walk(s+1,used+1,bits|(1<<mod(tuning[s]+f)));
      }
      frets[s]=null;walk(s+1,used,bits);
    }
    walk(0,0,0);
  }
}

function shapeFor(root,suffix,intervals,tuning){
  const wanted=new Set(intervals.map(i=>mod(root+i)));
  if(wanted.size>tuning.length)return null;
  const exact=frets=>{
    const pcs=new Set(guitarNotes(frets,tuning).map(mod));
    return pcs.size===wanted.size&&[...pcs].every(n=>wanted.has(n));
  };
  const printed=bookPositions(instrumentId(tuning),root).find(p=>p.suffix===suffix&&exact(p.frets));
  if(printed)return printed.frets;
  let best=null,score=Infinity;
  visitShapes(wanted,tuning,12,(frets,{high,span,pressed,muted,gap,bass})=>{
    const cost=high*2+span*2+pressed+muted*5+(gap?8:0)+(bass!==root?4:0);
    if(cost<score){score=cost;best=[...frets];}
  });
  return best;
}

// A barre can cross higher frets but not open strings or lower notes.
function fingersNeeded(frets){
  let fingers=0;
  for(const [s,f] of frets.entries()){
    if(!f)continue;
    fingers++;
    for(let i=s-1;i>=0&&frets[i]>=f;i--){
      if(frets[i]===f){fingers--;break;}
    }
  }
  return fingers;
}

export function chordPositions(current,tuning,inversions=false){
  const notes=guitarNotes(current,tuning);
  const wanted=new Set(notes.map(mod)),bass=mod(Math.min(...notes));
  const candidates=[];
  visitShapes(wanted,tuning,21,(frets,shape)=>{
    if((!inversions&&shape.bass!==bass)||shape.gap)return;
    const fingers=fingersNeeded(frets);
    if(fingers>4)return;
    const opens=tuning.length-shape.muted-shape.pressed;
    const score=shape.muted*5+shape.span*2+fingers+Math.max(0,shape.high-5)*opens+Math.max(0,shape.low-12);
    candidates.push({frets:[...frets],low:shape.low,high:shape.high,score});
  });
  // Keep the original, even when it is a manually entered wide stretch.
  const pressed=current.filter(f=>f>0);
  const selected=[{frets:[...current],low:pressed.length?Math.min(...pressed):0,high:Math.max(0,...pressed)}];
  candidates.sort((a,b)=>a.score-b.score||a.low-b.low);
  for(const candidate of candidates){
    // Neighbouring anchors can still be distinct, e.g. open Cmaj7 and x35453.
    if(selected.some(p=>p.low===candidate.low||
      (Math.abs(p.low-candidate.low)<2&&Math.abs(p.high-candidate.high)<2)||
      p.frets.filter((f,s)=>f!==candidate.frets[s]).length<2))continue;
    selected.push(candidate);
    if(selected.length===6)break;
  }
  return selected.sort((a,b)=>a.low-b.low).map(p=>p.frets);
}

export function lookupChord(root,suffix,{mode,tuning,allowOmit}){
  const formula=CHORDS.find(c=>c.suffix===suffix);
  if(!formula)return null;
  const {intervals,degrees}=formula;
  const key=root+':'+suffix+':';
  if(mode==='piano'){
    const pianoNotes=intervals.map((n,i)=>48+root+n+(parseInt(degrees[i].replace(/[♯♭]/g,''),10)>7?12:0));
    return {pianoNotes,chosenKey:key+'full'};
  }
  let frets=shapeFor(root,suffix,intervals,tuning);
  if(frets)return {frets,chosenKey:key+'full'};
  if(!allowOmit||intervals.length<4||!intervals.includes(7))return null;
  frets=shapeFor(root,suffix,intervals.filter(n=>n!==7),tuning);
  return frets?{frets,chosenKey:key+'no5'}:null;
}
