import { describe, expect, it, vi } from 'vitest';
import { createTauriFileAdapter, type TauriFileEnv } from './tauri-file';

function makeEnv(over: Partial<TauriFileEnv> = {}): TauriFileEnv {
  return {
    open: vi.fn().mockResolvedValue(null),
    save: vi.fn().mockResolvedValue(null),
    readTextFile: vi.fn().mockResolvedValue(''),
    writeTextFile: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

describe('createTauriFileAdapter', () => {
  it('opens a project file with filters and returns name and text', async () => {
    const env = makeEnv({
      open: vi.fn().mockResolvedValue('C:\\a\\b\\x.stratum.json'),
      readTextFile: vi.fn().mockResolvedValue('{"a":1}'),
    });
    const r = await createTauriFileAdapter(env).open('project');
    expect(r).toEqual({ name: 'x.stratum.json', text: '{"a":1}' });
    const opts = (env.open as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(opts.filters[0].extensions).toContain('stratum.json');
    expect(env.readTextFile).toHaveBeenCalledWith('C:\\a\\b\\x.stratum.json');
  });

  it('uses the tokens filter', async () => {
    const env = makeEnv();
    await createTauriFileAdapter(env).open('tokens');
    const opts = (env.open as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(opts.filters[0].extensions).toContain('tokens.json');
  });

  it('returns null when open is cancelled', async () => {
    const env = makeEnv();
    expect(await createTauriFileAdapter(env).open('project')).toBeNull();
    expect(env.readTextFile).not.toHaveBeenCalled();
  });

  it('wraps open and read failures', async () => {
    const a = makeEnv({ open: vi.fn().mockRejectedValue(new Error('boom')) });
    await expect(createTauriFileAdapter(a).open('project')).rejects.toThrow('Could not open file: boom');
    const b = makeEnv({
      open: vi.fn().mockResolvedValue('/x.json'),
      readTextFile: vi.fn().mockRejectedValue(new Error('denied')),
    });
    await expect(createTauriFileAdapter(b).open('project')).rejects.toThrow('Could not read file: denied');
  });

  it('saves text to the chosen path', async () => {
    const env = makeEnv({ save: vi.fn().mockResolvedValue('/out/p.stratum.json') });
    await createTauriFileAdapter(env).save('project', 'p.stratum.json', 'DATA');
    expect((env.save as ReturnType<typeof vi.fn>).mock.calls[0][0].defaultPath).toBe('p.stratum.json');
    expect(env.writeTextFile).toHaveBeenCalledWith('/out/p.stratum.json', 'DATA');
  });

  it('does nothing when save is cancelled', async () => {
    const env = makeEnv();
    await createTauriFileAdapter(env).save('tokens', 't.tokens.json', 'D');
    expect(env.writeTextFile).not.toHaveBeenCalled();
  });

  it('wraps save and write failures', async () => {
    const a = makeEnv({ save: vi.fn().mockRejectedValue(new Error('x')) });
    await expect(createTauriFileAdapter(a).save('project', 'n', 't')).rejects.toThrow('Could not save file: x');
    const b = makeEnv({
      save: vi.fn().mockResolvedValue('/p.json'),
      writeTextFile: vi.fn().mockRejectedValue(new Error('disk full')),
    });
    await expect(createTauriFileAdapter(b).save('project', 'n', 't')).rejects.toThrow('Could not write file: disk full');
  });
});
