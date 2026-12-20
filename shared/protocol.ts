// Contratos compartidos entre consola (web) y servidor del laboratorio.
// Cualquier cambio aquí es un cambio de contrato: actualizar docs/03-architecture.

export const MAX_SESSIONS = 15;

export type SessionStatus =
  | 'desconectada' | 'conectando' | 'conectada' | 'cargando' | 'activa'
  | 'inactiva' | 'error' | 'reconectando' | 'finalizada';

/** Nivel de transmisión visual solicitado por la consola para una sesión. */
export type ViewTier = 'high' | 'medium' | 'low' | 'thumb' | 'hidden';

export type Environment = 'desarrollo' | 'pruebas' | 'qa' | 'preproduccion';

export type LayoutMode = 'single' | 'quad' | 'grid' | 'fullscreen' | 'slots';

export interface DeviceConfig {
  profileId: string;
  width: number;
  height: number;
  dpr: number;
  isMobile: boolean;
  hasTouch: boolean;
  userAgent?: string;
  orientation: 'portrait' | 'landscape';
}

export interface SessionConfig {
  id: string;          // "s01".."s15", estable
  index: number;       // 1..15
  name: string;
  profile: string;     // perfil funcional (Recepción, Técnico…); nunca credenciales
  urlOverride?: string;
  device: DeviceConfig;
  autoRefreshSec: number; // 0 = desactivado (por defecto)
}

export interface SessionState extends SessionConfig {
  status: SessionStatus;
  url: string;          // saneada: sin valores de parámetros ni fragmento
  title: string;
  loading: boolean;
  error?: string;
  httpStatus?: number;
  browserId?: string;
  lastInputAt?: number;
  connectedAt?: number;
  canGoBack?: boolean;
  pendingDialog?: { type: string; message: string };
  pendingFileChooser?: boolean;
  needsRestart?: boolean;
}

export interface WorkspaceConfig {
  projectName: string;
  workspaceName: string;
  baseUrl: string;
  environment: Environment;
  sessionCount: number;
  defaultDeviceId: string;
  layout: LayoutMode;
  refreshConcurrency: number;
  testId: string;
}

export interface LabEvent {
  ts: string;
  sessionId?: string;
  type: 'inicio' | 'conexion' | 'desconexion' | 'refresco' | 'navegacion' | 'error'
    | 'reconexion' | 'recuperacion' | 'captura' | 'reinicio' | 'seguridad' | 'sistema' | 'descarga' | 'configuracion';
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface Metrics {
  ts: number;
  uptimeSec: number;
  cpuCount: number;
  loadAvg1: number | null;   // null = no disponible en este sistema operativo (p. ej. Windows)
  memTotalMB: number;
  memAvailableMB: number;
  labRssMB: number | null;        // servidor + navegadores (árbol de procesos); null si no hay /proc
  browsersRssMB: number | null;
  labCpuPct: number | null;       // % de un núcleo, árbol de procesos; null si no hay /proc
  browsers: number;
  contexts: number;
  sessions: { configured: number; connected: number; disconnected: number; error: number; active: number };
}

export type InputEvent =
  | { k: 'mouse'; type: 'down' | 'up' | 'move'; x: number; y: number; button: 'left' | 'middle' | 'right' | 'none'; clickCount: number; mods: number }
  | { k: 'wheel'; x: number; y: number; dx: number; dy: number; mods: number }
  | { k: 'key'; type: 'down' | 'up'; key: string; code: string }
  | { k: 'text'; text: string }
  | { k: 'touch'; type: 'start' | 'move' | 'end'; x: number; y: number };

export type SessionAction =
  | 'connect' | 'disconnect' | 'reload' | 'back' | 'forward' | 'stop'
  | 'reconnect' | 'recover' | 'restart' | 'rotate';

export type ClientMsg =
  | { t: 'connectAll'; rid?: string }
  | { t: 'disconnectAll'; rid?: string }
  | { t: 'action'; id: string; action: SessionAction; force?: boolean; rid?: string }
  | { t: 'reloadMany'; ids: string[]; force?: boolean; rid?: string }
  | { t: 'navigate'; id: string; url: string; rid?: string }
  | { t: 'input'; id: string; ev: InputEvent }
  | { t: 'view'; tiers: Record<string, ViewTier> }
  | { t: 'capture'; ids: string[]; testId?: string; rid?: string }
  | { t: 'autoRefresh'; id: string; sec: number; rid?: string }
  | { t: 'fileChoose'; id: string; file: string | null; rid?: string }
  | { t: 'dialog'; id: string; accept: boolean; text?: string; rid?: string }
  | { t: 'updateSession'; id: string; patch: Partial<Pick<SessionConfig, 'name' | 'profile' | 'urlOverride' | 'device'>>; rid?: string }
  | { t: 'updateWorkspace'; patch: Partial<WorkspaceConfig>; rid?: string }
  | { t: 'ping'; ts: number };

export interface EvidenceRecord {
  id: string;
  testId: string;
  ts: string;
  sessionId: string;
  sessionIndex: number;
  sessionName: string;
  profile: string;
  environment: Environment;
  project: string;
  url: string;
  file: string;
  sha256: string;
  width: number;
  height: number;
}

export type ServerMsg =
  | { t: 'hello'; workspace: WorkspaceConfig; sessions: SessionState[]; allowedHosts: string[]; fixtures: string[]; events: LabEvent[]; serverTime: number }
  | { t: 'state'; s: SessionState }
  | { t: 'workspace'; workspace: WorkspaceConfig }
  | { t: 'frame'; id: string; data: string; w: number; h: number; ts: number }
  | { t: 'event'; e: LabEvent }
  | { t: 'metrics'; m: Metrics }
  | { t: 'result'; rid: string; ok: boolean; data?: unknown; error?: string }
  | { t: 'pong'; ts: number };
