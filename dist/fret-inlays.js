const singleFrets=new Set([3,5,7,9,15,17,19,21]);

// Offsets from the highest string, in units of the distance between strings.
export function fretInlayRows(fret,strings=6){
  const center=(strings-1)/2;
  if(fret===12||fret===24)return [center-1,center+1];
  return singleFrets.has(fret)?[center]:[];
}
