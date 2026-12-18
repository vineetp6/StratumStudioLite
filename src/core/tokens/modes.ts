import { err, ok, type Result } from '../result';
import type { ModeId, TokenSet, TokenValue } from './types';

export type ModeError =
  | { kind: 'duplicate-mode'; mode: ModeId }
  | { kind: 'unknown-mode'; mode: ModeId };

const hasMode = (set: TokenSet, id: ModeId) => set.modes.some((m) => m.id === id);

/** Adds a mode. The number of modes is unlimited; ids must be unique. */
export function createMode(set: TokenSet, id: ModeId, name: string): Result<TokenSet, ModeError> {
  if (hasMode(set, id)) return err({ kind: 'duplicate-mode', mode: id });
  return ok({ ...set, modes: [...set.modes, { id, name }], overrides: { ...set.overrides, [id]: {} } });
}

/** Changes a mode's display name. Its id, and so its overrides, are unchanged. */
export function renameMode(set: TokenSet, id: ModeId, name: string): Result<TokenSet, ModeError> {
  if (!hasMode(set, id)) return err({ kind: 'unknown-mode', mode: id });
  return ok({ ...set, modes: set.modes.map((m) => (m.id === id ? { ...m, name } : m)) });
}

/**
 * Removes a mode and its overrides. If it was active, the first remaining mode becomes
 * active (or the active id is left as-is when no modes remain; resolve then uses defaults).
 */
export function deleteMode(set: TokenSet, id: ModeId): Result<TokenSet, ModeError> {
  if (!hasMode(set, id)) return err({ kind: 'unknown-mode', mode: id });
  const modes = set.modes.filter((m) => m.id !== id);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { [id]: _removed, ...overrides } = set.overrides;
  const activeMode = set.activeMode === id && modes.length > 0 ? modes[0].id : set.activeMode;
  return ok({ ...set, modes, overrides, activeMode });
}

/** Sets a per-mode override for the token at `path`. */
export function setOverride(
  set: TokenSet,
  mode: ModeId,
  path: string,
  value: TokenValue,
): Result<TokenSet, ModeError> {
  if (!hasMode(set, mode)) return err({ kind: 'unknown-mode', mode });
  return ok({ ...set, overrides: { ...set.overrides, [mode]: { ...set.overrides[mode], [path]: value } } });
}

/** Removes a per-mode override so the token falls back to its default value. */
export function clearOverride(set: TokenSet, mode: ModeId, path: string): Result<TokenSet, ModeError> {
  if (!hasMode(set, mode)) return err({ kind: 'unknown-mode', mode });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { [path]: _removed, ...rest } = set.overrides[mode] ?? {};
  return ok({ ...set, overrides: { ...set.overrides, [mode]: rest } });
}

/** Switches the active mode. */
export function setActiveMode(set: TokenSet, mode: ModeId): Result<TokenSet, ModeError> {
  if (!hasMode(set, mode)) return err({ kind: 'unknown-mode', mode });
  return ok({ ...set, activeMode: mode });
}
