import type { Doc } from './document';

/** Minimum number of undoable steps retained (Req 5.6). */
export const MIN_HISTORY_STEPS = 200;
export const DEFAULT_HISTORY_CAP = 500;

interface Step {
  label: string;
  /** Document state before the step was applied. */
  before: Doc;
  /** Document state after the step was applied. */
  after: Doc;
}

/**
 * Linear undo/redo over immutable Doc snapshots (Req 5). Snapshots share
 * structure, so keeping many is cheap. The cap is clamped to at least 200.
 */
export class History {
  private current: Doc;
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];
  private readonly cap: number;

  private gestureDepth = 0;
  private gestureBase: Doc | null = null;
  private gestureLabel = '';

  constructor(initial: Doc, cap: number = DEFAULT_HISTORY_CAP) {
    this.current = initial;
    this.cap = Math.max(MIN_HISTORY_STEPS, Math.floor(Number.isFinite(cap) ? cap : DEFAULT_HISTORY_CAP));
  }

  get doc(): Doc {
    return this.current;
  }
  get canUndo(): boolean {
    return this.gestureDepth === 0 && this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.gestureDepth === 0 && this.redoStack.length > 0;
  }
  get undoCount(): number {
    return this.undoStack.length;
  }
  get redoCount(): number {
    return this.redoStack.length;
  }

  /** Records `next` as one undoable step and clears redo. Inside a gesture, only updates the live doc. */
  commit(label: string, next: Doc): void {
    if (this.gestureDepth > 0) {
      this.current = next;
      this.gestureLabel = label;
      return;
    }
    this.push({ label, before: this.current, after: next });
    this.current = next;
  }

  beginGesture(): void {
    if (this.gestureDepth === 0) {
      this.gestureBase = this.current;
      this.gestureLabel = '';
    }
    this.gestureDepth++;
  }

  /** Ends the outermost gesture and records all its commits as a single step. */
  endGesture(): void {
    if (this.gestureDepth === 0) return;
    this.gestureDepth--;
    if (this.gestureDepth > 0) return;
    const base = this.gestureBase as Doc;
    this.gestureBase = null;
    if (this.current !== base) {
      this.push({ label: this.gestureLabel, before: base, after: this.current });
    }
  }

  undo(): Doc | null {
    if (!this.canUndo) return null;
    const step = this.undoStack.pop() as Step;
    this.redoStack.push(step);
    this.current = step.before;
    return this.current;
  }

  redo(): Doc | null {
    if (!this.canRedo) return null;
    const step = this.redoStack.pop() as Step;
    this.undoStack.push(step);
    this.current = step.after;
    return this.current;
  }

  private push(step: Step): void {
    this.undoStack.push(step);
    this.redoStack = [];
    if (this.undoStack.length > this.cap) {
      this.undoStack.splice(0, this.undoStack.length - this.cap);
    }
  }
}
