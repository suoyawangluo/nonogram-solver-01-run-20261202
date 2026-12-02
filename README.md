[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/suoyawangluo/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/suoyawangluo/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

# Nonogram solver

A fast exact nonogram (paint-by-numbers) solver written as a single
`main.ts` (Node 22, no dependencies), built for make.fun's
"Build the best nonogram solver, 2 December 2026" bounty.

## How it works

- **Exact line solving by dynamic programming.** Each row and column is
  solved with a forward/backward DP over its block clues — no placement
  enumeration — computing exactly which cells are forced filled or empty.
  Lines are iterated to a fixed point through an incremental dirty-line
  queue, so only lines whose cells changed are re-solved.
- **Depth-first search.** When propagation stalls, the solver branches on
  the most constrained line's first unknown cell (filled first). The
  search is bounded by a fixed work budget (propagation calls, never the
  wall clock), so two runs on the same set produce identical output.
- **Deterministic.** No clock reads, no randomness, no network, no files
  outside `/input`, `/output` and the repository itself.

## Local results (practice set)

| | score |
|---|---|
| This solver | **400,000** (4 of 10 puzzles solved: i001–i004) |
| House baseline (line-guess 1.0.0) | 200,000 (2 of 10) |

- Whole practice set runs in ~4 s locally (wall budget is 60 s).
- Two consecutive runs produce byte-identical outputs.
- All 10 instances are answered in the required format (`passed: 1`,
  `answered: 10`).

The four large puzzles (60–70 a side) do not fall to line solving plus
this search at any affordable budget: a single guess forces only a
handful of cells, so the tree stays huge. They are answered with the
best partial grid in the correct format.

## Run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` reads `/input/<id>/puzzle.txt` (or `$MAKEFUN_INPUT_DIR`) and
writes `/output/<id>/solution.txt` (or `$MAKEFUN_OUTPUT_DIR`).
