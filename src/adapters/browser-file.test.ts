import { describe, expect, it, vi } from 'vitest';
import { createBrowserFileAdapter, type BrowserFileEnv } from './browser-file';

const abort = () => Object.assign(new Error('cancelled'), { name: 'AbortError' });

describe('browser FileAdapter (File System Access)', () => {
  it('opens a file via the picker', async () => {
    const env: BrowserFileEnv = {
      showOpenFilePicker: async () => [
        { getFile: async () => ({ name: 'a.json', text: async () => '{"x":1}' }) },
      ],
    };
    expect(await createBrowserFileAdapter(env).open('project')).toEqual({ name: 'a.json', text: '{"x":1}' });
  });

  it('returns null when the user cancels open', async () => {
    const env: BrowserFileEnv = { showOpenFilePicker: async () => Promise.reject(abort()) };
    expect(await createBrowserFileAdapter(env).open('tokens')).toBeNull();
  });

  it('rejects with a descriptive error when reading fails', async () => {
    const env: BrowserFileEnv = {
      showOpenFilePicker: async () => [
        { getFile: async () => ({ name: 'a.json', text: async () => Promise.reject(new Error('disk')) }) },
      ],
    };
    await expect(createBrowserFileAdapter(env).open('project')).rejects.toThrow(/Could not read file: disk/);
  });

  it('writes text through the save picker', async () => {
    const write = vi.fn(async () => {});
    const close = vi.fn(async () => {});
    const env: BrowserFileEnv = {
      showSaveFilePicker: async () => ({ createWritable: async () => ({ write, close }) }),
    };
    await createBrowserFileAdapter(env).save('project', 'p.json', 'hello');
    expect(write).toHaveBeenCalledWith('hello');
    expect(close).toHaveBeenCalled();
  });

  it('treats save cancel as a no-op and surfaces write failures', async () => {
    await expect(
      createBrowserFileAdapter({ showSaveFilePicker: async () => Promise.reject(abort()) }).save('project', 'p', 't'),
    ).resolves.toBeUndefined();
    const env: BrowserFileEnv = {
      showSaveFilePicker: async () => ({
        createWritable: async () => ({ write: async () => Promise.reject(new Error('full')), close: async () => {} }),
      }),
    };
    await expect(createBrowserFileAdapter(env).save('project', 'p', 't')).rejects.toThrow(/Could not write file: full/);
  });
});

describe('browser FileAdapter (fallback)', () => {
  function fakeDoc() {
    const listeners: Record<string, () => void> = {};
    const input = {
      type: '',
      accept: '',
      files: undefined as unknown,
      addEventListener: (n: string, f: () => void) => (listeners[n] = f),
      click: vi.fn(),
    };
    const anchor = { href: '', download: '', click: vi.fn() };
    const doc = { createElement: (t: string) => (t === 'input' ? input : anchor) } as unknown as Document;
    return { doc, input, anchor, listeners };
  }

  it('reads the selected file from an input element', async () => {
    const { doc, input, listeners } = fakeDoc();
    const p = createBrowserFileAdapter({ document: doc }).open('project');
    input.files = [{ name: 'b.json', text: async () => 'body' }];
    listeners.change!();
    expect(await p).toEqual({ name: 'b.json', text: 'body' });
    expect(input.type).toBe('file');
  });

  it('returns null on input cancel and rejects on read failure', async () => {
    const a = fakeDoc();
    const p = createBrowserFileAdapter({ document: a.doc }).open('tokens');
    a.listeners.cancel!();
    expect(await p).toBeNull();

    const b = fakeDoc();
    const q = createBrowserFileAdapter({ document: b.doc }).open('tokens');
    b.input.files = [{ name: 'x', text: async () => Promise.reject(new Error('bad')) }];
    b.listeners.change!();
    await expect(q).rejects.toThrow(/Could not read file: bad/);
  });

  it('downloads via an anchor and reports failures', async () => {
    const { doc, anchor } = fakeDoc();
    const url = { createObjectURL: vi.fn(() => 'blob:1'), revokeObjectURL: vi.fn() };
    await createBrowserFileAdapter({ document: doc, URL: url }).save('project', 'p.json', 'txt');
    expect(anchor.download).toBe('p.json');
    expect(anchor.click).toHaveBeenCalled();
    expect(url.revokeObjectURL).toHaveBeenCalledWith('blob:1');

    const bad = { createObjectURL: () => { throw new Error('nope'); }, revokeObjectURL: vi.fn() };
    await expect(
      createBrowserFileAdapter({ document: doc, URL: bad }).save('project', 'p', 't'),
    ).rejects.toThrow(/Could not write file: nope/);
  });
});
