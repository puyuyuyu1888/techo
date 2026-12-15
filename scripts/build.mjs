// src/ から PWA版を dist/ に作る（GitHub Pages で公開する）。予定アプリのビルドの仕組みを引き継ぐ。
// JavaScript と CSS は HTML の中に埋め込み、外部の CDN やファイルには頼らない。
import { build } from 'vite';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const result = await build({
  configFile: false, root, publicDir: false, logLevel: 'warn', cacheDir: path.join(root, '.cache/vite-build'),
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false, minify: 'esbuild', cssCodeSplit: false, target: 'es2020',
    lib: { entry: path.join(root, 'src/main.tsx'), formats: ['iife'], name: 'Techo' },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const outputs = (Array.isArray(result) ? result : [result]).flatMap(r => r.output);
const chunks = outputs.filter(o => o.type === 'chunk');
const styles = outputs.filter(o => o.type === 'asset' && o.fileName.endsWith('.css'));
if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length ||
  outputs.some(o => o.type === 'asset' && !o.fileName.endsWith('.css'))) {
  throw new Error('HTMLに埋め込めない出力が含まれています。');
}
const js = chunks[0].code.replace(/<\/script/gi, '<\\/script');
const css = styles.map(o => o.source).join('\n');
if (/@import\b|url\s*\(|<\/style/i.test(css)) throw new Error('外部素材を参照するCSSは使用できません。');
const license = await readFile(path.join(root, 'node_modules/react/LICENSE'), 'utf8');

// 版：ビルドした日時（日本時間）。画面には分までを表示し、比較は全体で行う。
const now = new Date();
const appVersion = `${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'medium' }).format(now).replaceAll('-', '.')}.${String(now.getMilliseconds()).padStart(3, '0')}`;
if (!/^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(appVersion)) throw new Error(`版の形式が不正です：${appVersion}`);

// 外部への通信は、天気予報の取得（Open-Meteo）だけを許可する（connect-src https://api.open-meteo.com だけ）。
// それ以外は同じ公開場所の manifest・Service Worker・アイコンだけ読み込む。
// 新しい版の確認とダウンロードは、ページではなく Service Worker の中で、同じ公開場所のファイルだけを読む。
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: 'self'; font-src 'none'; connect-src https://api.open-meteo.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'";
const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#121212">
  <meta name="color-scheme" content="dark">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="app-version" content="${appVersion}">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="icon" type="image/png" href="icon-192.png">
  <link rel="apple-touch-icon" href="icon-192.png">
  <title>手帳</title>
  <style>${css}</style>
</head>
<body>
  <div id="root"></div>
  <noscript>JavaScriptを有効にして開いてください。</noscript>
  <!-- Bundled React / React DOM / Scheduler: ${license.replaceAll('--', '—')} -->
  <script>${js}</script>
</body>
</html>
`;
const manifest = JSON.stringify({
  id: './', name: '手帳', short_name: '手帳', lang: 'ja', start_url: './', scope: './',
  display: 'standalone', orientation: 'portrait', theme_color: '#121212', background_color: '#121212',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2);

const dist = path.join(root, 'dist');
const files = { 'index.html': html, 'manifest.webmanifest': manifest };
for (const name of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) files[name] = await readFile(path.join(root, 'public', name));
// sw.js には、版によって変わらないもの（ファイル一覧）だけを埋め込む。版は version.json に書く（spec.md 第17章）。
const sw = (await readFile(path.join(root, 'src/sw.js'), 'utf8')).replace('__FILES__', JSON.stringify(['./', ...Object.keys(files)]));
const version = `${JSON.stringify({ version: appVersion })}\n`;
await rm(dist, { recursive: true, force: true });
await mkdir(dist);
for (const [name, content] of Object.entries({ ...files, 'sw.js': sw, 'version.json': version })) await writeFile(path.join(dist, name), content);
console.log(`PWA版: ${dist}（${Object.keys(files).length + 2} ファイル、版 ${appVersion}、HTML ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB）`);
