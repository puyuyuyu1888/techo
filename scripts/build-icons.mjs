// public/icon.svg から PWA 用の PNG アイコンを作る。テスト用の Chromium（Playwright）で描画する。
// 実行：.\project.ps1 icons（ブラウザーは .\project.ps1 browser-install で取得済みであること）
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const svg = await readFile(path.join(root, 'public/icon.svg'), 'utf8');
// 手帳の絵（リング・しおりを含む）は 192 の座標で x43.5〜148・y34〜158（中心 95.75,96、高さ124）。
// 通常のアイコンは icon.svg のとおり 1.084 倍（アイコンの高さの約70%・幅の約59%）。
// maskable：背景を端まで白で塗る。Android は中央の約3分の2（108dp 中 72dp）だけを表示するので、
// 表示される部分の高さの約70%になるよう 0.723 倍（画像全体の高さの約47%）にする。
// 手帳の角は中心から約59（画像の約31%）で、表示部分を丸く切り抜いた円（半径64）にも収まる。
const book = svg.match(/<g transform="[^"]*">([\s\S]*)<\/g><\/svg>\s*$/)[1];
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" fill="#ffffff"/><g transform="translate(96 96) scale(0.723) translate(-95.75 -96)">${book}</g></svg>`;
const icons = [
  { file: 'icon-192.png', size: 192, source: svg },
  { file: 'icon-512.png', size: 512, source: svg },
  { file: 'icon-maskable-512.png', size: 512, source: maskable },
];
const browser = await chromium.launch({ args: ['--disable-breakpad', '--disable-crash-reporter', `--crash-dumps-dir=${path.join(root, '.cache/crashes')}`] });
try {
  for (const { file, size, source } of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
    await page.screenshot({ path: path.join(root, 'public', file), omitBackground: true });
    await page.close();
    console.log(`アイコン: public/${file} (${size}px)`);
  }
} finally { await browser.close(); }
