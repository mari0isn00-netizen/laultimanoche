'use strict';

require('dotenv').config({ quiet:true });

const fs = require('fs/promises');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

const files = [
  'admin.html',
  'index.html',
  'mobile.html',
  'new.html',
  'tv.html',
];

const dirs = [
  'assets',
  'fonts',
  'shared',
];

async function copyIfExists(src, dest) {
  try {
    await fs.cp(src, dest, { recursive:true });
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

async function main() {
  await fs.rm(dist, { recursive:true, force:true });
  await fs.mkdir(dist, { recursive:true });

  for (const file of files) {
    await copyIfExists(path.join(root, file), path.join(dist, file));
  }

  for (const dir of dirs) {
    await copyIfExists(path.join(root, dir), path.join(dist, dir));
  }

  const backendUrl = process.env.LUN_BACKEND_URL || process.env.PUBLIC_BACKEND_URL || '';
  await fs.mkdir(path.join(dist, 'shared'), { recursive:true });
  await fs.writeFile(
    path.join(dist, 'shared', 'runtime-config.js'),
    `window.LUN_BACKEND_URL=${JSON.stringify(backendUrl.replace(/\/+$/, ''))};\n`,
    'utf8',
  );

  await fs.writeFile(path.join(dist, '_vercel_note.txt'), [
    'Static deploy for Vercel.',
    'The realtime Node/WebSocket backend must run on Render, Railway, Fly, or locally.',
    backendUrl ? `Backend URL: ${backendUrl.replace(/\/+$/, '')}` : 'Backend URL: same origin / not configured.',
    '',
  ].join('\n'));

  console.log(`Static Vercel build ready at ${dist}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
