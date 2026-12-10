#!/usr/bin/env node
// Annotated staging screenshots via headless Chrome (CDP). No npm deps; needs Node 22+ and Google Chrome.
//
// Usage: node capture.mjs <spec.json>
//
// spec.json:
// {
//   "url": "https://staging.example.com/page/",
//   "outDir": "/abs/path/shots",
//   "hideSelectors": ["#wpml-banner"],          // optional: hidden on every shot (dev banners, cookie bars)
//   "shots": [
//     // Figma image with red boxes (output <outDir>/figma_<key>.png). x/y/w/h are Figma px relative to the image;
//     // "scale" = image px per Figma px (default 1).
//     {"key":"pad","figma":{"image":"/abs/s05.png","boxes":[{"x":16,"y":616,"w":358,"h":80,"label":"Bottom padding 80px"}]}},
//     {
//       "key": "slider-height",                   // output: <outDir>/staging_<key>.png
//       "viewport": "desktop",                    // "desktop" (1440x900) | "mobile" (390x844 @2x) | {"width":..,"height":..,"dpr":..,"mobile":bool}
//       "script": "JS run in page; must evaluate to a clip {x,y,w,h} in page coords"
//     }
//   ]
// }
//
// Helpers available inside "script":
//   __mark(el, label, pos)   red outline around el, optional red label above (or pos='below'); returns el rect
//   __box(x, y, w, h, label) dashed red box at page coords (for "missing element" bugs)
//   __guide(x, label)        cyan dashed vertical guide line at page x (e.g. expected left edge)
//   __abs(el, pad=24)        clip {x,y,w,h} around el, page coords (pad=0 for whole sections)
//   __hideHeader()           hides fixed/sticky site header so it doesn't cover the shot
//
// Example script:
//   "__hideHeader(); const s=document.querySelector('section.faq'); const p=s.querySelector('p'); __mark(p,'Colour #1E2939 – Figma #575757'); __abs(s,0)"

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const spec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
mkdirSync(spec.outDir, { recursive: true });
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
  // Parallel tabs: keep background tabs rendering and running timers like the front tab.
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank',
], { stdio: 'ignore' });

let targets;
for (let i = 0; i < 75 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch { await sleep(200); }
}
// One CDP connection per tab, so several shots can run at the same time.
async function openTab() {
  const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const listeners = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else listeners.forEach((l) => l(m));
  });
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
  return { send, evaluate, loadEvent, close: () => ws.close() };
}

const VIEWPORTS = { desktop: { width: 1440, height: 900, dpr: 1, mobile: false }, mobile: { width: 390, height: 844, dpr: 2, mobile: true } };

const HELPERS = `
window.__label=(text,x,y)=>{const t=document.createElement('div');t.textContent=text;Object.assign(t.style,{position:'absolute',left:x+'px',top:y+'px',background:'#FF1F1F',color:'#fff',font:'600 14px/1 Arial,sans-serif',padding:'7px 10px',borderRadius:'4px',zIndex:2147483647,whiteSpace:'nowrap'});document.body.appendChild(t);const mx=document.documentElement.clientWidth-t.offsetWidth-4;if(x>mx)t.style.left=Math.max(4,mx)+'px';if(y<4)t.style.top='4px';};
window.__mark=(el,label,pos)=>{const r=el.getBoundingClientRect();const b=document.createElement('div');
 Object.assign(b.style,{position:'absolute',left:(r.left+scrollX-4)+'px',top:(r.top+scrollY-4)+'px',width:(r.width+8)+'px',height:(r.height+8)+'px',border:'3px solid #FF1F1F',borderRadius:'6px',zIndex:2147483646,pointerEvents:'none',boxSizing:'border-box'});
 document.body.appendChild(b); if(label) __label(label, r.left+scrollX-4, pos==='below'?(r.bottom+scrollY+8):(r.top+scrollY-34)); return r;};
window.__box=(x,y,w,h,label)=>{const b=document.createElement('div');Object.assign(b.style,{position:'absolute',left:x+'px',top:y+'px',width:w+'px',height:h+'px',border:'3px dashed #FF1F1F',borderRadius:'8px',zIndex:2147483646,boxSizing:'border-box'});document.body.appendChild(b);if(label)__label(label,Math.max(4,x+w-260),y+h+8);};
window.__guide=(x,label)=>{const g=document.createElement('div');Object.assign(g.style,{position:'absolute',left:x+'px',top:'0',width:'0',height:document.body.scrollHeight+'px',borderLeft:'2px dashed #00E5FF',zIndex:2147483646});document.body.appendChild(g);};
window.__abs=(el,pad=24)=>{const r=el.getBoundingClientRect();return {x:Math.max(0,r.left+scrollX-pad),y:Math.max(0,r.top+scrollY-pad-40),w:Math.min(innerWidth,r.width+pad*2),h:r.height+pad*2+40};};
window.__hideHeader=()=>{document.querySelectorAll('header').forEach(h=>{const p=getComputedStyle(h).position;if(p==='fixed'||p==='sticky')h.style.visibility='hidden';});};
`;

async function runFigma(tab, shot) {
  // Annotate a Figma PNG: red boxes at Figma coordinates (relative to the image), same style as staging marks.
  const { send, evaluate, loadEvent } = tab;
  const f = shot.figma, buf = readFileSync(f.image);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), sc = f.scale || 1;
  const html = join(mkdtempSync(join(tmpdir(), 'dqa-fig-')), 'f.html');
  writeFileSync(html, `<!doctype html><html><body style="margin:0;background:#fff"><img src="file://${f.image}" style="display:block;width:${w}px;height:${h}px"></body></html>`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: Math.min(h, 4000), deviceScaleFactor: 1, mobile: false });
  const loaded = loadEvent();
  await send('Page.navigate', { url: 'file://' + html });
  await loaded;
  await evaluate(HELPERS);
  const boxes = (f.boxes || []).map((b) => { const x = Math.max(4, b.x * sc), y = Math.max(4, b.y * sc); return { x, y, w: Math.min(b.x * sc + b.w * sc, w - 4) - x, h: Math.min(b.y * sc + b.h * sc, h - 4) - y, label: b.label || '', dashed: !!b.dashed }; });
  await evaluate(`(${JSON.stringify(boxes)}).forEach(b=>{const d=document.createElement('div');Object.assign(d.style,{position:'absolute',left:(b.x-4)+'px',top:(b.y-4)+'px',width:(b.w+8)+'px',height:(b.h+8)+'px',border:'3px '+(b.dashed?'dashed':'solid')+' #FF1F1F',borderRadius:'6px',zIndex:2147483646,boxSizing:'border-box'});document.body.appendChild(d);if(b.label)__label(b.label,b.x-4,b.y-38<4?b.y+b.h+10:b.y-38);})`);
  const img = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  const out = join(spec.outDir, `figma_${shot.key}.png`);
  writeFileSync(out, Buffer.from(img.result.data, 'base64'));
  console.log(`ok    ${shot.key} -> ${out}`);
}

async function runShot(tab, shot) {
  const { send, evaluate, loadEvent } = tab;
  if (shot.figma) { try { return await runFigma(tab, shot); } catch (e) { return console.log(`FAIL ${shot.key}: ${e.message.split('\n')[0]}`); } }
  const vp = typeof shot.viewport === 'object' ? shot.viewport : VIEWPORTS[shot.viewport || 'desktop'];
  await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: vp.dpr ?? 1, mobile: !!vp.mobile });
  const loaded = loadEvent();
  await send('Page.navigate', { url: shot.url || spec.url });
  await loaded;
  await sleep(2500);
  // Scroll the whole page so lazy-loaded images and scroll animations settle.
  await evaluate(`(async()=>{for(let y=0;y<document.body.scrollHeight;y+=600){scrollTo(0,y);await new Promise(r=>setTimeout(r,120));}scrollTo(0,0);await new Promise(r=>setTimeout(r,800));})()`);
  await evaluate(HELPERS);
  for (const sel of spec.hideSelectors || []) await evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).forEach(e=>e.style.display='none')`);
  try {
    let clip = await evaluate(shot.script);
    await sleep(400);
    // Sanity check instead of opening every image: labels and marks must sit inside the clip.
    const outside = await evaluate(`(()=>{return [...document.querySelectorAll('div')].filter(d=>d.style.zIndex>=2147483646).map(d=>{const r=d.getBoundingClientRect();return [r.left+scrollX,r.top+scrollY,r.width,r.height]})})()`);
    // Grow the clip so every mark and label is inside it (no re-shoot round for a clipped label).
    const pw = await evaluate('document.documentElement.scrollWidth');
    for (const o of outside) { const r = Math.min(pw, o[0] + o[2]); o[0] = Math.max(0, o[0]); o[2] = r - o[0]; }
    if (outside.length) {
      const x0 = Math.max(0, Math.min(clip.x, ...outside.map((o) => o[0] - 8))), y0 = Math.max(0, Math.min(clip.y, ...outside.map((o) => o[1] - 8)));
      const x1 = Math.min(pw, Math.max(clip.x + clip.w, ...outside.map((o) => o[0] + o[2] + 8))), y1 = Math.max(clip.y + clip.h, ...outside.map((o) => o[1] + o[3] + 8));
      clip = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    const warn = outside.filter(([x, y, w, h]) => x < clip.x - 1 || y < clip.y - 1 || x + w > clip.x + clip.w + 1 || y + h > clip.y + clip.h + 1).length;
    const img = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: clip.x, y: clip.y, width: clip.w, height: clip.h, scale: 1 } });
    const out = join(spec.outDir, `staging_${shot.key}.png`);
    writeFileSync(out, Buffer.from(img.result.data, 'base64'));
    console.log(`${warn ? 'CHECK' : 'ok   '} ${shot.key} -> ${out}${warn ? `  (${warn} mark/label outside the shot: open it)` : ''}${outside.length ? '' : '  (no mark drawn: open it)'}`);
  } catch (e) {
    console.log(`FAIL ${shot.key}: ${e.message.split('\n')[0]}`);
  }
}

const queue = [...spec.shots];
const workers = Array.from({ length: Math.min(Number(process.env.QA_PARALLEL) || 4, queue.length) }, async () => {
  const tab = await openTab();
  while (queue.length) await runShot(tab, queue.shift());
  tab.close();
});
await Promise.all(workers);
chrome.kill();
