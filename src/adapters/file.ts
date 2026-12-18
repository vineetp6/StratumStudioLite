export type FileKind = 'project' | 'tokens';

export interface OpenedFile {
  readonly name: string;
  readonly text: string;
}

/**
 * File I/O. Methods reject with a descriptive Error when reading or writing fails.
 * They never touch the document; callers apply the result only on success.
 */
export interface FileAdapter {
  /** Resolves null when the user cancels. */
  open(kind: FileKind): Promise<OpenedFile | null>;
  /** Resolves when written (or null-op if the user cancels the save dialog). */
  save(kind: FileKind, suggestedName: string, text: string): Promise<void>;
}
