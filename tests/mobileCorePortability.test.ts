import fs from 'node:fs';
import path from 'node:path';
import { parse, type Node } from 'acorn';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const BROWSER_GLOBALS = new Set([
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'navigator',
  'HTMLElement',
  'DOMParser',
  'Blob',
  'File',
  'FileReader',
  'indexedDB',
  'Notification',
  'AudioContext',
]);

const FORBIDDEN_CORE_IMPORT_RE =
  /from\s+['"](?:react(?:\/[^'"]*)?|react-dom(?:\/[^'"]*)?|\.\.\/(?:components|hooks|contexts)\/[^'"]*)['"]/;

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

function isAstNode(value: unknown): value is Node & Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

function isIgnoredIdentifier(
  node: Node & Record<string, unknown>,
  parent: (Node & Record<string, unknown>) | null
): boolean {
  if (!parent) return false;
  if (parent.type === 'MemberExpression' && parent.computed === false && parent.property === node) {
    return true;
  }
  if (parent.type === 'Property' && parent.computed === false && parent.key === node) {
    return true;
  }
  if (parent.type === 'MethodDefinition' && parent.computed === false && parent.key === node) {
    return true;
  }
  if (parent.type === 'ImportSpecifier' && parent.imported === node) {
    return true;
  }
  return false;
}

function hasBrowserGlobalReference(fileName: string, raw: string): boolean {
  const loader = fileName.endsWith('.tsx') ? 'tsx' : 'ts';
  const { code } = transformSync(raw, { loader, format: 'esm' });
  const program = parse(code, { ecmaVersion: 'latest', sourceType: 'module' });

  let found = false;
  function visit(
    node: Node & Record<string, unknown>,
    parent: (Node & Record<string, unknown>) | null
  ): void {
    if (found) return;
    if (node.type === 'Identifier' && typeof node.name === 'string') {
      if (BROWSER_GLOBALS.has(node.name) && !isIgnoredIdentifier(node, parent)) {
        found = true;
        return;
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (isAstNode(item)) visit(item, node);
        }
      } else if (isAstNode(val)) {
        visit(val, node);
      }
    }
  }

  visit(program as unknown as Node & Record<string, unknown>, null);
  return found;
}

describe('Mobile-Core Portability & Layer Purity Guard', () => {
  it('keeps src/physiology/ and src/types/ free of browser/DOM globals and React/UI imports', () => {
    const coreFiles = [
      ...collectTsFiles(path.join(ROOT, 'src/physiology')),
      ...collectTsFiles(path.join(ROOT, 'src/types')),
      path.join(ROOT, 'src/types.ts'),
    ];

    const browserViolations: string[] = [];
    const layerViolations: string[] = [];

    for (const filePath of coreFiles) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ROOT, filePath);

      if (FORBIDDEN_CORE_IMPORT_RE.test(raw)) {
        layerViolations.push(rel);
      }

      if (hasBrowserGlobalReference(rel, raw)) {
        browserViolations.push(rel);
      }
    }

    expect(layerViolations).toEqual([]);
    expect(browserViolations).toEqual([]);
  });

  it('prevents Rules-of-Hooks try/catch context hook calls across src/', () => {
    const srcFiles = collectTsFiles(path.join(ROOT, 'src'));
    const violations: string[] = [];

    for (const filePath of srcFiles) {
      const raw = fs.readFileSync(filePath, 'utf8');
      if (/try\s*\{[^}]*\buse(?:TelemetryWorkspace|TeamCoach|SessionAuth)\s*\(/.test(raw)) {
        violations.push(path.relative(ROOT, filePath));
      }
    }

    expect(violations).toEqual([]);
  });
});
