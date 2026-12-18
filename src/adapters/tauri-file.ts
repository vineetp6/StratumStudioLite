import type { FileAdapter, FileKind, OpenedFile } from './file';

interface DialogFilter {
  name: string;
  extensions: string[];
}
interface DialogOptions {
  filters: DialogFilter[];
  multiple?: boolean;
  directory?: boolean;
  defaultPath?: string;
}

/** The plugin functions used, injectable for tests. */
export interface TauriFileEnv {
  open: (o: DialogOptions) => Promise<string | string[] | null>;
  save: (o: DialogOptions) => Promise<string | null>;
  readTextFile: (path: string) => Promise<string>;
  writeTextFile: (path: string, data: string) => Promise<void>;
}

const FILTERS: Record<FileKind, DialogFilter[]> = {
  project: [{ name: 'Stratum project', extensions: ['stratum.json', 'json'] }],
  tokens: [{ name: 'Design tokens', extensions: ['tokens.json', 'json'] }],
};

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const baseName = (path: string): string => path.split(/[\\/]/).pop() || path;

async function defaultEnv(): Promise<TauriFileEnv> {
  const [dialog, fs] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ]);
  return {
    open: dialog.open as TauriFileEnv['open'],
    save: dialog.save as TauriFileEnv['save'],
    readTextFile: fs.readTextFile,
    writeTextFile: fs.writeTextFile,
  };
}

/** Tauri FileAdapter: native dialogs via plugin-dialog, I/O via plugin-fs. */
export function createTauriFileAdapter(env?: TauriFileEnv): FileAdapter {
  const getEnv = async (): Promise<TauriFileEnv> => env ?? defaultEnv();

  return {
    async open(kind: FileKind): Promise<OpenedFile | null> {
      const e = await getEnv();
      let picked: string | string[] | null;
      try {
        picked = await e.open({ filters: FILTERS[kind], multiple: false, directory: false });
      } catch (err) {
        throw new Error(`Could not open file: ${reason(err)}`, { cause: err });
      }
      const path = Array.isArray(picked) ? picked[0] : picked;
      if (!path) return null;
      try {
        return { name: baseName(path), text: await e.readTextFile(path) };
      } catch (err) {
        throw new Error(`Could not read file: ${reason(err)}`, { cause: err });
      }
    },

    async save(kind: FileKind, suggestedName: string, text: string): Promise<void> {
      const e = await getEnv();
      let path: string | null;
      try {
        path = await e.save({ filters: FILTERS[kind], defaultPath: suggestedName });
      } catch (err) {
        throw new Error(`Could not save file: ${reason(err)}`, { cause: err });
      }
      if (!path) return;
      try {
        await e.writeTextFile(path, text);
      } catch (err) {
        throw new Error(`Could not write file: ${reason(err)}`, { cause: err });
      }
    },
  };
}
