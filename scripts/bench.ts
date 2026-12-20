// MSL-20 / MSL-T05: medición de topologías de Chromium y escalado progresivo.
// Uso: npx tsx scripts/bench.ts [salida.json]
// Mide en el entorno real: RAM (RSS del árbol de procesos), CPU, tiempo de inicio,
// latencia entrada->fotograma, tráfico de transmisión y radio de impacto de un fallo.
import fs from 'node:fs';
import path from 'node:path';
import { ProcessSampler } from '../server/src/monitor/metrics';
import { LabClient, loginCookie, sleep, startTarget, startTestLab, evalIn, waitEval } from '../tests/helpers';

const TP = 4620;
const out = process.argv[2] || 'docs/05-testing/evidence/bench.json';
const sampler = new ProcessSampler();

interface Run { label: string; sessions: number; perBrowser: number; browsers: number; startMs: number; idleRssMB: number | null; streamRssMB: number | null; cpuIdlePct: number | null; cpuActivePct: number | null; latencyP50: number; latencyP95: number; kbPerSec: number; blastRadius: number; allLoggedIn: boolean; isolationOk: boolean }

const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };

async function measure(label: string, sessions: number, perBrowser: number): Promise<Run> {
  const env = await startTestLab(TP, { MSL_CONTEXTS_PER_BROWSER: String(perBrowser), MSL_CONNECT_CONCURRENCY: '4' });
  const { cookie } = await loginCookie(env.base);
  const c = await LabClient.open(env.base, cookie);
  try {
    env.lab.mgr.updateWorkspace({ sessionCount: sessions, defaultDeviceId: 'android' });
    env.lab.mgr.applyDefaultDevice();
    const ids = env.lab.mgr.active().map((s) => s.id);
    const t0 = Date.now();
    await c.call({ t: 'connectAll' });
    await Promise.all(ids.map((id) => c.waitState(id, (s) => s.url.includes('/login') && !s.loading, 60_000)));
    const startMs = Date.now() - t0;
    // Autenticación independiente de cada sesión (usuarios distintos).
    const users = ['recepcion', 'supervisor', 'tecnico01', 'tecnico02', 'almacen', 'cotizacion', 'calidad', 'admin', 'entrega', 'gerente', 'usuario11', 'usuario12', 'usuario13', 'usuario14', 'usuario15'];
    await Promise.all(ids.map((id, i) => evalIn(env.base, cookie, id, `(() => { document.querySelector('#usuario').value='${users[i]}'; document.querySelector('#clave').value='demo'; document.querySelector('#login-form').submit(); })()`)));
    const who = await Promise.all(ids.map((id) => waitEval(env.base, cookie, id, "document.querySelector('#welcome')?.textContent", (v) => !!v, 30_000)));
    const allLoggedIn = who.every((w, i) => String(w).endsWith(users[i]));
    const ls = await Promise.all(ids.map((id) => evalIn(env.base, cookie, id, "localStorage.getItem('msl-user')")));
    const isolationOk = new Set(ls).size === ids.length && ls.every((v, i) => String(v).startsWith(users[i] + '@'));
    await Promise.all(ids.map((id) => c.call({ t: 'navigate', id, url: `http://127.0.0.1:${TP}/clicks` })));
    await sleep(1500);
    sampler.sample(); await sleep(5000);
    const idle = sampler.sample();
    // Modo general: todas transmitiendo; s01 en alta calidad (pantalla que se opera).
    const tiers: Record<string, 'low' | 'high'> = {};
    ids.forEach((id) => { tiers[id] = sessions <= 4 ? 'high' : 'low'; }); tiers.s01 = 'high';
    c.send({ t: 'view', tiers });
    await sleep(1500);
    let bytes = 0;
    const onMsg = (raw: Buffer) => { bytes += raw.length; };
    c.ws.on('message', onMsg);
    sampler.sample();
    // Actividad: cada sesión recibe teclas a ~2 eventos/s durante 8 s.
    const lat: number[] = [];
    const tEnd = Date.now() + 8000;
    await evalIn(env.base, cookie, 's01', "document.getElementById('campo').focus()");
    for (const id of ids) await evalIn(env.base, cookie, id, "document.getElementById('campo').focus()");
    while (Date.now() < tEnd) {
      for (const id of ids.slice(1)) { c.input(id, { k: 'key', type: 'down', key: 'x', code: 'KeyX' }); c.input(id, { k: 'key', type: 'up', key: 'x', code: 'KeyX' }); }
      const before = c.frames.get('s01') ?? 0; const ts = Date.now();
      c.input('s01', { k: 'key', type: 'down', key: 'y', code: 'KeyY' }); c.input('s01', { k: 'key', type: 'up', key: 'y', code: 'KeyY' });
      while ((c.frames.get('s01') ?? 0) === before && Date.now() - ts < 2000) await sleep(2);
      lat.push(Date.now() - ts);
      await sleep(Math.max(0, 500 - (Date.now() - ts)));
    }
    const active = sampler.sample();
    c.ws.off('message', onMsg);
    const browsers = env.lab.pool.stats().browsers;
    // Radio de impacto: sesiones perdidas al terminar el navegador que aloja s01.
    await fetch(`${env.base}/api/test/kill-browser/s01`, { method: 'POST', headers: { cookie } });
    await sleep(1500);
    const blastRadius = ids.filter((id) => c.states.get(id)?.status === 'error').length;
    const r: Run = {
      label, sessions, perBrowser, browsers, startMs, idleRssMB: idle.labRssMB, streamRssMB: active.labRssMB, cpuIdlePct: idle.labCpuPct, cpuActivePct: active.labCpuPct,
      latencyP50: pct(lat, 0.5), latencyP95: pct(lat, 0.95), kbPerSec: Math.round(bytes / 1024 / 8), blastRadius, allLoggedIn, isolationOk,
    };
    console.log(JSON.stringify(r));
    return r;
  } finally {
    c.close(); await env.lab.stop(); fs.rmSync(env.dataDir, { recursive: true, force: true });
    await sleep(1000);
  }
}

const target = await startTarget(TP);
const runs: Run[] = [];
const meta = { date: new Date().toISOString(), cpus: (await import('node:os')).cpus().length, memTotalMB: Math.round((await import('node:os')).totalmem() / 1048576), node: process.version };
try {
  const only = process.env.BENCH_ONLY;
  if (!only || only === 'scale') for (const n of [2, 4, 8, 12, 15]) runs.push(await measure(`escala-${n}`, n, 15));
  if (!only || only === 'topology') for (const per of [5, 3, 1]) runs.push(await measure(`topologia-15x${per}`, 15, per));
} finally { target.kill(); }
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ meta, runs }, null, 2));
console.log('guardado', out);
