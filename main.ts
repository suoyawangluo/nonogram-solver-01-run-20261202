// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Strategy: exact line solving by dynamic programming (no placement
// enumeration), iterated to a fixed point with an incremental dirty-line
// queue, plus depth-first search branching on the most constrained line.
// Deterministic: the search is bounded by a fixed work budget
// (propagation calls), never by the clock, so two runs on the same set
// produce identical output.
// Reads /input/<id>/puzzle.txt, writes /output/<id>/solution.txt.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Work budget in propagation calls per puzzle, scaled by cell count.
// Kept small on purpose: the big puzzles do not fall to this search at
// any affordable budget, so extra nodes there only burn wall time;
// the small puzzles solve in tens of nodes. The whole set must stay
// far inside the 60 s wall on a slower grader machine.
const BUDGET_PER_CELL = 1;

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return {
    width,
    height,
    rows: lines.slice(1, 1 + height).map(clue),
    cols: lines.slice(1 + height, 1 + height + width).map(clue),
  };
}

// Solve one line exactly. buf: Int8Array of -1/0/1, length n. clue: blocks.
// Writes forced values into out (Int8Array, -1/0/1) and returns true,
// or returns false on contradiction. Scratch buffers are reused.
function lineSolve(buf, n, clue, out, scr) {
  const k = clue.length;
  const W = k + 1;
  const fwd = scr.fwd;
  const bwd = scr.bwd;
  fwd.fill(0, 0, (n + 1) * W);
  bwd.fill(0, 0, (n + 1) * W);
  fwd[0] = 1;
  for (let i = 0; i < n; i++) {
    const base = i * W;
    const next = base + W;
    const cell = buf[i];
    for (let j = 0; j <= k; j++) {
      if (!fwd[base + j]) continue;
      if (cell !== 1) fwd[next + j] = 1; // cell i empty
      if (j < k) {
        const len = clue[j];
        if (i + len <= n) {
          let ok = true;
          for (let t = i; t < i + len; t++) {
            if (buf[t] === 0) { ok = false; break; }
          }
          if (ok && (i + len === n || buf[i + len] !== 1)) {
            if (i + len === n) fwd[n * W + j + 1] = 1;
            else fwd[(i + len + 1) * W + j + 1] = 1;
          }
        }
      }
    }
  }
  if (!fwd[n * W + k]) return false;
  bwd[n * W + k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    const base = i * W;
    const next = base + W;
    const cell = buf[i];
    for (let j = k; j >= 0; j--) {
      if (cell !== 1 && bwd[next + j]) bwd[base + j] = 1; // cell i empty
      if (j < k) {
        const len = clue[j];
        if (i + len <= n) {
          let ok = true;
          for (let t = i; t < i + len; t++) {
            if (buf[t] === 0) { ok = false; break; }
          }
          if (ok && (i + len === n || buf[i + len] !== 1)) {
            if (i + len === n) { if (bwd[n * W + j + 1]) bwd[base + j] = 1; }
            else if (bwd[(i + len + 1) * W + j + 1]) bwd[base + j] = 1;
          }
        }
      }
    }
  }
  // Prefix sums of known-empty cells, for O(1) block feasibility.
  const pref = scr.pref;
  pref[0] = 0;
  for (let i = 0; i < n; i++) pref[i + 1] = pref[i] + (buf[i] === 0 ? 1 : 0);
  const blockOk = (j, s) => {
    const len = clue[j];
    if (s + len > n) return false;
    if (pref[s + len] - pref[s] > 0) return false;
    if (s > 0 && buf[s - 1] === 1) return false;
    if (s + len < n && buf[s + len] === 1) return false;
    return true;
  };
  // filledOk via a difference array over viable (block, start) pairs.
  const diff = scr.diff;
  diff.fill(0, 0, n + 1);
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= n; s++) {
      if (!fwd[s * W + j]) continue;
      if (!blockOk(j, s)) continue;
      const rest = s + len === n ? n : s + len + 1;
      if (!bwd[rest * W + j + 1]) continue;
      diff[s]++;
      diff[s + len]--;
    }
  }
  // canEmpty[p]: some j with first j blocks fitting in [0, p) and the
  // rest fitting in [p+1, n). "First j fit in [0, p)" is a gap state at
  // p, or block j-1 ending exactly at p.
  const canEmpty = scr.canEmpty;
  canEmpty.fill(0, 0, n);
  for (let j = 0; j <= k; j++) {
    for (let p = 0; p < n; p++) {
      if (canEmpty[p]) continue;
      if (!bwd[(p + 1) * W + j]) continue;
      if (fwd[p * W + j]) { canEmpty[p] = 1; continue; }
      if (j > 0) {
        const len = clue[j - 1];
        const s = p - len;
        if (s >= 0 && fwd[s * W + j - 1] && blockOk(j - 1, s)) canEmpty[p] = 1;
      }
    }
  }
  let run = 0;
  for (let p = 0; p < n; p++) {
    run += diff[p];
    const canFill = run > 0;
    const ce = buf[p] !== 1 && canEmpty[p] === 1;
    if (!canFill && !ce) return false;
    if (buf[p] === 1 && !canFill) return false;
    if (buf[p] === 0 && !ce) return false;
    out[p] = canFill ? (ce ? -1 : 1) : 0;
  }
  return true;
}

// Propagate line solving to a fixed point, only re-solving lines whose
// cells changed. grid is Int8Array(w*h), -1/0/1, mutated in place.
// seeds, when given, is { rows: [...], cols: [...] }: only those lines
// start dirty (the parent was already at a fixed point, so a branch on
// one cell only dirties its row and column). Without seeds, all lines
// start dirty. Returns 'solved' | 'stuck' | 'contradiction'.
function propagate(puzzle, grid, ws, seeds) {
  const { width, height, rows, cols } = puzzle;
  const rowQ = ws.rowQ;
  const colQ = ws.colQ;
  const inRow = ws.inRow;
  const inCol = ws.inCol;
  let rq = 0;
  let cq = 0;
  if (seeds) {
    for (const y of seeds.rows) { rowQ[rq++] = y; inRow[y] = 1; }
    for (const x of seeds.cols) { colQ[cq++] = x; inCol[x] = 1; }
  } else {
    for (let y = 0; y < height; y++) { rowQ[rq++] = y; inRow[y] = 1; }
    for (let x = 0; x < width; x++) { colQ[cq++] = x; inCol[x] = 1; }
  }
  const buf = ws.buf;
  const out = ws.out;
  while (rq > 0 || cq > 0) {
    while (rq > 0) {
      const y = rowQ[--rq];
      inRow[y] = 0;
      const off = y * width;
      for (let x = 0; x < width; x++) buf[x] = grid[off + x];
      if (!lineSolve(buf, width, rows[y], out, ws.scr)) return 'contradiction';
      for (let x = 0; x < width; x++) {
        if (out[x] !== -1 && grid[off + x] === -1) {
          grid[off + x] = out[x];
          if (!inCol[x]) { colQ[cq++] = x; inCol[x] = 1; }
        }
      }
    }
    while (cq > 0) {
      const x = colQ[--cq];
      inCol[x] = 0;
      for (let y = 0; y < height; y++) buf[y] = grid[y * width + x];
      if (!lineSolve(buf, height, cols[x], out, ws.scr)) return 'contradiction';
      for (let y = 0; y < height; y++) {
        if (out[y] !== -1 && grid[y * width + x] === -1) {
          grid[y * width + x] = out[y];
          if (!inRow[y]) { rowQ[rq++] = y; inRow[y] = 1; }
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === -1) return 'stuck';
  return 'solved';
}

// Depth-first search with a deterministic work budget (propagation calls).
function search(puzzle, grid, budget, ws) {
  let left = budget;
  const stack = [{ g: grid, seeds: null }];
  while (stack.length > 0) {
    const { g, seeds } = stack.pop();
    if (left <= 0) return null;
    left--;
    const res = propagate(puzzle, g, ws, seeds);
    if (res === 'contradiction') continue;
    if (res === 'solved') return g;
    const { width, height } = puzzle;
    let by = -1;
    let bx = -1;
    let best = Infinity;
    for (let y = 0; y < height; y++) {
      let u = 0;
      let first = -1;
      for (let x = 0; x < width; x++) {
        if (g[y * width + x] === -1) { u++; if (first < 0) first = x; }
      }
      if (u > 0 && u < best) { best = u; by = y; bx = first; }
    }
    for (let x = 0; x < width; x++) {
      let u = 0;
      let first = -1;
      for (let y = 0; y < height; y++) {
        if (g[y * width + x] === -1) { u++; if (first < 0) first = y; }
      }
      if (u > 0 && u < best) { best = u; by = first; bx = x; }
    }
    if (by < 0) return g;
    const idx = by * width + bx;
    const g0 = g.slice();
    g0[idx] = 0;
    const g1 = g.slice();
    g1[idx] = 1;
    const childSeeds = { rows: [by], cols: [bx] };
    stack.push({ g: g0, seeds: childSeeds });
    stack.push({ g: g1, seeds: childSeeds });
  }
  return null;
}

function makeWorkspace(puzzle) {
  const { width, height } = puzzle;
  const n = Math.max(width, height);
  const maxK = Math.max(
    ...puzzle.rows.map((c) => c.length),
    ...puzzle.cols.map((c) => c.length),
  );
  const W = maxK + 1;
  return {
    rowQ: new Int32Array(height),
    colQ: new Int32Array(width),
    inRow: new Uint8Array(height),
    inCol: new Uint8Array(width),
    buf: new Int8Array(n),
    out: new Int8Array(n),
    scr: {
      fwd: new Uint8Array((n + 1) * W),
      bwd: new Uint8Array((n + 1) * W),
      pref: new Int32Array(n + 1),
      diff: new Int32Array(n + 1),
      canEmpty: new Uint8Array(n),
    },
  };
}

function solvePuzzle(puzzle) {
  const { width, height } = puzzle;
  const ws = makeWorkspace(puzzle);
  const grid = new Int8Array(width * height).fill(-1);
  const budget = Math.max(2000, Math.floor(width * height * BUDGET_PER_CELL));
  const solved = search(puzzle, grid, budget, ws);
  const finalGrid = solved ?? grid;
  const lines = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) row += finalGrid[y * width + x] === 1 ? '#' : '.';
    lines.push(row);
  }
  return lines.join('\n') + '\n';
}

for (const id of readdirSync(I).sort()) {
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), solvePuzzle(puzzle));
}
