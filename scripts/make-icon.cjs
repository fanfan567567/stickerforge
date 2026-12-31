/**
 * Generates resources/icon.png (512x512) from an inline SVG.
 * Run: node scripts/make-icon.cjs
 */
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#6366f1"/>
      <stop offset="55%" stop-color="#8b5cf6"/>
      <stop offset="100%" stop-color="#ec4899"/>
    </linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#efe9ff"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#1b1040" flood-opacity="0.35"/>
    </filter>
  </defs>

  <rect x="16" y="16" width="480" height="480" rx="112" fill="url(#bg)"/>

  <!-- back bubble (left / outgoing) -->
  <g filter="url(#shadow)">
    <path d="M96 148c0-30 24-54 54-54h170c30 0 54 24 54 54v96c0 30-24 54-54 54H204l-54 46c-8 7-20 1-20-10v-37c-19-7-34-26-34-49z"
          fill="#ffffff" fill-opacity="0.34"/>
  </g>

  <!-- front sticker card -->
  <g filter="url(#shadow)">
    <rect x="150" y="176" width="272" height="232" rx="52" fill="url(#card)"/>
    <!-- eyes -->
    <circle cx="236" cy="278" r="20" fill="#5b4bd6"/>
    <circle cx="338" cy="278" r="20" fill="#5b4bd6"/>
    <circle cx="242" cy="272" r="7" fill="#ffffff"/>
    <circle cx="344" cy="272" r="7" fill="#ffffff"/>
    <!-- smile -->
    <path d="M228 334c14 20 36 30 58 30s44-10 58-30" fill="none" stroke="#5b4bd6" stroke-width="18" stroke-linecap="round"/>
    <!-- blush -->
    <ellipse cx="204" cy="322" rx="20" ry="11" fill="#ff8fb8" fill-opacity="0.75"/>
    <ellipse cx="370" cy="322" rx="20" ry="11" fill="#ff8fb8" fill-opacity="0.75"/>
  </g>

  <!-- exchange arrows -->
  <g fill="none" stroke="#ffffff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" opacity="0.95">
    <path d="M118 186h64l-18-18"/>
    <path d="M182 186l-18 18"/>
  </g>
</svg>
`;

const outDir = path.resolve(__dirname, '..', 'resources');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'icon.png');

sharp(Buffer.from(svg))
  .resize(512, 512)
  .png()
  .toFile(outPath)
  .then(() => console.log('icon written to', outPath))
  .catch(err => { console.error(err); process.exit(1); });
