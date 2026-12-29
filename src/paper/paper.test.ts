import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLUMNS } from '../contracts.ts';
import { around, createCoverage } from './coverage.ts';
import { ROWS, curl } from './curl.ts';
import { HOLES, PAPER, fit, squareAt } from './geometry.ts';
import { autoRub, hatch } from './hatch.ts';
import { REST, STAMP, createLead, deposit, touch, turned } from './lead.ts';

const everything = Array.from({ length: COLUMNS * COLUMNS }, (_, i) => i);
const row = (y: number): number[] => Array.from({ length: COLUMNS }, (_, x) => squareAt(x, y));
const amounts = (stamps: Float32Array): number[] => Array.from({ length: stamps.length / STAMP }, (_, i) => stamps[i * STAMP + 3] ?? 0);
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

test('the whole sheet fits in any canvas', () => {
  for (const [w, h] of [[390, 844], [1440, 900], [320, 320], [1080, 1350]] as const) {
    const { x, y, square } = fit(w, h);
    assert.ok(x + PAPER.x * square > 0 && y + PAPER.y * square > 0);
    assert.ok(x + (PAPER.x + PAPER.w) * square < w && y + (PAPER.y + PAPER.h) * square < h);
  }
});

test('a stroke covers the squares it crossed and no others', () => {
  const coverage = createCoverage(), lead = createLead(() => 0);
  for (let i = 0; i < 3; i++) coverage.add(lead.move([0, 10.5 / COLUMNS], [1, 10.5 / COLUMNS], 0.6));
  assert.ok(coverage.covered(row(10)) > 0.9);
  assert.equal(coverage.covered(row(20)), 0);
  assert.equal(coverage.covered([]), 0);
  coverage.clean();
  assert.equal(coverage.covered(row(10)), 0);
});

test('the stroke is two to four squares wide across the wood', () => {
  const coverage = createCoverage(), lead = createLead(() => 0);
  coverage.add(lead.move([0.2, 0.5], [0.8, 0.5], 0.9));
  const wide = [...Array(COLUMNS).keys()].reduce((sum, y) => sum + coverage.covered([squareAt(16, y)]), 0);
  assert.ok(wide >= 1.5 && wide <= 4, `${wide} squares`);
});

test('graphite does not depend on how the move was cut', () => {
  const whole = createLead(() => 0).move([0.1, 0.5], [0.9, 0.5], 0.5);
  const lead = createLead(() => 0), pieces: number[] = [];
  for (let i = 0; i < 97; i++) pieces.push(...amounts(lead.move([0.1 + (0.8 * i) / 97, 0.5], [0.1 + (0.8 * (i + 1)) / 97, 0.5], 0.5)));
  assert.ok(Math.abs(pieces.length - whole.length / STAMP) <= 1);
  assert.ok(Math.abs(mean(pieces) - mean(amounts(whole))) < 0.01);
});

test('harder is darker, faster is lighter, and nothing is ever full', () => {
  assert.ok(deposit(0.9, 30) > deposit(0.4, 30));
  assert.ok(deposit(0.5, 200) < deposit(0.5, 20) * 0.8);
  assert.ok(deposit(5, 0) <= 0.9);
  const run = (ms: number): number => {
    let time = 0;
    const lead = createLead(() => (time += ms)), all: number[] = [];
    for (let i = 0; i < 40; i++) all.push(...amounts(lead.move([(i % 40) / 40, 0.5], [(i + 1) / 40, 0.5], 0.5)));
    return mean(all);
  };
  assert.ok(run(4) < run(60));
});

test('a place that is already full asks for no more work', () => {
  const coverage = createCoverage(), lead = createLead(() => 0);
  let kept = 1;
  for (let i = 0; i < 400 && kept; i++) kept = coverage.add(lead.move([0.4, i % 2 ? 0.6 : 0.4], [0.4, i % 2 ? 0.4 : 0.6], 1)).length;
  assert.equal(kept, 0);
});

test('moves outside the paper are harmless', () => {
  const coverage = createCoverage(), lead = createLead(() => 0);
  assert.equal(coverage.add(lead.move([-3, -3], [-2, -2], 1)).length, 0);
  assert.equal(coverage.add(lead.move([4, 4], [4, 4], 1)).length, 0);
  assert.equal(coverage.covered(everything), 0);
});

test('the lead presses hardest near its tip and not at all beyond its face', () => {
  assert.ok(touch(-0.8, 0) > touch(0.8, 0));
  assert.equal(touch(-1.2, 0), 0);
  assert.equal(touch(0, 1.1), 0);
});

test('the hand turns when the move goes along the wood, and rests again', () => {
  const along = turned(REST, Math.cos(REST), Math.sin(REST), 100);
  assert.ok(Math.abs(along - REST) > 0.4);
  assert.ok(Math.abs(turned(along, Math.sin(REST), -Math.cos(REST), 100) - REST) < 0.01);
});

test('hatching stays near its area, joins up, and covers it', () => {
  const area = { x: 0.25, y: 0.5, w: 0.5, h: 0.25 };
  const moves = hatch(area, { seed: 3 });
  assert.deepEqual(moves, hatch(area, { seed: 3 }));
  for (const { to: [x, y], pressure } of moves) {
    assert.ok(x > area.x - 0.06 && x < area.x + area.w + 0.06 && y > area.y - 0.06 && y < area.y + area.h + 0.06);
    assert.ok(pressure > 0 && pressure < 1);
  }
  const coverage = createCoverage(), lead = createLead(() => 0);
  for (const { from, to, pressure } of moves) coverage.add(lead.move(from, to, pressure));
  const inside = everything.filter((s) => s % COLUMNS >= 8 && s % COLUMNS < 24 && s >= 16 * COLUMNS && s < 24 * COLUMNS);
  assert.ok(coverage.covered(inside) > 0.97, String(coverage.covered(inside)));
  assert.deepEqual(around(inside), area);
});

test('rubbing by itself, at once or not at all', async () => {
  let count = 0;
  const paper = { rub: () => { count++; } }, area = { x: 0, y: 0, w: 0.3, h: 0.3 };
  assert.equal(await autoRub(paper, area, { duration: 0, signal: AbortSignal.abort() }), false);
  assert.equal(count, 0);
  assert.equal(await autoRub(paper, area, { duration: 0 }), true);
  assert.ok(count > 10);
});

test('the torn sheet starts flat, never sinks into the pad, never stretches, and ends out of sight', () => {
  for (let t = 0; t <= 1; t += 0.05) {
    const { side, start, end, nx, ny } = curl(t);
    assert.ok(Math.abs(Math.hypot(nx, ny) - 1) < 1e-9);
    const step = (end - start) / (ROWS - 1);
    for (let i = 0; i < ROWS; i++) {
      assert.ok((side[i * 3 + 1] ?? -1) >= 0, `under the pad at ${t}`);
      if (i) assert.ok(Math.hypot((side[i * 3] ?? 0) - (side[i * 3 - 3] ?? 0), (side[i * 3 + 1] ?? 0) - (side[i * 3 - 2] ?? 0)) < step * 1.001);
    }
  }
  assert.ok(curl(0).side.every((value, i) => i % 3 === 0 || value === 0));
  // As the eye sees it, from 128 squares above row 15.
  const { side } = curl(1);
  assert.ok(Math.max(...Array.from({ length: ROWS }, (_, i) => 15 + ((side[i * 3] ?? 0) - 15) * (128 / (128 - (side[i * 3 + 1] ?? 0))))) < HOLES - 25);
});
