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

// Keep the familiar book shape where possible. For other tunings or chords,
// search a four-fret window and require every requested pitch class.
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
  const frets=Array(tuning.length).fill(null);
  for(let start=1;start<=12;start++){
    const choices=tuning.map(n=>[0,start,start+1,start+2,start+3].filter(f=>wanted.has(mod(n+f))));
    function visit(s,used){
      if(used+tuning.length-s<wanted.size)return;
      if(s===tuning.length){
        if(!exact(frets))return;
        const pressed=frets.filter(f=>f>0);
        const high=Math.max(0,...pressed),span=high-Math.min(high,...pressed);
        const gap=frets.slice(frets.findIndex(f=>f!==null),frets.findLastIndex(f=>f!==null)+1).includes(null);
        const inverted=mod(Math.min(...guitarNotes(frets,tuning)))!==root;
        const cost=high*2+span*2+pressed.length+(tuning.length-used)*5+(gap?8:0)+(inverted?4:0);
        if(cost<score){score=cost;best=[...frets];}
        return;
      }
      for(const f of choices[s]){frets[s]=f;visit(s+1,used+1);}
      frets[s]=null;visit(s+1,used);
    }
    visit(0,0);
    if(best&&start*2>score)break;
  }
  return best;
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
