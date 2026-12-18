import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Smoke checks for Req 17.7 (no native-mobile generators) and Req 19.4
// (no wasm/skia/vulkan rendering stack).

const root = resolve(__dirname, '..');
const srcDir = resolve(root, 'src');

const FORBIDDEN_PACKAGE = /wasm|skia|vulkan|canvaskit/i;
const FORBIDDEN_GENERATOR = /swiftui|jetpack-?compose|androidx\.compose|@compose/i;

function listSources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listSources(p));
    else if (/\.(ts|tsx)$/.test(name) && !/smoke\.test\.ts$/.test(name)) out.push(p);
  }
  return out;
}

describe('dependency smoke checks', () => {
  it('package.json has no wasm/skia/vulkan or SwiftUI/Compose packages', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const names = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ];
    expect(names.filter((n) => FORBIDDEN_PACKAGE.test(n) || FORBIDDEN_GENERATOR.test(n))).toEqual([]);
  });

  it('src imports no wasm/skia/vulkan packages or SwiftUI/Compose generators', () => {
    const importRe = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(?\s*['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]/g;
    const offenders: string[] = [];
    for (const file of listSources(srcDir)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(importRe)) {
        const spec = m[1] ?? m[2] ?? m[3] ?? '';
        if (FORBIDDEN_PACKAGE.test(spec) || FORBIDDEN_GENERATOR.test(spec)) {
          offenders.push(`${file}: ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('src has no SwiftUI/Compose generator modules', () => {
    const files = listSources(srcDir).filter((f) => FORBIDDEN_GENERATOR.test(f.slice(srcDir.length)));
    expect(files).toEqual([]);
  });
});
