// Gera build/icon.png (512×512) — ícone neutro do Agentudo.
const sharp = require('sharp');
const path = require('path');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect x="16" y="16" width="480" height="480" rx="120" fill="#3f3d39"/>
  <g fill="none" stroke="#f6f5f2" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
    <path d="M256 128c-40-34-112-20-118 40-46 8-60 70-24 98-22 40 8 92 56 88 18 36 66 42 86 14"/>
    <path d="M256 128c40-34 112-20 118 40 46 8 60 70 24 98 22 40-8 92-56 88-18 36-66 42-86 14"/>
    <path d="M256 128v240"/>
    <path d="M188 214c22 0 36 14 36 36M324 214c-22 0-36 14-36 36M196 304c18-6 34 0 42 14M316 304c-18-6-34 0-42 14"/>
  </g>
</svg>`;
sharp(Buffer.from(svg)).png().toFile(path.join(__dirname, '..', 'build', 'icon.png')).then(() => console.log('icon ok'));
