import { INSTRUMENTS, TUNINGS, analyze, guitarNotes, noteName } from './music.js?v=instruments';

// Order follows the seven spreads of the supplied Guitar Pratique booklet.
// One digit per string, low E first. x = muted, a = 10. Hollow optional
// dots are left out where they would add a doubled bass or require a stretch.
const guitarShapes = {
  0: [
    '332010 335553 8aa988 m:335543',
    'm:8aa888 7:x32310 7:335353 7:8a8988',
    'm7:335343 m7:8a8888 maj7:332000 maj7:335453',
    'm(maj7):335443 6:x3221x m6:x3x243 add9:x32030',
    'madd9:x31033 sus2:x30013 sus4:x33013 7sus4:x3331x',
    'dim7:2x1212 dim7:x34242 aug:x3211x 7♯5:x3x354',
    '7(♭5):2x2312 m7♭5:x3434x 9:x32333 m9:x31333',
    '7(♯9):x3234x 7(♭9):x32323 maj9:x32430 6/9:x32233',
    '9sus4:x33331 m7(add11):x3x341 7(add13):335355 7(♭13):335354'
  ],
  2: [
    'x00232 m:x00231 m:557765 7:x00212',
    '7:557575 m7:x00211 m7:557565 maj7:x00222',
    'm(maj7):x00221 6:x00202 6:x5420x m6:x00201',
    'm6:x5x465 add9:x54230 madd9:x03230 sus2:x00230',
    'sus4:x00233 7sus4:x00213 dim7:xx0101 dim7:x23131',
    'aug:xx0332 7♯5:x5x576 7(♭5):4x453x m7♭5:xx0111',
    '9:200210 9:x54555 m9:x5355x 7(♯9):x5456x',
    '7(♭9):x54545 maj9:x5465x 6/9:x54455 6/9:x54200',
    '9sus4:x50553 m7(add11):x5x563 7(add13):557577 7(♭13):557576'
  ],
  4: [
    '022100 076454 m:022000 m:022453',
    'm:779987 7:022130 7:022434 7:779797',
    'm7:022030 m7:779787 maj7:021100 maj7:076444',
    'm(maj7):021000 6:022120 m6:022020 add9:024100',
    'madd9:024000 sus2:022452 sus4:022200 7sus4:022230',
    'dim7:012020 dim7:0x2323 aug:032110 7♯5:0x0110',
    '7(♭5):012130 m7♭5:0x2333 9:022132 m9:022032',
    '7(♯9):022133 7(♭9):022131 maj9:021102 6/9:076677',
    '9sus4:020202 m9:024030 13:020122 9(♭13):020112'
  ],
  5: [
    '133211 m:133111 m:88aa98 7:131211',
    '7:88a8a8 m7:131111 m7:88a898 maj7:13221x',
    'maj7:x33210 maj7:5x355x m(maj7):x33554 6:1x021x',
    '6:133231 m6:1x0111 m6:133131 add9:1x3213',
    'madd9:133113 sus2:1x3011 sus4:133311 7sus4:131311',
    'dim7:120101 dim7:123131 aug:143221 7♯5:1x1221',
    '7(♭5):1212x1 m7♭5:12110x 9:131243 m9:131143',
    '7(♯9):1x3244 7(♭9):1x3242 maj9:132213 6/9:x87788',
    '9sus4:131313 m7(add11):x8x896 13:1x1233 9(♭13):1x1223'
  ],
  7: [
    '320003 355433 m:355333 m:xx0786',
    '7:320001 7:353433 m7:353333 maj7:3x0432',
    'maj7:354433 m(maj7):354333 6:320000 6:3x2430',
    'm6:310030 m6:3x2330 add9:355435 madd9:355335',
    'sus2:3x0233 sus4:3x0013 7sus4:330011 dim7:3x232x',
    'dim7:x45353 aug:3x5443 7♯5:3x3443 7(♭5):3x342x',
    'm7♭5:3x332x 9:353435 9:32320x m9:353335',
    '7(♯9):xx5466 7(♭9):353434 maj9:354435 6/9:322233',
    '9sus4:3x321x m7(add11):3x331x 13:3x3455 9(♭13):3x3445'
  ],
  9: [
    '002220 002225 577655 m:002210',
    'm:577555 7:002020 7:002223 7:575655',
    'm7:002010 m7:002213 m7:575555 maj7:002120',
    'maj7:002224 m(maj7):002110 6:002222 m6:002212',
    'add9:002420 madd9:002410 sus2:002200 sus4:002230',
    '7sus4:002030 dim7:x01212 aug:x03221 7♯5:x03021',
    '7(♭5):x0102x m7♭5:x0101x 9:x05420 m9:005500',
    '7(♯9):007688 7(♭9):007686 maj9:5x6657 6/9:544455',
    '9sus4:5x543x m7(add11):5x553x 13:5x5677 9(♭13):5x5667'
  ],
  11: [
    '224442 799877 m:224432 m:799777',
    '7:x21202 7:224242 7:797877 m7:224232',
    'm7:797777 maj7:224342 maj7:79887x m(maj7):224332',
    '6:22110x m6:x2x132 m6:799797 add9:xx9879',
    'madd9:xx9779 sus2:224422 sus4:224452 7sus4:224252',
    'dim7:x23131 dim7:7x676x aug:x25443 7♯5:x2x243',
    '7(♭5):x2324x m7♭5:x2323x 9:x21222 m9:x2022x',
    '7(♯9):x2123x 7(♭9):x21212 maj9:x2132x 6/9:x21122',
    '9sus4:x2x220 m7(add11):x20230 13:7x7899 9(♭13):7x7889'
  ]
};

// Natural tuning, courses 5 to 1. Basic positions from
// https://lalatone.com/es/acordes-charango/ and
// https://guitarsocialclub.com/en/blog/tuning/charango-tuning/
// Other positions calculated from chord tones, favouring open strings,
// short spans and barrés. Each row runs through the same twelve qualities.
const qualities=['','m','7','m7','maj7','6','m6','sus2','sus4','dim','aug','m7♭5'];
const charangoShapes=[
  '00030 03333 00010 33333 00020 00000 00565 02333 00131 53232 10030 33232',
  '11141 11040 11121 11020 11131 11111 11010 13444 11242 04040 21101 01020',
  '22202 22101 22232 55555 22242 22222 22121 22000 02303 75454 32252 12131',
  '03313 33212 33343 66666 33353 33333 33232 33111 13414 23202 03323 23242',
  '14020 04020 12020 02020 13020 11020 01020 44222 44000 04010 10030 02010',
  '20101 10131 23131 13131 20001 55555 12131 00131 30111 a8787 21101 13121',
  '31212 21202 31210 21002 31112 66666 23242 11242 41222 20202 32252 20002',
  '02323 02313 02123 02111 02222 02020 02010 02303 02333 01313 03323 01111',
  '53434 88767 56464 43224 03334 13131 13121 13414 13444 42424 10030 12222',
  '21000 20000 01000 00000 11000 21002 20002 44000 22000 53505 21101 00565',
  '32111 31111 12111 11111 22111 02111 01111 30111 33111 34040 32252 11010',
  '43222 42222 23222 22222 33222 43224 12222 41222 44222 42121 03323 22121'
];

// G C E A, from string 4 to string 1. The same frets work with low G.
// https://musescore.com/articles/api/media/file/ukulele-chord-chart-musescore.pdf
// https://ukutabs.com/files/ukutabs-chord-diagrams-A4-booklet-standard-GCEA-full.pdf
const ukeQualities=['','m','7','m7','maj7','6','m6','sus2','sus4','add9','dim7','m7♭5'];
const ukeShapes=[
  '0003 0333 0001 3333 0002 0000 2333 0233 0013 0203 2323 3323',
  '1114 1104 1112 1102 1113 1111 1101 1344 1124 1314 0101 0102',
  '2220 2210 2223 2213 2224 2222 2212 2200 0230 2425 1212 1213',
  '0331 3321 3334 3324 3335 3333 3323 3311 1341 0311 2323 2324',
  '4442 0432 1202 0202 1302 4444 0102 4422 4400 1422 0101 0201',
  '2010 1013 2313 1313 2413 2213 1213 0013 3011 0010 1212 1312',
  '3121 2120 3424 2424 3524 3324 2324 1124 4122 1121 2323 2423',
  '0232 0231 0212 0211 0222 0202 0201 0230 0233 0252 0101 0111',
  '5343 4342 1323 1322 1333 1313 4546 1341 1344 3343 1212 1222',
  '2100 2000 0100 0000 1100 2424 2423 2402 2200 2102 2323 2333',
  '3211 3111 1211 1111 3210 0211 0111 3011 3311 3213 0101 1101',
  '4322 4222 2322 2222 4321 1322 1222 4122 4422 4324 1212 2212'
];

export const collections=[
  ...Object.keys(guitarShapes).map(root=>({instrument:'guitar',root:Number(root),count:36})),
  ...ukeShapes.map((_,root)=>({instrument:'ukulele',root,count:ukeQualities.length})),
  ...charangoShapes.map((_,root)=>({instrument:'charango',root,count:qualities.length}))
].map(book=>({...book,hash:'#cahiers/'+book.instrument+'/'+book.root}));

export function bookPositions(instrument,root){
  if(instrument==='guitar'&&!guitarShapes[root])return [];
  const [rows,types]=instrument==='ukulele'?[ukeShapes,ukeQualities]:[charangoShapes,qualities];
  const shapes=instrument==='guitar'?guitarShapes[root].join(' ').split(' '):
    rows[root].split(' ').map((shape,i)=>types[i]+':'+shape);
  return shapes.map(shape=>{
    const [digits,suffix='']=shape.split(':').reverse();
    return {suffix,frets:Array.from(digits,d=>d==='x'?null:parseInt(d,16))};
  });
}

export function openCollection(book,preference='sharp'){
  const {instrument,root}=book;
  const tuningId=INSTRUMENTS[instrument].tuning;
  const tuning=TUNINGS.find(t=>t.id===tuningId).notes;
  const name=noteName(root,preference,true);
  const title=INSTRUMENTS[instrument].name+' · '+name;
  const chords=bookPositions(instrument,root).map(({suffix,frets},i)=>{
    const notes=guitarNotes(frets,tuning);
    const chord=analyze(notes,preference).candidates.find(c=>c.root===root&&c.suffix===suffix);
    // The printed Em11 has F♯ but no A. Keep the actual voicing and label.
    const caption=instrument==='guitar'&&root===4&&i===33?'Mi mineur 9 · noté Em11 sur la photo':name+' '+chord.title;
    return {id:book.hash+'-'+i,title:caption,mode:'guitar',tuningId,tuning,frets,notes,preference,
      chordKey:chord.key,allowOmit:true};
  });
  return {title,chords};
}
