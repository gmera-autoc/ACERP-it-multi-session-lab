// Registro de eventos del laboratorio. Nunca recibe contenido tecleado ni
// credenciales: los mensajes se construyen en el servidor con URLs saneadas.
import fs from 'node:fs';
import path from 'node:path';
import type { LabEvent } from '../../../shared/protocol';

export class EventLog {
  private buf: LabEvent[] = [];
  private listeners = new Set<(e: LabEvent) => void>();
  private file?: string;

  constructor(dataDir?: string, private max = 1000) {
    if (dataDir) {
      fs.mkdirSync(dataDir, { recursive: true });
      this.file = path.join(dataDir, 'events.jsonl');
    }
  }

  add(type: LabEvent['type'], message: string, sessionId?: string, level: LabEvent['level'] = 'info'): LabEvent {
    const e: LabEvent = { ts: new Date().toISOString(), type, level, message: message.slice(0, 400), ...(sessionId ? { sessionId } : {}) };
    this.buf.push(e);
    if (this.buf.length > this.max) this.buf.splice(0, this.buf.length - this.max);
    if (this.file) fs.appendFile(this.file, JSON.stringify(e) + '\n', () => {});
    for (const l of this.listeners) l(e);
    return e;
  }

  recent(n = 100): LabEvent[] { return this.buf.slice(-n); }
  all(): LabEvent[] { return [...this.buf]; }
  onEvent(fn: (e: LabEvent) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}
