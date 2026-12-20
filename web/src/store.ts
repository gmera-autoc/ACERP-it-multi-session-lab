// Estado centralizado de la consola. El estado de navegación vive en el servidor;
// aquí solo hay estado VISUAL (modalidad, orden, selección), persistido en
// localStorage, y un espejo de las sesiones. Los fotogramas no pasan por React.
import { useSyncExternalStore } from 'react';
import type { ClientMsg, LabEvent, LayoutMode, Metrics, ServerMsg, SessionState, ViewTier, WorkspaceConfig } from '../../shared/protocol';

export interface UiState {
  mode: LayoutMode;
  prevMode: LayoutMode;
  primaryId: string;
  fullscreenId: string;
  quadIds: string[];
  slotCount: 2 | 6 | 8;
  slotIds: string[];
  order: string[];
  sidebarOpen: boolean;
  gridShape: 'auto' | '5x3' | '3x5';
  selected: string[];
  focusedId: string;
  touchMode: Record<string, boolean>;
  zoom: Record<string, number>;
}

export interface LabState {
  ws: 'cerrado' | 'conectando' | 'abierto';
  authed: boolean | null;
  workspace?: WorkspaceConfig;
  sessions: Record<string, SessionState>;
  allowedHosts: string[];
  fixtures: string[];
  events: LabEvent[];
  metrics?: Metrics;
  rttMs?: number;
  ui: UiState;
  toast?: { text: string; level: 'info' | 'error'; at: number };
}

const ALL_IDS = Array.from({ length: 15 }, (_, i) => `s${String(i + 1).padStart(2, '0')}`);
const UI_KEY = 'msl.ui.v1';

function loadUi(): UiState {
  const def: UiState = {
    mode: 'single', prevMode: 'single', primaryId: 's01', fullscreenId: 's01', quadIds: ALL_IDS.slice(0, 4), slotCount: 6,
    slotIds: ALL_IDS.slice(0, 8), order: [...ALL_IDS], sidebarOpen: true, gridShape: 'auto', selected: [], focusedId: 's01', touchMode: {}, zoom: {},
  };
  try {
    const s = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
    if (s && typeof s === 'object') {
      const merged = { ...def, ...s } as UiState;
      if (!Array.isArray(merged.order) || merged.order.length !== 15 || !ALL_IDS.every((id) => merged.order.includes(id))) merged.order = def.order;
      return merged;
    }
  } catch { /* sin persistencia disponible */ }
  return def;
}

let state: LabState = { ws: 'cerrado', authed: null, sessions: {}, allowedHosts: [], fixtures: [], events: [], ui: loadUi() };
const listeners = new Set<() => void>();
const frameListeners = new Map<string, Set<(f: { data: string; w: number; h: number }) => void>>();
const lastFrames = new Map<string, { data: string; w: number; h: number }>();
const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let socket: WebSocket | null = null;
let ridSeq = 0;
let lastTiers = '';
let retry = 0;

function set(patch: Partial<LabState>) { state = { ...state, ...patch }; listeners.forEach((l) => l()); }

export function setUi(patch: Partial<UiState>) {
  const ui = { ...state.ui, ...patch };
  set({ ui });
  try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch { /* ignorar */ }
  syncView();
}

export function useLab<T>(sel: (s: LabState) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => sel(state));
}
export const getState = () => state;

export function onFrame(id: string, fn: (f: { data: string; w: number; h: number }) => void) {
  let set_ = frameListeners.get(id);
  if (!set_) { set_ = new Set(); frameListeners.set(id, set_); }
  set_.add(fn);
  const last = lastFrames.get(id);
  if (last) fn(last);
  return () => { set_!.delete(fn); };
}
export const lastFrame = (id: string) => lastFrames.get(id);

export function toast(text: string, level: 'info' | 'error' = 'info') { set({ toast: { text, level, at: Date.now() } }); }

// ----------------- transporte -----------------
export function connectSocket() {
  if (socket && socket.readyState <= 1) return;
  set({ ws: 'conectando' });
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  socket = ws;
  ws.onopen = () => { retry = 0; set({ ws: 'abierto' }); lastTiers = ''; syncView(); };
  ws.onclose = () => {
    set({ ws: 'cerrado' });
    pending.forEach((p) => p.reject(new Error('Conexión con el laboratorio cerrada'))); pending.clear();
    if (state.authed) setTimeout(connectSocket, Math.min(8000, 500 * 2 ** retry++));
  };
  ws.onmessage = (ev) => handle(JSON.parse(ev.data) as ServerMsg);
}

function handle(m: ServerMsg) {
  switch (m.t) {
    case 'hello': {
      const sessions: Record<string, SessionState> = {};
      m.sessions.forEach((s) => { sessions[s.id] = s; });
      set({ workspace: m.workspace, sessions, allowedHosts: m.allowedHosts, fixtures: m.fixtures, events: m.events });
      syncView();
      break;
    }
    case 'state': set({ sessions: { ...state.sessions, [m.s.id]: m.s } }); break;
    case 'workspace': set({ workspace: m.workspace }); syncView(); break;
    case 'frame': {
      const f = { data: m.data, w: m.w, h: m.h };
      lastFrames.set(m.id, f);
      frameListeners.get(m.id)?.forEach((fn) => fn(f));
      break;
    }
    case 'event': set({ events: [...state.events.slice(-299), m.e] }); break;
    case 'metrics': set({ metrics: m.m }); break;
    case 'pong': set({ rttMs: Date.now() - m.ts }); break;
    case 'result': {
      const p = pending.get(m.rid); pending.delete(m.rid);
      if (p) { if (m.ok) p.resolve(m.data); else p.reject(new Error(m.error || 'Operación fallida')); }
      break;
    }
  }
}

export function sendRaw(m: ClientMsg) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m)); }

/** Envía un comando y espera su resultado. */
export function call<T = unknown>(m: ClientMsg): Promise<T> {
  return new Promise((resolve, reject) => {
    if (socket?.readyState !== WebSocket.OPEN) { reject(new Error('Sin conexión con el laboratorio')); return; }
    const rid = `r${++ridSeq}`;
    pending.set(rid, { resolve: resolve as (v: unknown) => void, reject });
    socket.send(JSON.stringify({ ...m, rid }));
  });
}

setInterval(() => sendRaw({ t: 'ping', ts: Date.now() }), 3000);

// ----------------- visualización -----------------
export function activeIds(s: LabState = state): string[] {
  const n = s.workspace?.sessionCount ?? 0;
  const active = new Set(ALL_IDS.slice(0, n));
  return s.ui.order.filter((id) => active.has(id));
}

/** Sesiones mostradas en el área central según la modalidad. */
export function stageIds(s: LabState = state): string[] {
  const act = activeIds(s); const has = (id: string) => act.includes(id);
  const fill = (ids: string[], n: number) => {
    const out = [...new Set(ids.filter(has))].slice(0, n);
    for (const id of act) { if (out.length >= n) break; if (!out.includes(id)) out.push(id); }
    return out;
  };
  switch (s.ui.mode) {
    case 'single': return fill([s.ui.primaryId], 1);
    case 'fullscreen': return fill([s.ui.fullscreenId], 1);
    case 'quad': return fill(s.ui.quadIds, 4);
    case 'slots': return fill(s.ui.slotIds, s.ui.slotCount);
    case 'grid': return act;
  }
}

export function sidebarIds(s: LabState = state): string[] {
  if (s.ui.mode === 'fullscreen' || s.ui.mode === 'grid') return [];
  const st = new Set(stageIds(s));
  return activeIds(s).filter((id) => !st.has(id));
}

/** Niveles de transmisión (MSL-19): principal alto, 4 intermedio-alto, general bajo, miniaturas, ocultas suspendidas. */
export function computeTiers(s: LabState = state): Record<string, ViewTier> {
  const tiers: Record<string, ViewTier> = {};
  ALL_IDS.forEach((id) => { tiers[id] = 'hidden'; });
  const stage = stageIds(s);
  const stageTier: ViewTier = s.ui.mode === 'single' || s.ui.mode === 'fullscreen' ? 'high'
    : s.ui.mode === 'grid' ? (stage.length <= 4 ? 'medium' : 'low')
      : s.ui.mode === 'slots' && s.ui.slotCount === 2 ? 'high' : s.ui.mode === 'slots' && s.ui.slotCount === 8 ? 'low' : 'medium';
  stage.forEach((id) => { tiers[id] = stageTier; });
  if (s.ui.sidebarOpen) sidebarIds(s).forEach((id) => { tiers[id] = 'thumb'; });
  if (typeof document !== 'undefined' && document.hidden) ALL_IDS.forEach((id) => { tiers[id] = 'hidden'; });
  return tiers;
}

export function syncView() {
  const tiers = computeTiers();
  const key = JSON.stringify(tiers);
  if (key === lastTiers) return;
  if (socket?.readyState === WebSocket.OPEN) { lastTiers = key; sendRaw({ t: 'view', tiers }); }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => syncView());

// ----------------- acceso -----------------
export async function checkAuth() {
  const r = await fetch('/api/me', { credentials: 'same-origin' });
  set({ authed: r.ok });
  if (r.ok) connectSocket();
}
export async function login(token: string): Promise<string | null> {
  const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
  if (!r.ok) return r.status === 429 ? 'Demasiados intentos. Espere un minuto.' : 'Token de acceso inválido.';
  set({ authed: true }); connectSocket();
  return null;
}
export async function logout() {
  await fetch('/api/logout', { method: 'POST' });
  set({ authed: false }); socket?.close();
}

// ----------------- acciones de modalidad -----------------
export function setMode(mode: LayoutMode) {
  const ui = state.ui;
  if (mode === 'fullscreen') { setUi({ mode, prevMode: ui.mode === 'fullscreen' ? ui.prevMode : ui.mode, fullscreenId: ui.focusedId || ui.primaryId }); return; }
  setUi({ mode });
}
export function expand(id: string) {
  const ui = state.ui;
  setUi({ mode: 'fullscreen', prevMode: ui.mode === 'fullscreen' ? ui.prevMode : ui.mode, fullscreenId: id, focusedId: id });
}
export function exitFullscreen() { if (state.ui.mode === 'fullscreen') setUi({ mode: state.ui.prevMode === 'fullscreen' ? 'single' : state.ui.prevMode }); }

/** Coloca una sesión en una posición del área central (modo cuatro o personalizado). */
export function placeInSlot(slot: number, id: string) {
  const ui = state.ui;
  const key = ui.mode === 'slots' ? 'slotIds' : 'quadIds';
  const current = stageIds();
  const next = [...current];
  const existing = next.indexOf(id);
  if (existing >= 0) { next[existing] = next[slot]; }
  next[slot] = id;
  setUi({ [key]: next } as Partial<UiState>);
}

export function toggleSelected(id: string) {
  const sel = new Set(state.ui.selected);
  if (sel.has(id)) sel.delete(id); else sel.add(id);
  setUi({ selected: [...sel] });
}
