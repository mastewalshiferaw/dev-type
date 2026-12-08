import { CUSTOM_TEXT_LIMIT } from '@/lib/settings';
import { createLocalStore, useLocalStore } from '@/lib/store';

export type WeakKeysMap = Record<string, number>;

export interface WeakKeyEntry {
  char: string;
  count: number;
}

const MAX_STORED_KEYS = 128;

function parseWeakKeys(raw: unknown): WeakKeysMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: WeakKeysMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key.length === 1 && typeof value === 'number' && Number.isFinite(value) && value > 0) {
      result[key] = Math.floor(value);
    }
  }
  return result;
}

export const weakKeysStore = createLocalStore<WeakKeysMap>('devtype:weak-keys', {}, parseWeakKeys);

export function useWeakKeys(): WeakKeysMap {
  return useLocalStore(weakKeysStore);
}

/** Merge a run's missed characters into the cumulative weak-keys store. */
export function recordWeakKeys(charErrors: WeakKeysMap): void {
  const entries = Object.entries(charErrors).filter(([ch, count]) => ch.length === 1 && count > 0);
  if (entries.length === 0) return;

  weakKeysStore.set((prev) => {
    const next: WeakKeysMap = { ...prev };
    for (const [ch, count] of entries) {
      next[ch] = (next[ch] ?? 0) + count;
    }
    const keys = Object.keys(next);
    if (keys.length <= MAX_STORED_KEYS) return next;
    return Object.fromEntries(
      Object.entries(next)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_STORED_KEYS)
    );
  });
}

export function clearWeakKeys(): void {
  weakKeysStore.set({});
}

export function topWeakKeys(charErrors: WeakKeysMap, limit = 6): WeakKeyEntry[] {
  return Object.entries(charErrors)
    .filter(([ch, count]) => ch.length === 1 && count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([char, count]) => ({ char, count }));
}

export function formatKeyLabel(char: string): { label: string; name: string } {
  if (char === '\n') return { label: '↵', name: 'Enter' };
  if (char === '\t') return { label: '⇥', name: 'Tab' };
  if (char === ' ') return { label: '⎵', name: 'Space' };
  return { label: char, name: char };
}

const CHAR_PATTERNS: Record<string, readonly string[]> = {
  '{': ['const cfg = { ok: true, retries: 3 };', 'function run(ctx) { return ctx.id; }'],
  '}': ['if (ready) { syncState(); }', 'const { data, error } = await load();'],
  '(': ['const sum = items.reduce((a, b) => a + b, 0);', 'render((node) => node.focus());'],
  ')': ['log(format(now()), Math.max(1, count));', 'expect(parse(raw)).toEqual(expected);'],
  '[': ['const [head, ...tail] = queue;', 'grid[row][col] = nextCell(idx);'],
  ']': ['return items[items.length - 1];', 'const keys = [id, slug, tag];'],
  ';': ['let total = 0; total += delta; return total;', 'const url = buildUrl(base, path);'],
  ':': ['const opts: Options = { timeout: 2500, strict: true };', 'type Pair = { left: string; right: number };'],
  '=': ['const next = prev === current ? 0 : prev + 1;', 'let flag = mode === "fast";'],
  '>': ['const upper = list.filter((x) => x.score > 90);', 'const map = (v: number): number => v * 2;'],
  '<': ['const valid = count < limit && idx >= 0;', 'function id<T>(value: T): T { return value; }'],
  "'": ["const msg = 'ready'; const err = 'timeout';", "return map.get('token') ?? 'guest';"],
  '"': ['const header = "application/json";', 'console.log("status:", code, "ok");'],
  '`': ['const path = `/api/v1/users/${userId}`;', 'throw new Error(`Invalid key: ${key}`);'],
  '/': ['const ratio = hits / Math.max(1, total);', 'const route = "/play/custom/drill";'],
  '\\': ['const escaped = raw.replace(/\\s+/g, "_");', 'const winPath = "C:\\\\dev\\\\type\\\\src";'],
  '&': ['const canRun = isReady && !isLocked && hasAuth;', 'const mask = flags & 0xff;'],
  '|': ['type Status = "idle" | "running" | "done";', 'const port = envPort || 3000;'],
  '!': ['if (!isValid || prev !== next) return false;', 'const active = !disabled && !loading;'],
  '?': ['const label = user?.name ?? "Anonymous";', 'const step = forward ? 1 : -1;'],
  '+': ['const nextIndex = (idx + 1) % items.length;', 'let acc = base + offset + padding;'],
  '-': ['const diff = endTime - startTime;', 'const slug = "dev-type-weak-keys";'],
  '*': ['const area = width * height * scale;', 'const bytes = kb * 1024;'],
  _: ['const max_retry_count = parse_env_int();', 'let _cache_key = build_cache_key();'],
  '.': ['return res.json().then((d) => d.items.slice(0, 5));', 'state.samples.push(nextSample);'],
  ',': ['const tuple = [alpha, beta, gamma, delta];', 'pick(state, keys, fallback, limit);'],
  '@': ['const handle = "@devtype/core";', '// @ts-expect-error verify runtime guard'],
  '#': ['const hex = "#10b981"; // accent', 'const anchor = "#leaderboard";'],
  '$': ['const query = `SELECT * FROM logs WHERE id = $1`;', 'const total = `$${amount.toFixed(2)}`;'],
  '%': ['const bucket = hash % shardCount;', 'const pct = Math.round((done / all) * 100);'],
  '^': ['const xor = left ^ right;', 'const match = /^[a-z0-9_-]+$/.test(name);'],
  '~': ['const idx = ~pos;', 'const home = "~/projects/dev-type";'],
  '\n': ['const a = 1;\nconst b = 2;', 'if (ok) {\n  commit();\n}'],
  '\t': ['if (ready) {\n\treturn true;\n}', 'for (const x of list) {\n\ttotal += x;\n}'],
  ' ': ['const fast = true; const clean = true;', 'let left = 0; let right = 1;'],
};

const DEFAULT_FALLBACK_CHARS = ['{', '}', '(', ')', ';', '=', '>', '[', ']'];

function lineForChar(char: string, variant: number): string {
  const patterns = CHAR_PATTERNS[char];
  if (patterns && patterns.length > 0) {
    return patterns[variant % patterns.length];
  }
  const safe = char.replace(/\s+/g, '') || 'x';
  const templates = [
    `const ${safe}_val = check("${safe}", [${safe}0, ${safe}1]);`,
    `function on_${safe}(${safe}Item) { return ${safe}Item ?? "${safe}"; }`,
    `if (${safe}Count > 0) { emit("${safe}", ${safe}Count); }`,
  ];
  return templates[variant % templates.length];
}

/** Generate a focused code-like drill snippet targeting the given missed characters. */
export function buildWeakKeysDrill(chars: readonly string[], lineCount = 8): string {
  const unique = Array.from(new Set(chars.filter((c) => c.length === 1)));
  const targets = unique.length > 0 ? unique : DEFAULT_FALLBACK_CHARS;
  const lines: string[] = [];

  for (let i = 0; i < lineCount; i++) {
    const ch = targets[i % targets.length];
    const variant = Math.floor(i / targets.length);
    lines.push(lineForChar(ch, variant));
  }

  return lines.join('\n').slice(0, CUSTOM_TEXT_LIMIT);
}
