// Bundles src/*.js into the single self-contained ../index.html
//   npm run build            minified
//   npm run build:readable   unminified, for debugging
//   npm run build:dev        ../dev.html: unminified, plus the development tools in src/dev.js
//   npm run build:artifact   ../artifact.html: the minified page without <html>, <head> and <body>, for viewers
//                            that wrap a page in their own (it is what gets published as a hosted page)
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
// concatenation order matters
const FILES = ['quality.js', 'math.js', 'holes.js', 'terrain.js', 'shaders.js', 'flora.js', 'birds.js', 'beasts.js', 'main.js', 'golf.js', 'book.js', 'audio.js', 'start.js'];
const dev = process.argv.includes('--dev'), readable = dev || process.argv.includes('--readable'), artifact = process.argv.includes('--artifact');
const out = dev ? 'dev.html' : artifact ? 'artifact.html' : 'index.html';
if (dev) FILES.push('dev.js');

let js = FILES.map((f) => readFileSync(path.join(here, 'src', f), 'utf8')).join('\n');
const tpl = readFileSync(path.join(here, 'template.html'), 'utf8');
// everything runs inside one async function; startup errors are shown on screen
const wrap = (body) => `(async()=>{${body}\n})().catch(e=>{console.error(e);document.body.className='l e';document.getElementById('s').textContent=(e.cause?'':'Failed to start: ')+e.message});`;

let html;
if (readable) {
  html = tpl.replace('/*SCRIPT*/', () => wrap(js));
} else {
  // shrink the WGSL inside /*wgsl*/ template literals, then minify the JS and the page's CSS
  const minWgsl = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').replace(/ ?([{}()\[\];,:=+\-*\/<>&|!%@]) ?/g, '$1').trim();
  js = js.replace(/\/\*wgsl\*\/`([^`]*)`/g, (_, w) => '`' + minWgsl(w) + '`');
  const code = transformSync(wrap(js), { minify: true, target: 'es2022', legalComments: 'none' }).code.trim();
  const css = (_, s) => '<style>' + transformSync(s, { loader: 'css', minify: true }).code.trim();
  html = tpl.replace(/<!--\/?install[^]*?-->\s*/g, '').replace(/<style>([^]*?)(?=<\/style>)/, css).replace(/>\s+</g, '><').replace('/*SCRIPT*/', () => code).replace(/<script>\s+/, '<script>').replace(/\s+<\/script>/, '</script>');
}
if (artifact) {
  // (an artifact is shown inside another page: it cannot be installed, so the home-screen links go)
  html = html.replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\s*/g, '').replace(/<meta name="(apple-)?mobile-web-app-[^>]*>\s*/g, '').replace(/<!--\/?install[^]*?-->\s*/g, '');
  html = html.replace(/^<!doctype html>\s*<html[^>]*>\s*<head>\s*/i, '').replace(/<meta charset="utf-8">\s*/, '').replace(/<meta name="viewport"[^>]*>\s*/, '')
    .replace(/<meta name="theme-color"[^>]*>\s*/, '').replace('</title>', '</title><meta name="claude:viewport-fit-sides" content="cover">')
    .replace(/<\/head>\s*<body[^>]*>\s*/, '').replace(/<\/body>\s*<\/html>\s*$/, '');
}
writeFileSync(path.join(here, '..', out), html);
const gz = gzipSync(Buffer.from(html), { level: 9 }).length;
console.log(`${out}: ${(html.length / 1024).toFixed(1)} kB${readable ? ' (readable)' : ''}, ${(gz / 1024).toFixed(1)} kB gzipped`);
