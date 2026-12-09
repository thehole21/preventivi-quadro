import React from 'react';
const paths={
  layers:'M3 9l9-5 9 5-9 5-9-5z M3 13l9 5 9-5 M3 17l9 5 9-5',
  plus:'M12 5v14 M5 12h14', minus:'M5 12h14', book:'M4 5h7v15H4z M13 5h7v15h-7z',
  eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  eyeOff:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M4 4l16 16',
  undo:'M9 6l-5 5 5 5 M4 11h10a5 5 0 0 1 5 5',
  redo:'M15 6l5 5-5 5 M20 11H10a5 5 0 0 0-5 5',
  mill:'M9 3h6v6l2 3v6l-5 3-5-3v-6l2-3z M9 9h6 M8 14l8 3 M8 17l5 3',
  saw:'M4 5h13l3 3v6H6l-2-2z M8 8h7 M12 14v7l2-2v-5',
  lock:'M6 11h12v10H6z M8 11V8a4 4 0 0 1 8 0v3 M12 15v2',
  download:'M12 3v12 M7 11l5 5 5-5 M4 17v4h16v-4', open:'M3 7h8l2 2h8v11H3z M3 7V4h7l2 3',
  save:'M5 3h12l3 3v15H4V3z M8 3v6h8V3 M8 21v-7h8v7',
  cube:'M12 3l8 5v8l-8 5-8-5V8z M4 8l8 5 8-5 M12 13v8',
  brush:'M14 5l4-3 4 4-9 9-4-4 5-6z M9 13c-5-1-4 5-7 7 6 2 10-1 10-5',
  erase:'M3 14l9-10a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-7 7H8z M8 9l10 9 M14 20h8',
  outline:'M4 5h4 M4 5v4 M20 5h-4 M20 5v4 M4 19h4 M4 19v-4 M20 19h-4 M20 19v-4 M8 13l4-5 4 5-4 3z',
  frame:'M4 4h16v16H4z M8 8h8v8H8z', camera:'M3 7h5l2-3h4l2 3h5v13H3z M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  reset:'M4 4v5h5 M4 9a8 8 0 1 1 0 6', up:'M6 15l6-6 6 6', down:'M6 9l6 6 6-6',
  copy:'M8 8h12v12H8z M16 8V4H4v12h4',
  trash:'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 10v7 M14 10v7',
  close:'M6 6l12 12 M18 6L6 18', check:'M5 12l5 5L19 7',
  file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 13h6 M9 17h6',
  arrow:'M4 12h15 M13 6l6 6-6 6', grid:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
};
export default function Icon({name,size=18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
