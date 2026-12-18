import { useEffect, useState } from 'preact/hooks';
import type { AppState, AppStore } from './store';

/** Subscribes a component to the store and returns the latest state. */
export function useAppState(store: AppStore): AppState {
  const [state, setState] = useState(store.getState());
  useEffect(() => {
    setState(store.getState());
    return store.subscribe(() => setState(store.getState()));
  }, [store]);
  return state;
}

/** True when keyboard focus is in a control that handles its own typing. */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
}
