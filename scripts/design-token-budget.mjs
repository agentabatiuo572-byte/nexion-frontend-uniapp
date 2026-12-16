// Ratchet: existing literal styles may be migrated, but their total cannot grow.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root = path.resolve(import.meta.dirname, '..');
const baselineFile = path.join(root, 'scripts/design-token-budget.json');
const patterns = {
  fontSize: /(?:font-size\s*:\s*|fontSize\s*:\s*["'])\d+(?:\.\d+)?px/g,
  radius: /(?:border-radius\s*:\s*|borderRadius\s*:\s*["'])\d+(?:\.\d+)?px/g,
  spacing: /(?:gap|padding|margin(?:-(?:top|bottom|left|right))?)\s*:\s*["']?\d+(?:\.\d+)?px/g,
};
function count(source) { return Object.fromEntries(Object.entries(patterns).map(([key, pattern]) => [key, [...source.matchAll(pattern)].length])); }
function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(path.join(dir,entry.name)) : [path.join(dir,entry.name)]); }
function readSources(dir) {
  const sources = files(path.join(dir,'src')).filter(file => /\.(vue|css|ts)$/.test(file) && !/\.(test|spec)\./.test(file));
  assert.ok(sources.length > 100, 'A partial source tree cannot pass the style budget');
  // Keep the original joined input for the budget and map matches back to their files.
  const starts = [];
  let offset = 0;
  const source = sources.map(file => {
    const text = fs.readFileSync(file, 'utf8');
    starts.push({ file: path.relative(dir, file), offset });
    offset += text.length + 1;
    return text;
  }).join('\n');
  return { source, starts };
}

function reportSpacing(previous, current, limit) {
  const groups = new Map();
  for (const [side, { source, starts }] of Object.entries({ previous, current })) {
    let index = 0;
    for (const match of source.matchAll(patterns.spacing)) {
      while (starts[index + 1]?.offset <= match.index) index++;
      const { file, offset } = starts[index];
      const prefix = source.slice(offset, match.index);
      const position = `${file}:${prefix.split('\n').length}:${prefix.length - prefix.lastIndexOf('\n')}`;
      const declaration = match[0].replace(/[\s"']/g, '');
      const key = `${file}\0${declaration}`;
      if (!groups.has(key)) groups.set(key, { declaration, previous: [], current: [] });
      groups.get(key)[side].push(position);
    }
  }
  let base = 0, total = 0, added = 0, removed = 0;
  for (const { declaration, previous: before, current: after } of groups.values()) {
    base += before.length;
    total += after.length;
    const delta = after.length - before.length;
    if (!delta) continue;
    added += Math.max(delta, 0);
    removed += Math.max(-delta, 0);
    const positions = delta > 0 ? after : before;
    const label = positions.length > Math.abs(delta) ? 'candidates' : 'locations';
    console.log(`spacing ${delta > 0 ? '+' : ''}${delta} ${declaration} ${label}: ${positions.join(', ')}`);
  }
  console.log(`spacing limit=${limit} base=${base} baseOver=${Math.max(0, base - limit)} current=${total} currentOver=${Math.max(0, total - limit)}`);
  console.log(`spacing added=${added} removed=${removed} net=${added - removed}`);
}

const baseIndex = process.argv.indexOf('--base-dir');
if (baseIndex !== -1) assert.ok(!process.argv.includes('--write-baseline'), '--base-dir cannot be used with --write-baseline');
const current = readSources(root);
const measured = count(current.source);
if (process.argv.includes('--write-baseline')) {
  fs.writeFileSync(baselineFile,JSON.stringify({ explanation:'Maximum existing literal declarations; lower these counts as tokens replace legacy styles.', ...measured },null,2)+'\n');
} else {
  const baseline = JSON.parse(fs.readFileSync(baselineFile,'utf8'));
  if (baseIndex !== -1) {
    const dir = process.argv[baseIndex + 1];
    assert.ok(dir && !dir.startsWith('--'), '--base-dir requires a source root containing src/');
    reportSpacing(readSources(path.resolve(dir)), current, baseline.spacing);
  }
  for (const [key, value] of Object.entries(measured)) assert.ok(value <= baseline[key], `${key}: ${value} exceeds ${baseline[key]}; reuse design tokens`);
}
console.log('PASS design token budget', measured);
