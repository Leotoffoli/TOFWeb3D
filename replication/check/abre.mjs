// Opens a page in the Chrome of the tests and waits until its line of progress says that it has ended. Usage: node abre.mjs <devtools port> <url>
const [port, url] = process.argv.slice(2), tab = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json(); let last = '';
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let n = 0; const wait = new Map(); ws.onmessage = ({ data }) => { const m = JSON.parse(data); wait.get(m.id)?.(m.result); };
const run = (e) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: e, returnByValue: true } })); });
for (;;) { const v = (await run("document.getElementById('now')?.textContent+' | '+document.hidden"))?.result?.value ?? ''; if (v !== last) console.log(new Date().toTimeString().slice(0, 8), last = v); if (/Pronto|Parou/.test(v)) break; await new Promise((r) => setTimeout(r, 1000)); }
await fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`); process.exit(0);
