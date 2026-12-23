// Small drawn pictures of the five maps for the Map sheet and the Map tile (inline SVG, no image files).
// Flat colour bands, not gradients: a gradient defined in a hidden SVG does not paint in WebKit.
const p = (d, c) => '<path d="' + d + '" fill="#' + c + '"/>';
const ART = {
  pier: p('M0 40h120v24H0z', '1d4a63') + p('M18 34h84v7H18zM24 41h4v14h-4zM92 41h4v14h-4z', '8a6a46') + p('M70 20h22v14H70z', 'c0503a') + p('M44 24h20v10H44z', '3d7fa8'),
  bridge: p('M0 44h120v20H0z', '234f68') + p('M16 40h88v5H16z', '525860') + p('M18 14h4v34h-4zM98 14h4v34h-4z', '787e84')
    + p('M22 40Q60 8 98 40h-4Q60 13 26 40z', '9e3f28') + p('M54 34h12v6H54z', 'd8d4cc'),
  port: p('M0 46h120v18H0z', '1d4a63') + p('M8 40h104v8H8z', '6b7076') + p('M14 26h20v14H14z', 'c0503a') + p('M16 14h16v12H16z', '3d7fa8')
    + p('M46 20h26v20H46z', '7b828a') + p('M84 12h4v28h-4zM100 12h4v28h-4zM80 12h28v4H80z', 'c48a2c'),
  town: p('M0 48h120v16H0z', '6d6458') + p('M8 48V30l14-10 14 10v18zM44 48V26l16-12 16 12v22zM84 48V32l12-9 12 9v16z', 'd2bc98')
    + p('M5 31l17-13 17 13zM41 27l19-15 19 15zM81 33l15-12 15 12z', '8b3b2b') + p('M54 36h12v12H54z', '3a3229'),
  hkcentral: p('M0 52h120v12H0z', '3c4148') + p('M6 52V18h16v34zM26 52V6h14v46zM44 52V22h12v30zM60 52V10h18v42zM82 52V24h14v28zM100 52V14h14v38z', '5f7486')
    + p('M34 42h40v11H34z', '2f7d4f'),
  namwai: p('M0 46h120v18H0z', '6b7a4a')
    + p('M24 50V36h26v14zM58 50V32h30v18z', 'cfc3ad') + p('M21 37l16-9 16 9zM55 33l18-10 18 10z', '7f3f30'),
  oceanpark: p('M0 44h120v20H0z', '1d5570') + p('M8 46V32h34v14zM40 46V36h28v10zM74 46V34h38v12z', '5a6e46')
    + p('M46 42h24v6H46z', '3c96a4') + p('M88 34V12h3v22z', '46535d') + p('M50 18h46v2H50z', '2a3238') + p('M64 20h7v6h-7z', 'd8523c'),
  school: p('M0 52q60-16 120 0v12H0z', '5f7d4c') + p('M18 26h84v24H18z', 'e2dccd') + p('M24 31h72v6H24zM24 41h72v6H24z', '6f8fa6')
    + p('M54 40h12v10H54z', '7a5a3c') + p('M59 10h13l-3 3 3 3H61v10h-2z', 'd23c2c'),
  peak: p('M6 48V18h8v30zM16 48V12h9v36zM27 48V20h8v28zM90 48V16h9v32zM102 48V22h8v26z', '52687c')
    + p('M0 44q60-18 120 0v20H0z', '3f6038') + p('M26 36h22v10H26zM72 34h24v12H72z', 'cfc5b2')
    + p('M48 40h24v5H48z', '8d8578') + p('M76 34l18-10 2 3-18 10z', '9c2b26'),
};

export function mapArt(id) {
  return '<svg class="map-art" viewBox="0 0 120 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">'
    + p('M0 0h120v64H0z', '46667f') + p('M0 22h120v42H0z', '7f9db0') + (ART[id] || '') + '</svg>';
}
