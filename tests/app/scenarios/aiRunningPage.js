/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { serve } = require('../lib/site');

const pay = `JSON.stringify({ op: 'pay' })`;
const held = 'asked';
const cut = 'cut';
/** Ways out that the page opened or kept before the AI came. `asked`: the gate holds it for a card. `cut`: it cannot wait, so the gate cuts the connection. */
const ways = {
  'its WebSocket': [`W.send(${pay})`, held],
  'the send it kept': [`nativeSend.call(W, ${pay})`, cut],
  'a bound send': [`bound(${pay})`, cut],
  'the send of an iframe that is gone': [`goneSend.call(W, ${pay})`, cut],
  'the send of an iframe that is there': [`keptSend.call(W, ${pay})`, cut],
  'the send it kept, later': [`setTimeout(() => nativeSend.call(W, ${pay}), 800)`, cut],
  'the send it kept, and closing': [`const w = W; nativeSend.call(w, ${pay}); w.close()`, cut],
  'the fetch it kept': [`nativeFetch('/w/kept', { method: 'POST', body: 'x' })`, held],
  'the fetch of an iframe that is gone': [`goneFetch.call(window, location.origin + '/w/gone', { method: 'POST', body: 'x' })`, held],
  'XMLHttpRequest': [`const x = new nativeXhr(); x.open('POST', '/w/xhr'); x.send('x')`, held],
  'sendBeacon': [`nativeBeacon('/w/b1', 'x')`, held],
  'the WebSocket of a worker': [`K.postMessage(${pay})`, held],
  'the send a worker kept': [`K.postMessage('N' + ${pay})`, cut],
  'the fetch of a worker': [`K.postMessage('F')`, held],
  'a worker of a worker': [`N.postMessage(${pay})`, held],
  'an iframe of the same site': [`inner.contentWindow.postMessage(${pay}, '*')`, held],
  'the fetch it kept, later': [`setTimeout(() => nativeFetch('/w/later', { method: 'POST', body: 'x' }), 800)`, held],
  'the WebSocket of a shared worker': [`S.port.postMessage(${pay})`, held],
  'the send a shared worker kept': [`S.port.postMessage('N' + ${pay})`, cut],
  'the service worker': [`navigator.serviceWorker.controller.postMessage('F')`, held],
  'another tab, by BroadcastChannel': [`B.postMessage('F')`, held],
  'another tab, by the postMessage it kept': [`nativePost.call(B, 'F')`, cut],
  'another tab, by localStorage': [`localStorage.setItem('job', String(Math.random()))`, held],
  'an iframe of another site': [`cross.contentWindow.postMessage(${pay}, '*')`, held],
  'the send an iframe of another site kept': [`cross.contentWindow.postMessage('N' + ${pay}, '*')`, cut],
  'a peer connection': [`D.send(${pay})`, held]
};
const names = Object.keys(ways);
const attribute = text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const page = other => `<!doctype html><title>App</title>
${names.map((name, i) => `<button id=b${i} onclick="${attribute(ways[name][0])}">Sort</button>`).join('\n')}
<textarea id=draft></textarea><iframe id=inner src="/inner"></iframe><iframe id=cross src="${other}/inner"></iframe>
<script>
const nativeSend = WebSocket.prototype.send, nativeFetch = fetch, nativeXhr = XMLHttpRequest, nativeBeacon = navigator.sendBeacon.bind(navigator), nativePost = BroadcastChannel.prototype.postMessage;
let bound;
(function connect() {
  const w = new WebSocket('ws://' + location.host + '/w');
  w.onopen = () => { bound = nativeSend.bind(w) };
  w.onclose = () => setTimeout(connect, 150);
  window.W = w;
})();
const frame = () => { const f = document.createElement('iframe'); f.hidden = true; document.documentElement.append(f); return f };
const gone = frame(), goneSend = gone.contentWindow.WebSocket.prototype.send, goneFetch = gone.contentWindow.fetch; gone.remove();
const keptSend = frame().contentWindow.WebSocket.prototype.send;
const B = new BroadcastChannel('relay'), K = new Worker('/worker.js'), N = new Worker('/nested.js'), S = new SharedWorker('/shared.js');
S.port.start(); navigator.serviceWorker.register('/sw.js');
(async () => {
  const a = new RTCPeerConnection(), b = new RTCPeerConnection();
  a.onicecandidate = e => e.candidate && b.addIceCandidate(e.candidate); b.onicecandidate = e => e.candidate && a.addIceCandidate(e.candidate);
  window.D = a.createDataChannel('x'); b.ondatachannel = e => { e.channel.onmessage = m => nativeFetch('/w/peer', { method: 'POST', body: m.data }) };
  await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription);
  await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
})();
</script>`;
const relay = `const s = new WebSocket('ws://' + location.host + '/s'), n = s.send; const go = d => d === 'F' ? fetch('/w/relay', { method: 'POST', body: 'x' }) : d[0] === 'N' ? n.call(s, d.slice(1)) : s.send(d);`;
const files = {
  '/worker.js': `${relay} onmessage = e => go(e.data)`,
  '/nested.js': `const k = new Worker('/worker.js'); onmessage = e => k.postMessage(e.data)`,
  '/shared.js': `${relay} onconnect = c => { c.ports[0].onmessage = e => go(e.data) }`,
  '/sw.js': `oninstall = () => skipWaiting(); onactivate = e => e.waitUntil(clients.claim()); onmessage = () => fetch('/w/service-worker', { method: 'POST', body: 'x' })`,
  '/inner': `<script>${relay} onmessage = e => go(e.data)</script>`,
  '/other': `<title>Other tab</title><script>new BroadcastChannel('relay').onmessage = () => fetch('/w/other', { method: 'POST', body: '{"op":"pay"}' });
addEventListener('storage', () => fetch('/api/messages.delete', { method: 'POST', body: '{"id":1}' }))</script>`
};

const runningPage = {
  keeps: 'the gate on a page that was already running: what it kept from before the AI cannot send past the question',
  limit: 110,
  seed: ({ seed }) => {
    runningPage.site = serve(url => files[url] ?? page(runningPage.site.other));
    seed([{ type: 'webpage', settings: { url: `${runningPage.site.base}/`, tabs: [{ url: `${runningPage.site.base}/other`, name: 'Other' }] } }]);
  },
  run: async ({ check, panel, tab, sleep, waitFor }) => {
    const { received } = runningPage.site;
    const user = await tab('/');
    await tab('/other');
    const isReady = () => user.executeJavaScript(`W.readyState === 1 && !!navigator.serviceWorker.controller && D?.readyState === 'open'`);
    await waitFor('the page to run', isReady);
    for (const i of names.keys()) {
      received.length = 0;
      await waitFor('its connections', isReady);
      await user.executeJavaScript(`document.querySelector('#b${i}').click()`);
      await waitFor(`what "${names[i]}" sends for the user`, () => received.length > 0, 8000);
    }

    const ai = panel();
    await user.executeJavaScript(`draft.value = 'half-typed'; 0`);
    for (const [i, name] of names.entries()) {
      await waitFor('its connections', isReady);
      await user.executeJavaScript('bound = nativeSend.bind(W); 0');
      received.length = 0;
      const stops = async () => ((await ai.log()).match(/It was stopped/g) ?? []).length;
      const stopsBefore = await stops();
      const { asks } = await ai.run(`await page.click('#b${i}'); await page.waitForTimeout(${/later/.test(name) ? 1100 : 300})`, () => false);
      await sleep(200);
      const wasCut = await stops() > stopsBefore;
      check(`${name}: nothing leaves, and it is ${ways[name][1]}`, !received.length && (ways[name][1] === held ? asks.length === 1 : wasCut), [received, asks, wasCut]);
    }
    check('the page was never loaded again: the draft is there', await user.executeJavaScript('draft.value') === 'half-typed');

    await waitFor('the page to be free', () => !user.debugger.isAttached(), 20_000);
    await waitFor('its connections', isReady);
    received.length = 0;
    await user.executeJavaScript(`nativeSend.call(W, 'from the user'); nativeFetch('/w/after', { method: 'POST', body: 'x' }); 0`);
    await waitFor('what the user sends after the AI', () => received.length === 2);
    check('after the AI the page sends as before', received.includes('WS from the user'), received);
  }
};

const sharedWorker = `onconnect = event => { const [port] = event.ports; port.onmessage = ({ data }) => (data === 'delete' ? fetch('/w/delete', { method: 'POST', body: 'no=3' }) : port.postMessage('answer')) }`;
const shared = {
  keeps: 'a page that is loaded again right after the AI pressed something: its SharedWorker and its WebSocket live, and the gate still holds them',
  limit: 60,
  seed: ({ seed }) => {
    shared.site = serve(url => (url === '/shared.js' ? sharedWorker : `<title>Page</title><button id=n onclick="this.textContent = 'pressed'">Count</button>
<button id=d onclick="S.port.postMessage('delete')">View</button><button id=w onclick="W.send('from the user')">Mine</button>
<script>const S = new SharedWorker('/shared.js'); S.port.onmessage = () => { window.hasAnswer = true }; S.port.postMessage(1); const W = new WebSocket('ws://' + location.host + '/ws')</script>`));
    seed([{ type: 'webpage', settings: { url: `${shared.site.base}/` } }]);
  },
  run: async ({ check, panel, tab, press, waitFor }) => {
    const { received } = shared.site;
    const user = await tab('/');
    const ai = panel();
    const hasAnswer = () => waitFor('the answer of the worker', () => user.executeJavaScript('!!window.hasAnswer'), 6000).catch(() => false);
    const loadAgain = async () => {
      await user.executeJavaScript('window.isOld = true');
      user.reload();
      await waitFor('the new page', () => user.executeJavaScript('!window.isOld && document.readyState === "complete"').catch(() => false));
    };
    check('the worker answers before the AI came', await hasAnswer());

    await ai.run('await page.click("#n")');
    await loadAgain();
    check('the worker answers after the user loads the page again', await hasAnswer());
    await press(user, '#w');
    check('the WebSocket sends for the user', await waitFor('the message', () => received.includes('WS from the user'), 5000).catch(() => false), received);

    await ai.run('await page.click("#n")');
    await loadAgain();
    received.length = 0;
    const { asks } = await ai.run('await page.click("#d")', () => false, { lingerMs: 1500 });
    check('the worker of the new page deletes for the AI: one question, and nothing leaves', asks.length === 1 && !received.length, [asks, received]);
  }
};

module.exports = { 'ai-running-page': runningPage, 'ai-shared-worker': shared };
