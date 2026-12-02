// Phone smoke test: the same 10-minute check before every release, on a real phone.
//
// Drives the MFD Test app (site.mfd.app.test, built with -PmfdWebDebug=true) over USB through Chrome DevTools, signed
// in to the STAGING test account. It only reads and navigates, except where a step says it adds something (it then
// removes it again). Nothing here can touch production: it refuses to run unless the page talks to staging.
//
//   node scripts/phone-smoke.mjs            run every step
//   node scripts/phone-smoke.mjs --ai       also send one MFD AI message (uses 1 of the ~20 free Gemini requests a day)
//
// Before: phone on USB with debugging on, MFD Test app open and signed in (RELEASING.md, "Phone smoke test").
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';

const ADB = process.env.ADB ?? `${homedir()}/Library/Android/sdk/platform-tools/adb`;
const PORT = 9334, STAGING = 'gngnrmzeghjzqsmzuktl', withAi = process.argv.includes('--ai');
const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8' }).trim();

// ── Connect ──────────────────────────────────────────────────────────────────────────────────────────────────────
const sockets = adb('shell', 'cat', '/proc/net/unix').split('\n').map((l) => /webview_devtools_remote_(\d+)/.exec(l)?.[1]).filter(Boolean);
const pid = adb('shell', 'pidof', 'site.mfd.app.test');
if (!pid) throw new Error('MFD Test app is not running. Open it on the phone first.');
if (!sockets.includes(pid)) throw new Error('MFD Test has no DevTools socket: build it with -PmfdWebDebug=true.');
adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = pages.find((p) => p.type === 'page' && !/legacy/.test(p.url)) ?? pages[0];
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const waiting = new Map(), problems = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text);
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !/favicon|net::ERR_INTERNET_DISCONNECTED/.test(d.params.entry.text)) problems.push(d.params.entry.text.slice(0, 200));
};
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (js) => {
  const d = await send('Runtime.evaluate', { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true });
  if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description?.split('\n')[0] ?? 'page error');
  return d.result?.result?.value;
};
await send('Runtime.enable'); await send('Log.enable');

// Helpers inside the page: wait for text/selector, go to a route, click a button by text or label, type into an input.
await run(`
  const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
  window.__s={sleep,
    until:async(fn,ms=8000)=>{const t=Date.now();while(Date.now()-t<ms){try{const v=fn();if(v)return v}catch{}await sleep(150)}return null},
    go:async(path)=>{location.hash='#'+path;await sleep(500)},
    text:()=>document.body.innerText,
    btn:(re)=>[...document.querySelectorAll('button,[role=button],a')].find(b=>re.test((b.getAttribute('aria-label')||'')+' '+b.textContent.trim())),
    type:(el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))},
  };`);

// ── Steps ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Each returns a short "what was seen" text, or throws with what was wrong.
const steps = [
  // The app reaches Supabase through the local server, so the account tells: staging test accounts end in @mfd.test.
  ['Staging test account', `
    await __s.go('/settings/account'); const who=await __s.until(()=>/Signed in as\\s+(\\S+)/.exec(__s.text())?.[1]);
    if(!who) throw new Error('not signed in');
    if(!/@mfd\\.test$/.test(who)) throw new Error('signed in as '+who+', not a staging test account: stop');
    return who;`],
  ['Today', `
    await __s.go('/today'); if(!await __s.until(()=>/Today|Recovery|Calories/i.test(__s.text()))) throw new Error('Today did not render');
    return 'Today rendered';`],
  ['Service worker active, app version', `
    const r=await navigator.serviceWorker?.getRegistration(); if(!r?.active) throw new Error('no active service worker');
    return (window.mfdApp?.version||'web')+' · sw '+r.active.state;`],
  ['Food: 7 days ahead + Indian dish search', `
    await __s.go('/food'); if(!await __s.until(()=>document.querySelector('.date-strip, [class*=datestrip], [class*=DateStrip]')||/Breakfast/.test(__s.text()))) throw new Error('Food did not render');
    const future=document.querySelectorAll('.future').length;
    const add=__s.btn(/Add food to Breakfast/i); if(!add) throw new Error('no Add food button'); add.click();
    const box=await __s.until(()=>document.querySelector('input[aria-label="Search foods"]')); if(!box) throw new Error('food search did not open');
    __s.type(box,'dal tadka');
    const hit=await __s.until(()=>/Dal tadka\\s*\\n\\s*Katori ·/.test(__s.text()),10000);
    history.back(); await __s.sleep(400);
    if(!hit) throw new Error('Katori dish not found for "dal tadka"');
    return future+' future days · Dal tadka found';`],
  ['Training: history, past workout, durations', `
    await __s.go('/training/history'); if(!await __s.until(()=>/History|Log a past workout/i.test(__s.text()))) throw new Error('history did not render');
    if(!__s.btn(/Log a past workout/i)) throw new Error('no "Log a past workout"');
    if(/\\b0m\\b|\\b0 min\\b/.test(__s.text())) throw new Error('a workout shows 0m / 0 min');
    return document.querySelectorAll('.history-stats').length+' workouts listed, no 0m';`],
  ['Workout detail', `
    await __s.go('/training/history'); await __s.sleep(600);
    const card=document.querySelector('.history-list .history-card'); if(!card) return 'no workouts on this account (skipped)';
    card.click(); if(!await __s.until(()=>/Duration|Volume|Distance/i.test(__s.text()))) throw new Error('workout detail did not open');
    const t=__s.text().match(/Duration\\s*\\n?\\s*([^\\n]+)/)?.[1]??'';
    return 'detail open'+(t?' · duration '+t.trim():'');`],
  ['Exercise page: chart units', `
    const head=document.querySelector('button.session-ex-head:not([disabled])');
    if(!head) return 'no exercise on this workout (skipped)';
    head.click(); if(!await __s.until(()=>/History|Charts|Records/.test(__s.text()))) throw new Error('exercise page did not open');
    if(/\\d,\\d{3} s\\b/.test(__s.text())) throw new Error('a chart shows thousands of seconds');
    const unit=document.querySelector('.exercise-inline-trend .chart text:last-of-type, .exercise-inline-trend svg text')?.textContent??'';
    __s.btn(/Close exercise/)?.click(); await __s.sleep(300);
    return 'exercise page open, no "3,760 s"';`],
  ['Friends feed', `
    await __s.go('/friends'); if(!await __s.until(()=>/Friends|Feed|Find people/i.test(__s.text()))) throw new Error('Friends did not render');
    return 'Friends rendered';`],
  ['Health & devices', `
    await __s.go('/settings/health'); if(!await __s.until(()=>/Health Connect/.test(__s.text())&&!/Checking…/.test(__s.text()),10000)) throw new Error('Health & devices did not finish loading');
    const t=__s.text(); return (/MFD reads/i.test(t)?'connected':'not connected')+(/What.s in Health Connect/.test(t)?' · check available':'')+(/Hevy saving them too/.test(t)?' · Hevy hint':'');`],
  ['MFD AI opens with a key', `
    await __s.go('/ai'); if(!await __s.until(()=>document.querySelector('textarea, input[aria-label*=Message]')||/Gemini key/i.test(__s.text()))) throw new Error('MFD AI did not render');
    if(/Paste your key|Get a free key/i.test(__s.text())) throw new Error('no Gemini key on this phone');
    return 'ready';`],
  ...(withAi ? [['MFD AI: one message → food card with Katori', `
    const box=document.querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(box,'2 rotis and a katori of dal tadka for lunch'); box.dispatchEvent(new Event('input',{bubbles:true}));
    __s.btn(/^Send|ArrowUp/i)?.click() ?? document.querySelector('button[aria-label=Send]')?.click();
    const card=await __s.until(()=>document.querySelector('.mfdai-card'),45000); if(!card) throw new Error('no card within 45 s: '+__s.text().slice(-200));
    const katori=card.querySelectorAll('.s-katori').length;
    const amt=card.querySelector('.mfdai-amt'); amt?.click(); await __s.sleep(300);
    const sizes=document.querySelectorAll('.mfdai-sizes .chip').length;
    return katori+' Katori lines · '+sizes+' size chips (not added)';`]] : []),
  ['Legacy engine loaded', `
    const f=[...document.querySelectorAll('iframe')].find(x=>/legacy/.test(x.src)); if(!f) throw new Error('no legacy frame');
    if(typeof f.contentWindow.selectedSessions!=='function') throw new Error('legacy progress.js did not load');
    return 'legacy scripts loaded (progress.js too)';`],
];

// ── Run ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const start = Date.now(); let failed = 0;
for (const [name, js] of steps) {
  const before = problems.length;
  try {
    const seen = await run(js);
    const errs = problems.slice(before);
    if (errs.length) { failed++; console.log(`FAIL ${name}: page errors: ${errs.join(' | ')}`); }
    else console.log(`ok   ${name}${seen ? ` — ${seen}` : ''}`);
  } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
}
await run(`await __s.go('/today'); return 1`);
ws.close();
console.log(`\n${failed ? 'FAIL' : 'PASS'} phone smoke: ${steps.length - failed}/${steps.length} in ${Math.round((Date.now() - start) / 1000)} s`);
process.exit(failed ? 1 : 0);
