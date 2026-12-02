import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const config = require(path.resolve(process.cwd(), 'tailwind.config.cjs'));

/** Split a selector list on top-level commas only. */
function splitSelectors(selector) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of selector) {
    if (char === '(' || char === '[') depth += 1;
    if (char === ')' || char === ']') depth = Math.max(0, depth - 1);
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

describe('scoped Tailwind isolation', () => {
  it('emits every utility rule under .tc-root', async () => {
    const result = await postcss([tailwindcss(config)]).process('@tailwind utilities;', {
      from: path.resolve(process.cwd(), 'src/features/trading-core/styles/trading-core.css'),
    });

    const offenders = [];
    let rules = 0;
    result.root.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && /keyframes/.test(rule.parent.name)) return;
      if (rule.selector.startsWith(':root') || rule.selector.startsWith('*')) return;
      rules += 1;
      for (const selector of splitSelectors(rule.selector)) {
        if (selector.includes('.tc-root') || selector.includes('[data-trading-core]')) continue;
        offenders.push(selector);
      }
    });

    expect(rules).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });
});
