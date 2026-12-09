// design-qa: ONE measuring pass per viewport. Paste the whole file into the browser JS tool.
// Optional: before pasting, set window.__qaChecks = {"<bug name>": "<JS expression returning the measured value>"}
// to re-measure bug-history checks in the same call.
// Returns compact JSON: viewport, overflow (outermost culprits only), clipped text, fixed elements, checks,
// fonts (unique family/weight/size/line-height + count + example), sections (+ key children).
(async () => {
  const H = document.documentElement;
  for (let y = 0; y < H.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
  scrollTo(0, H.scrollHeight); await new Promise(r => setTimeout(r, 300)); scrollTo(0, 0); await new Promise(r => setTimeout(r, 200));
  const R = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; };
  const px = v => (v === '0px' ? 0 : Math.round(parseFloat(v)) || v);
  const name = e => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : '');
  const vis = e => e.offsetWidth > 0 && e.offsetHeight > 0 && getComputedStyle(e).visibility !== 'hidden';
  const txt = e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const rad = v => (parseFloat(v) > 999 ? 'pill' : v);
  const shd = v => v.replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px,?\s*/g, '').trim();
  const bg = s => (/rgba\(.*,\s*0\)|transparent/.test(s.backgroundColor) ? '' : s.backgroundColor) + (s.backgroundImage !== 'none' ? ' img/grad' : '');

  const roots = [...document.querySelectorAll('header, main section, article section, form, footer')]
    .filter(e => vis(e) && e.offsetHeight > 40 && !e.parentElement.closest('main section, article section, footer'));
  const sections = roots.map(sec => {
    const s = getComputedStyle(sec);
    const kids = [...sec.querySelectorAll('h1,h2,h3,h4,p,a,button,img,picture,video,input,textarea,select,label,[class*=card]')]
      .filter(vis).slice(0, 40).map(e => {
        const c = getComputedStyle(e), o = { el: name(e), r: R(e) };
        if (txt(e)) o.t = e.textContent.trim().slice(0, 30);
        if (/^(img|video)$/i.test(e.tagName)) { o.nat = [e.naturalWidth || e.videoWidth, e.naturalHeight || e.videoHeight]; o.fit = c.objectFit; }
        if (/^(a|button)$/i.test(e.tagName) && (bg(c) || parseFloat(c.borderWidth) > 0)) {
          o.btn = [bg(c), rad(c.borderRadius), c.padding, parseFloat(c.borderWidth) > 0 ? c.borderWidth + ' ' + c.borderColor : ''].filter(Boolean).join(' | ');
        }
        if (c.textDecorationLine !== 'none' && e.tagName === 'A') o.u = c.textDecorationLine;
        if (c.boxShadow !== 'none' && shd(c.boxShadow)) o.sh = shd(c.boxShadow);
        if (c.borderRadius !== '0px' && !o.btn) o.rad = rad(c.borderRadius);
        if (bg(c) && !o.btn) o.bg = bg(c);
        return o;
      });
    return { el: name(sec), r: R(sec), pad: [px(s.paddingTop), px(s.paddingRight), px(s.paddingBottom), px(s.paddingLeft)], mt: px(s.marginTop), bg: bg(s), kids };
  });

  const fonts = {};
  for (const e of document.querySelectorAll('header *, main *, footer *, form *')) {
    if (!vis(e) || !txt(e)) continue;
    const s = getComputedStyle(e);
    const k = [s.fontFamily.split(',')[0].replace(/["']/g, ''), s.fontWeight, parseFloat(s.fontSize) + '/' + (parseFloat(s.lineHeight) || 'normal')].join(' ');
    (fonts[k] ??= { n: 0, ex: name(e) + ' "' + e.textContent.trim().slice(0, 25) + '"' }).n++;
  }

  const over = [...document.querySelectorAll('body *')].filter(e => { if (!vis(e)) return false; const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1; })
    .filter(e => !e.closest('[class*=swiper],[class*=slider],[class*=carousel],[class*=marquee],[class*=offcanvas],[class*=drawer],[aria-hidden=true],[inert]'))
    .filter(e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return false; } return true; })
    .filter((e, i, a) => !a.some(p => p !== e && p.contains(e))).slice(0, 10).map(e => [name(e), R(e)]);
  const clipped = [...document.querySelectorAll('h1,h2,h3,h4,p,a,button,span,li')].filter(e => {
    if (!vis(e) || !txt(e)) return false; const c = getComputedStyle(e);
    return (/hidden|clip/.test(c.overflow + c.overflowX + c.overflowY) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) || c.textOverflow === 'ellipsis';
  }).slice(0, 10).map(e => [name(e), e.textContent.trim().slice(0, 30)]);
  const fixed = [...document.querySelectorAll('body *')].filter(e => vis(e) && /fixed|sticky/.test(getComputedStyle(e).position)).map(e => [name(e), R(e)]);

  const checks = {};
  for (const [k, expr] of Object.entries(window.__qaChecks || {})) { try { checks[k] = eval(expr); } catch (err) { checks[k] = 'ERR ' + err.message; } }

  return JSON.stringify({
    vp: [innerWidth, innerHeight], scrollW: H.scrollWidth, pageH: H.scrollHeight,
    over, clipped, fixed, checks,
    fonts: Object.entries(fonts).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${k} ×${v.n} (${v.ex})`),
    sections,
  });
})()
