import { useEffect, useState } from 'react';
import { StatusBar, TopBar } from './components/Bars';
import { ConfirmHost } from './components/Confirm';
import { Sidebar, Stage } from './components/Layout';
import { EventsPanel, Login, Settings } from './components/Panels';
import { checkAuth, useLab } from './store';

function Toast() {
  const toast = useLab((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => { if (!toast) return; setVisible(true); const h = setTimeout(() => setVisible(false), 4500); return () => clearTimeout(h); }, [toast]);
  if (!toast || !visible) return null;
  return <div className={`toast ${toast.level}`} role="status">{toast.text}</div>;
}

export function App() {
  const authed = useLab((s) => s.authed);
  const ready = useLab((s) => !!s.workspace);
  const mode = useLab((s) => s.ui.mode);
  const [panel, setPanel] = useState<'settings' | 'events' | null>(null);
  useEffect(() => { void checkAuth(); }, []);

  if (authed === null) return null;
  if (!authed) return <Login />;
  return (
    <div className={`app mode-${mode}`}>
      {mode !== 'fullscreen' && <TopBar onSettings={() => setPanel('settings')} onEvents={() => setPanel('events')} />}
      <div className="body">
        {ready ? <><Stage /><Sidebar /></> : <main className="stage empty"><p>Conectando con el laboratorio…</p></main>}
        {panel === 'events' && <EventsPanel onClose={() => setPanel(null)} />}
      </div>
      {mode !== 'fullscreen' && <StatusBar onEvents={() => setPanel('events')} />}
      {panel === 'settings' && ready && <Settings onClose={() => setPanel(null)} />}
      <ConfirmHost />
      <Toast />
    </div>
  );
}
