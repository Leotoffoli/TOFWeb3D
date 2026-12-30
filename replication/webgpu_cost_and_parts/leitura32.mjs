// Item D of PROTOCOL.md. Usage: node leitura32.mjs <out dir> <file.TopVoxel>...   residual read every 2, 5 and 10 iterations
import fs from 'node:fs'; import path from 'node:path'; import { gpu, problem, BandSimp } from '../verification/lib.mjs'; const [dir, ...files] = process.argv.slice(2), device = await gpu(); fs.mkdirSync(dir, { recursive: true });
for (const file of files) { const id = path.basename(file).replace(/^thingi_|\.TopVoxel$/g, ''), out = `${dir}/${id}.json`; if (fs.existsSync(out)) continue; const r = { id, when: new Date().toISOString() };
  { const o = new BandSimp(device, problem(file), {}); await o.step({ tol: 1e-3, maxit: 4 }); o.destroy(); } // the shaders of this grid are compiled before the first timed run
  for (const check of (process.env.ORDER ?? "2,5,10").split(",").map(Number)) { await device.queue.onSubmittedWorkDone(); const t = performance.now(), o = new BandSimp(device, problem(file), { check }); let cg = 0, miss = 0, q; for (let k = 0; k < 60; k++) { q = await o.step({ tol: 1e-3, maxit: 300 }); cg += q.cg; miss += q.relres > 1e-3; } await device.queue.onSubmittedWorkDone(); r[check] = { seconds: (performance.now() - t) / 1000, cg, miss, c: q.c }; o.destroy(); }
  fs.writeFileSync(out, JSON.stringify(r)); console.log(id, ...[2, 5, 10].map((k) => `${k}: ${r[k].seconds.toFixed(2)} s ${r[k].cg} it C ${r[k].c.toFixed(5)} |`)); }
process.exit(0);
