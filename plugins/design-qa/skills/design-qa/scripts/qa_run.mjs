#!/usr/bin/env node
// One-shot staging pass: measures the page at every viewport, checks full-height, and builds
// side-by-side Figma | staging images, all in parallel headless Chrome. Replaces walking the page
// in the browser pane round by round. No npm deps; needs Node 22+ and Google Chrome.
//
// Usage: node qa_run.mjs <run.json>
//
// run.json:
// {
//   "url": "https://staging.example.com/page/",
//   "outDir": "/abs/scratch/qa",
//   "hideSelectors": ["#wpml-banner"],              // optional
//   "checks": {"Bug name": "JS expression"},        // optional: bug-history checks, run at both main viewports
//   "figma": {                                      // optional: Figma frames for the side-by-side images
//     "desktop": {"image": "/abs/fig_d.png", "width": 1440, "sections": [{"name": "Hero", "y": 0, "h": 750}]},
//     "mobile":  {"image": "/abs/fig_m.png", "width": 390,  "sections": [{"name": "Hero", "y": 0, "h": 844}]}
//   }
// }
// "width" = the Figma frame width (the PNG may be downscaled). "sections" = top-level sections from
// get_metadata (y relative to the frame); they are drawn as blue lines so sections line up by eye.
//
// Prints: measure JSON per viewport (also saved as measure_<vp>.json), the full-height result,
// and the paths of side_<vp>_<n>.png (Figma left, staging right, staging sections in red).

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const run = JSON.parse(readFileSync(process.argv[2], 'utf8'));
mkdirSync(run.outDir, { recursive: true });
const MEASURE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'measure.js'), 'utf8').trim().replace(/;\s*$/, '');
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found; set CHROME_PATH');
const PORT = 9300 + Math.floor(Math.random() * 600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'dqa-'))}`,
  '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--no-first-run',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank',
], { stdio: 'ignore' });
for (let i = 0, ok = false; i < 75 && !ok; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); ok = true; } catch { await sleep(200); } }

async function openTab() {
  const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const listeners = [];
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else listeners.forEach((l) => l(m)); });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  const loadEvent = () => new Promise((r) => { const l = (m) => { if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); r(); } }; listeners.push(l); });
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.setWebLifecycleState', { state: 'active' });
  const open = async (url, vp) => {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: !!vp.mobile });
    const loaded = loadEvent(); await send('Page.navigate', { url }); await loaded;
  };
  return { send, evaluate, open, close: () => ws.close() };
}

const HIDE = `(${JSON.stringify(run.hideSelectors || [])}).forEach(s=>document.querySelectorAll(s).forEach(e=>e.style.display='none'))`;
const FIRST = `(()=>{const s=document.querySelector('main section, main > *, section');return s?[innerHeight,Math.round(s.getBoundingClientRect().height),getComputedStyle(s).minHeight,getComputedStyle(s).maxHeight]:null})()`;

async function mainPass(vpName, vp) {
  const tab = await openTab();
  await tab.open(run.url, vp);
  await sleep(2000);
  await tab.evaluate(HIDE);
  await tab.evaluate(`window.__qaChecks=${JSON.stringify(run.checks || {})}`);
  const json = await tab.evaluate(MEASURE);
  writeFileSync(join(run.outDir, `measure_${vpName}.json`), json);
  const first = await tab.evaluate(FIRST);
  // Stitch the full page from viewport shots (a beyond-viewport capture would stretch 100vh sections).
  const chunks = [];
  // Finish scroll/entrance animations instantly and wait for images, so nothing is caught half-faded.
  await tab.evaluate(`(async()=>{const st=document.createElement('style');st.textContent='*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}';document.head.appendChild(st);document.querySelectorAll('img[loading=lazy]').forEach(i=>i.loading='eager');await Promise.race([Promise.all([...document.images].map(i=>i.complete?0:new Promise(r=>{i.onload=i.onerror=r}))),new Promise(r=>setTimeout(r,4000))]);})()`);
  const H = await tab.evaluate('document.documentElement.scrollHeight');
  for (let y = 0; y < H; y += vp.height) {
    const sy = await tab.evaluate(`(async()=>{document.documentElement.style.scrollBehavior='auto';document.body.style.scrollBehavior='auto';scrollTo({top:${y},behavior:'instant'});await new Promise(r=>setTimeout(r,200));return Math.round(scrollY)})()`);
    const img = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
    chunks.push({ y: sy, data: img.result.data }); if (process.env.QA_DEBUG) { writeFileSync(join(run.outDir, `chunk_${vpName}_${chunks.length}.jpg`), Buffer.from(img.result.data, "base64")); console.log(vpName, y, sy); }
    if (chunks.length === 1) await tab.evaluate(`document.querySelectorAll('body *').forEach(e=>{const p=getComputedStyle(e).position;if(p==='fixed'||p==='sticky')e.style.visibility='hidden'})`);
  }
  tab.close();
  return { vpName, vp, json, first, chunks, H };
}

async function heightPass(vp) {
  const tab = await openTab();
  await tab.open(run.url, vp);
  await sleep(2000);
  const r = await tab.evaluate(FIRST);
  tab.close();
  return r;
}

async function sideBySide(tab, pass, fig) {
  const COL = pass.vp.mobile ? 360 : 700, CH = 1700, sc = COL / pass.vp.width;
  const secs = (JSON.parse(pass.json).sections || []).filter((x) => !/^header/.test(x.el));
  let left = '', figH = 0;
  if (fig?.image && existsSync(fig.image)) {
    const buf = readFileSync(fig.image), iw = buf.readUInt32BE(16), ih = buf.readUInt32BE(20);
    const fsc = COL / iw; figH = ih * fsc; const unit = COL / (fig.width || iw);
    left = `<img src="file://${fig.image}" style="position:absolute;left:0;top:0;width:${COL}px">` +
      (fig.sections || []).map((s) => `<div class="ln" style="top:${s.y * unit}px;left:0;border-color:#1E6BFF"><span style="background:#1E6BFF">${s.name} ${s.h}px</span></div>`).join('');
  } else left = `<div style="padding:20px;font:16px Arial">no Figma image</div>`;
  const right = pass.chunks.map((c) => `<img src="data:image/jpeg;base64,${c.data}" style="position:absolute;left:0;top:${c.y * sc}px;width:${COL}px">`).join('') +
    secs.map((s) => `<div class="ln" style="top:${s.r[1] * sc}px;left:0;border-color:#FF1F1F"><span style="background:#FF1F1F">${s.el} ${s.r[3]}px</span></div>`).join('');
  const total = Math.ceil(Math.max(figH, pass.H * sc));
  const html = join(mkdtempSync(join(tmpdir(), 'dqa-side-')), 's.html');
  writeFileSync(html, `<!doctype html><html><head><style>body{margin:0;background:#fff;width:${COL * 2 + 24}px}.col{position:absolute;top:0;width:${COL}px;height:${total}px;overflow:hidden}.ln{position:absolute;width:${COL}px;border-top:2px dashed}.ln span{color:#fff;font:600 11px/1 Arial;padding:3px 5px;position:absolute;top:0;left:0}</style></head><body>
<div class="col" style="left:0">${left}</div><div style="position:absolute;left:${COL}px;width:24px;top:0;height:${total}px;background:#222"></div><div class="col" style="left:${COL + 24}px">${right}</div></body></html>`);
  const W = COL * 2 + 24;
  await tab.open('file://' + html, { width: W, height: CH });
  await sleep(300);
  const out = [];
  for (let y = 0, n = 1; y < total; y += CH, n++) {
    const h = Math.min(CH, total - y);
    const img = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 85, captureBeyondViewport: true, clip: { x: 0, y, width: W, height: h, scale: 1 } });
    const p = join(run.outDir, `side_${pass.vpName}_${n}.png`.replace('.png', '.jpg'));
    writeFileSync(p, Buffer.from(img.result.data, 'base64')); out.push(p);
  }
  return out;
}

const t0 = Date.now();
const D = { width: 1440, height: 900 }, M = { width: run.figma?.mobile?.width || 390, height: 844, mobile: true };
const [pd, pm, hd, hm] = await Promise.all([mainPass('desktop', D), mainPass('mobile', M), heightPass({ width: 1440, height: 700 }), heightPass({ ...M, height: 667 })]);
const tab = await openTab();
const sides = [...await sideBySide(tab, pd, run.figma?.desktop), ...await sideBySide(tab, pm, run.figma?.mobile)];
tab.close(); chrome.kill();

for (const p of [pd, pm]) console.log(`\n== measure ${p.vpName} ${p.vp.width}x${p.vp.height} ==\n${p.json}`);
const fh = (a, b) => `${a ? `${a[0]}px window → first section ${a[1]}px` : '-'} | ${b ? `${b[0]}px window → ${b[1]}px` : '-'}  (min-height ${a?.[2]}, max-height ${a?.[3]})`;
console.log(`\n== full height (first section) ==\ndesktop: ${fh(pd.first, hd)}\nmobile:  ${fh(pm.first, hm)}`);
console.log(`\n== side-by-side (Figma left, staging right) ==\n${sides.join('\n')}\n\ndone in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
