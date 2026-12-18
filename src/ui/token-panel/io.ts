import type { FileAdapter } from '../../adapters/file';
import { err, ok, type Result } from '../../core/result';
import { exportDtcg, importDtcg, type TokenSet } from '../../core/tokens';

/** Reads a DTCG file. Any malformed entry rejects the whole import, leaving the caller's set untouched. */
export async function importTokensFile(file: FileAdapter): Promise<Result<TokenSet | null, string[]>> {
  let opened;
  try {
    opened = await file.open('tokens');
  } catch (e) {
    return err([`Could not read file: ${(e as Error).message}`]);
  }
  if (!opened) return ok(null); // cancelled
  const { set, errors } = importDtcg(opened.text);
  if (errors.length > 0) {
    return err(errors.map((e) => (e.path ? `${e.path}: ${e.reason}` : e.reason)));
  }
  return ok(set);
}

/** Writes the token set as DTCG JSON. */
export async function exportTokensFile(file: FileAdapter, set: TokenSet): Promise<Result<true, string[]>> {
  try {
    await file.save('tokens', 'tokens.json', exportDtcg(set));
    return ok(true);
  } catch (e) {
    return err([`Could not write file: ${(e as Error).message}`]);
  }
}
