import type { AppState, AppStore } from './store';

const TOOL_NAME: Record<AppState['tool'], string> = {
  select: 'Select',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  frame: 'Frame',
  text: 'Text',
  pen: 'Pen',
};

export function StatusBar({ store, state, dirty }: { store: AppStore; state: AppState; dirty: boolean }) {
  const notice = state.notices[state.notices.length - 1];
  return (
    <div class="flex items-center gap-3 border-t bg-neutral-900 px-3 py-1 text-[11px] text-neutral-300" role="status" aria-live="polite">
      <span>{Math.round(state.viewport.scale * 100)}%</span>
      <span>Tool: {TOOL_NAME[state.tool]}</span>
      <span>{state.doc.selection.length} selected</span>
      {state.doc.scratchpad && <span class="text-amber-300">Scratchpad: layout paused</span>}
      <span class="flex-1 truncate">
        {notice && (
          <span class={notice.kind === 'error' ? 'text-red-300' : 'text-neutral-100'}>
            {notice.message}{' '}
            <button type="button" class="underline" onClick={() => store.dismissNotice(notice.id)}>Dismiss</button>
          </span>
        )}
      </span>
      <span>{state.fileName}{dirty ? ' \u2022' : ''}</span>
    </div>
  );
}
