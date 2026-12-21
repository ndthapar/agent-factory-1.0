#!/usr/bin/env node
/**
 * Reads the live CONTROL_DB schema and diffs it against REQUIRED_COLUMNS
 * in src/types/control-plane.ts. Read-only: it never emits DDL.
 *
 * Exit 0 = the row contract matches reality. Exit 1 = drift; fix the types
 * before trusting any INSERT.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const DB = 'CONTROL_DB';
const config = process.env.WRANGLER_PRIVATE_CONFIG;
if (!config) throw new Error('Private Wrangler configuration required');

function wrangler(args) {
  return execFileSync('npx', ['wrangler', '--config', config, ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

function requiredColumns() {
  const src = readFileSync(new URL('../src/types/control-plane.ts', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('REQUIRED_COLUMNS'));
  const out = {};
  for (const m of block.matchAll(/^\s{2}(\w+):\s*\[([\s\S]*?)\],$/gm)) {
    out[m[1]] = [...m[2].matchAll(/'([^']+)'/g)].map((c) => c[1]);
  }
  return out;
}

/** Pull column names out of a CREATE TABLE body, ignoring nested parens
 *  (DEFAULT (datetime('now')), DECIMAL(10,2)) and table-level constraints. */
function columnsOf(sql) {
  const open = sql.indexOf('(');
  const close = sql.lastIndexOf(')');
  if (open < 0 || close < open) return [];
  const body = sql.slice(open + 1, close);

  const parts = [];
  let depth = 0;
  let buf = '';
  for (const ch of body) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(buf);
      buf = '';
      continue;
    }
    buf += ch;
  }
  parts.push(buf);

  const RESERVED = /^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)$/i;
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (p.match(/^[`"[]?(\w+)[`"\]]?/) ?? [])[1])
    .filter((name) => name && !RESERVED.test(name));
}

const raw = wrangler([
  'd1', 'execute', DB, '--remote', '--json',
  '--command', "SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name",
]);

const payload = JSON.parse(raw.slice(raw.indexOf('[')));
const tables = payload[0]?.results ?? [];
console.log(`${DB}: ${tables.length} tables\n`);

const live = new Map();
for (const t of tables) {
  const cols = columnsOf(t.sql ?? '');
  live.set(t.name, new Set(cols));
}

let drift = 0;

for (const [table, cols] of Object.entries(requiredColumns())) {
  if (!live.has(table)) {
    console.error(`MISSING TABLE  ${table}`);
    drift++;
    continue;
  }
  for (const col of cols) {
    if (!live.get(table).has(col)) {
      console.error(`MISSING COLUMN ${table}.${col}`);
      drift++;
    }
  }
}

writeFileSync(
  new URL('../schema.snapshot.sql', import.meta.url),
  tables.map((t) => `-- ${t.name}\n${t.sql};`).join('\n\n') + '\n',
);
console.log('\nwrote schema.snapshot.sql');

if (drift) {
  console.error(`\n${drift} schema mismatch(es). Fix src/types/control-plane.ts before inserting.`);
  process.exit(1);
}
console.log('row contract matches the live schema.');
