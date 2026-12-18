import type { FileAdapter, FileKind, OpenedFile } from './file';

/** Minimal shapes of the browser APIs used, so they can be injected in tests. */
interface ReadableHandle {
  getFile(): Promise<{ name: string; text(): Promise<string> }>;
}
interface WritableHandle {
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
interface PickerType {
  description: string;
  accept: Record<string, string[]>;
}
interface PickerOptions {
  types: PickerType[];
  multiple?: boolean;
  suggestedName?: string;
}

export interface BrowserFileEnv {
  showOpenFilePicker?: (o: PickerOptions) => Promise<ReadableHandle[]>;
  showSaveFilePicker?: (o: PickerOptions) => Promise<WritableHandle>;
  document?: Document;
  URL?: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
}

const TYPES: Record<FileKind, PickerType> = {
  project: { description: 'Stratum project', accept: { 'application/json': ['.json', '.stratum'] } },
  tokens: { description: 'Design tokens', accept: { 'application/json': ['.json'] } },
};
const ACCEPT: Record<FileKind, string> = {
  project: '.json,.stratum,application/json',
  tokens: '.json,application/json',
};

const isAbort = (e: unknown): boolean => e instanceof Error && e.name === 'AbortError';
const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function defaultEnv(): BrowserFileEnv {
  const w = globalThis as unknown as BrowserFileEnv;
  return {
    showOpenFilePicker: w.showOpenFilePicker?.bind(globalThis),
    showSaveFilePicker: w.showSaveFilePicker?.bind(globalThis),
    document: globalThis.document,
    URL: globalThis.URL,
  };
}

/** Browser FileAdapter: File System Access API with input/download fallback. */
export function createBrowserFileAdapter(env: BrowserFileEnv = defaultEnv()): FileAdapter {
  async function openWithPicker(kind: FileKind): Promise<OpenedFile | null> {
    let handles: ReadableHandle[];
    try {
      handles = await env.showOpenFilePicker!({ types: [TYPES[kind]], multiple: false });
    } catch (e) {
      if (isAbort(e)) return null;
      throw new Error(`Could not open file: ${reason(e)}`, { cause: e });
    }
    const handle = handles[0];
    if (!handle) return null;
    try {
      const file = await handle.getFile();
      return { name: file.name, text: await file.text() };
    } catch (e) {
      throw new Error(`Could not read file: ${reason(e)}`, { cause: e });
    }
  }

  function openWithInput(kind: FileKind): Promise<OpenedFile | null> {
    const doc = env.document;
    if (!doc) return Promise.reject(new Error('Could not open file: no file access available'));
    return new Promise((resolve, reject) => {
      const input = doc.createElement('input');
      input.type = 'file';
      input.accept = ACCEPT[kind];
      input.addEventListener('cancel', () => resolve(null));
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        file.text().then(
          (text) => resolve({ name: file.name, text }),
          (e: unknown) => reject(new Error(`Could not read file: ${reason(e)}`)),
        );
      });
      input.click();
    });
  }

  async function saveWithPicker(kind: FileKind, name: string, text: string): Promise<void> {
    let handle: WritableHandle;
    try {
      handle = await env.showSaveFilePicker!({ types: [TYPES[kind]], suggestedName: name });
    } catch (e) {
      if (isAbort(e)) return;
      throw new Error(`Could not save file: ${reason(e)}`, { cause: e });
    }
    try {
      const w = await handle.createWritable();
      await w.write(text);
      await w.close();
    } catch (e) {
      throw new Error(`Could not write file: ${reason(e)}`, { cause: e });
    }
  }

  function saveWithDownload(name: string, text: string): Promise<void> {
    const doc = env.document;
    const url = env.URL;
    if (!doc || !url) return Promise.reject(new Error('Could not save file: downloads unavailable'));
    try {
      const href = url.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = doc.createElement('a');
      a.href = href;
      a.download = name;
      a.click();
      url.revokeObjectURL(href);
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(new Error(`Could not write file: ${reason(e)}`));
    }
  }

  return {
    open: (kind) => (env.showOpenFilePicker ? openWithPicker(kind) : openWithInput(kind)),
    save: (kind, name, text) =>
      env.showSaveFilePicker ? saveWithPicker(kind, name, text) : saveWithDownload(name, text),
  };
}
