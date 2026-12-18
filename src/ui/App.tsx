import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Autosaver } from '../adapters/autosave';
import type { FileAdapter } from '../adapters/file';
import { createEnvironment, type Environment } from '../adapters/environment';
import type { AutosaveEntry } from '../adapters/storage';
import type { TokenSet } from '../core/tokens';
import { CanvasView } from './CanvasView';
import { loadSavedTokens, openFromDisk, saveTokens, saveToDisk } from './files';
import { isTypingTarget, useAppState } from './hooks';
import { LayersPanel } from './LayersPanel';
import { SidePanel } from './SidePanel';
import { StatusBar } from './StatusBar';
import { AppStore, type ToolId } from './store';
import { Toolbar } from './Toolbar';

const TOOL_KEYS: Record<string, ToolId> = { v: 'select', r: 'rect', o: 'ellipse', f: 'frame', t: 'text', p: 'pen' };

const isTokenSet = (v: unknown): v is TokenSet => {
  const t = v as Partial<TokenSet> | null;
  return !!t && typeof t === 'object' && typeof t.tokens === 'object' && Array.isArray(t.modes) && typeof t.activeMode === 'string' && typeof t.overrides === 'object';
};

const unavailable: FileAdapter = {
  open: () => Promise.reject(new Error('File access is still starting. Try again in a moment.')),
  save: () => Promise.reject(new Error('File access is still starting. Try again in a moment.')),
};

const DOC_ID = 'default';

export function App({ store: injected }: { store?: AppStore }) {
  const store = useMemo(() => injected ?? new AppStore({ tokens: loadSavedTokens(isTokenSet) }), [injected]);
  const state = useAppState(store);
  const [env, setEnv] = useState<Environment | null>(null);
  const [cleanRevision, setCleanRevision] = useState(0);
  const [confirm, setConfirm] = useState<null | { action: () => void }>(null);
  const [recovery, setRecovery] = useState<AutosaveEntry | null>(null);
  const autosaver = useRef<Autosaver | null>(null);
  const dirty = state.revision !== cleanRevision;

  // Environment and autosave.
  useEffect(() => {
    let cancelled = false;
    createEnvironment({ onNotice: (m) => store.notify('info', m) }).then(
      (e) => {
        if (cancelled) return;
        setEnv(e);
        const a = new Autosaver({
          storage: e.storage,
          documentId: DOC_ID,
          getDoc: () => store.doc,
          getSerializeOptions: () => ({ name: store.getState().fileName, stateVars: store.getState().stateVars }),
          onNotice: (m) => store.notify('error', m),
        });
        autosaver.current = a;
        void a.findRecovery(undefined).then((entry) => {
          if (!cancelled && entry) setRecovery(entry);
        });
      },
      (e: unknown) => store.notify('error', `Storage unavailable: ${e instanceof Error ? e.message : String(e)}`),
    );
    return () => {
      cancelled = true;
      autosaver.current?.dispose();
      autosaver.current = null;
    };
  }, [store]);

  useEffect(() => {
    if (dirty) autosaver.current?.markDirty();
  }, [state.revision, dirty, env]);

  useEffect(() => {
    saveTokens(state.tokens);
  }, [state.tokens]);

  const markClean = () => setCleanRevision(store.getState().revision);

  const guarded = (action: () => void) => (dirty ? setConfirm({ action }) : action());

  const doNew = () =>
    guarded(() => {
      store.newDocument();
      void autosaver.current?.markSaved();
      markClean();
    });
  const doOpen = () => {
    if (!env) return;
    guarded(() => {
      void openFromDisk(store, env.file).then((ok) => {
        if (!ok) return;
        void autosaver.current?.markSaved();
        markClean();
      });
    });
  };
  const doSave = () => {
    if (!env) return;
    void saveToDisk(store, env.file).then((ok) => {
      if (!ok) return;
      void autosaver.current?.markSaved();
      markClean();
    });
  };

  // Always point the shortcut handler at the latest closures.
  const actions = useRef({ doNew, doOpen, doSave });
  actions.current = { doNew, doOpen, doSave };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const typing = isTypingTarget(e.target);
      if (mod && ['s', 'o', 'n'].includes(key)) {
        e.preventDefault();
        if (key === 's') actions.current.doSave();
        else if (key === 'o') actions.current.doOpen();
        else actions.current.doNew();
        return;
      }
      if (typing) return;
      if (mod) {
        if (key === 'z') store[e.shiftKey ? 'redo' : 'undo']();
        else if (key === 'y') store.redo();
        else if (key === 'd') store.duplicateSelection();
        else if (key === 'g') store[e.shiftKey ? 'ungroupSelection' : 'groupSelection']();
        else return;
        e.preventDefault();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        store.deleteSelection();
      } else if (e.key === 'Escape') {
        if (store.getState().tool !== 'pen') {
          store.setTool('select');
          store.setSelection([]);
        }
      } else if (e.shiftKey && e.key === ')') store.resetZoom();
      else if (e.shiftKey && e.key === '!') store.fit();
      else if (!e.altKey && !e.shiftKey && key in TOOL_KEYS) store.setTool(TOOL_KEYS[key]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  const restore = () => {
    if (!recovery) return;
    if (store.openProject(recovery.data, 'Recovered').ok) {
      setCleanRevision(-1); // recovered work is unsaved
      store.notify('info', 'Recovered your last autosave. Save it to keep it.');
    }
    setRecovery(null);
  };
  const discardRecovery = () => {
    setRecovery(null);
    void autosaver.current?.markSaved();
  };

  return (
    <div class="flex h-screen flex-col bg-neutral-100 text-neutral-900">
      <Toolbar store={store} state={state} fileReady={env !== null} onNew={doNew} onOpen={doOpen} onSave={doSave} />
      {recovery && (
        <div role="alertdialog" aria-label="Recover work" class="flex items-center gap-2 bg-amber-100 px-3 py-1.5 text-xs">
          <span>Unsaved work from {new Date(recovery.savedAt).toLocaleString()} was found.</span>
          <button type="button" class="rounded bg-amber-600 px-2 py-0.5 text-white" onClick={restore}>Restore</button>
          <button type="button" class="rounded border border-amber-600 px-2 py-0.5" onClick={discardRecovery}>Discard</button>
        </div>
      )}
      {confirm && (
        <div role="alertdialog" aria-label="Discard changes" class="flex items-center gap-2 bg-amber-100 px-3 py-1.5 text-xs">
          <span>This document has unsaved changes. Discard them?</span>
          <button
            type="button"
            class="rounded bg-amber-600 px-2 py-0.5 text-white"
            onClick={() => {
              const a = confirm.action;
              setConfirm(null);
              a();
            }}
          >
            Discard
          </button>
          <button type="button" class="rounded border border-amber-600 px-2 py-0.5" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}
      <div class="flex min-h-0 flex-1">
        <aside class="w-52 shrink-0 border-r bg-white">
          <LayersPanel store={store} state={state} />
        </aside>
        <main class="min-w-0 flex-1">
          <CanvasView store={store} state={state} />
        </main>
        <aside class="w-80 shrink-0 border-l bg-white">
          <SidePanel store={store} state={state} file={env?.file ?? unavailable} />
        </aside>
      </div>
      <StatusBar store={store} state={state} dirty={dirty} />
    </div>
  );
}
