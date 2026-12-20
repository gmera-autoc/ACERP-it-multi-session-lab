// Métricas MEDIDAS del árbol de procesos del laboratorio (servidor + Chromium)
// leyendo /proc. Si /proc no existe se informan ceros y no se inventan valores.
import fs from 'node:fs';
import os from 'node:os';

const CLK_TCK = 100; // USER_HZ estándar en Linux

interface ProcInfo { pid: number; ppid: number; rssKB: number; cpuTicks: number; comm: string }

function readProcs(): ProcInfo[] {
  let pids: string[];
  try { pids = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)); } catch { return []; }
  const out: ProcInfo[] = [];
  for (const p of pids) {
    try {
      const stat = fs.readFileSync(`/proc/${p}/stat`, 'utf8');
      const close = stat.lastIndexOf(')');
      const comm = stat.slice(stat.indexOf('(') + 1, close);
      const f = stat.slice(close + 2).split(' ');
      // f[0]=state f[1]=ppid ... f[11]=utime f[12]=stime ; f[21]=rss (páginas)
      out.push({ pid: Number(p), ppid: Number(f[1]), cpuTicks: Number(f[11]) + Number(f[12]), rssKB: Number(f[21]) * 4, comm });
    } catch { /* el proceso terminó */ }
  }
  return out;
}

function descendants(root: number, procs: ProcInfo[]): ProcInfo[] {
  const byParent = new Map<number, ProcInfo[]>();
  for (const p of procs) { const l = byParent.get(p.ppid) ?? []; l.push(p); byParent.set(p.ppid, l); }
  const res: ProcInfo[] = []; const stack = [root];
  while (stack.length) {
    const id = stack.pop()!;
    for (const c of byParent.get(id) ?? []) { res.push(c); stack.push(c.pid); }
  }
  return res;
}

function memAvailableMB(): number {
  try {
    const m = /MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'));
    if (m) return Math.round(Number(m[1]) / 1024);
  } catch { /* sin /proc */ }
  return Math.round(os.freemem() / 1048576);
}

export class ProcessSampler {
  private last?: { ticks: number; at: number };
  constructor(private rootPid = process.pid) {}

  sample(): { labRssMB: number | null; browsersRssMB: number | null; labCpuPct: number | null; memTotalMB: number; memAvailableMB: number; loadAvg1: number | null; cpuCount: number } {
    const procs = readProcs();
    const hasProc = procs.length > 0;
    const loadAvg1 = process.platform === 'win32' ? null : Math.round(os.loadavg()[0] * 100) / 100;
    if (!hasProc) return { labRssMB: null, browsersRssMB: null, labCpuPct: null, memTotalMB: Math.round(os.totalmem() / 1048576), memAvailableMB: memAvailableMB(), loadAvg1, cpuCount: os.cpus().length };
    const self = procs.find((p) => p.pid === this.rootPid);
    const kids = descendants(this.rootPid, procs);
    const all = self ? [self, ...kids] : kids;
    const ticks = all.reduce((a, p) => a + p.cpuTicks, 0);
    const now = Date.now();
    let cpu = 0;
    if (this.last && now > this.last.at) cpu = ((ticks - this.last.ticks) / CLK_TCK) / ((now - this.last.at) / 1000) * 100;
    this.last = { ticks, at: now };
    return {
      labRssMB: Math.round(all.reduce((a, p) => a + p.rssKB, 0) / 1024),
      browsersRssMB: Math.round(kids.filter((p) => /chrom|headless/i.test(p.comm)).reduce((a, p) => a + p.rssKB, 0) / 1024),
      labCpuPct: Math.max(0, Math.round(cpu)),
      memTotalMB: Math.round(os.totalmem() / 1048576),
      memAvailableMB: memAvailableMB(),
      loadAvg1,
      cpuCount: os.cpus().length,
    };
  }
}
