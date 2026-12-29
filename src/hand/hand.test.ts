import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effort, paint, penPaths, squaresInLine, squaresOf, strokes, written } from './draw.ts';
import { canWrite, forms } from './letters.ts';

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const ACCENTED = [...'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ'];
const SIGNS = [...'¿¡«»“”‘’–—…ºª€£§'];
const PROMISED = [...ASCII, ...ACCENTED, ...SIGNS];
const OTHERS = ['\0', '\x01', '\r', '\t', '\x1f', '\x7f', '\n', '\ufffd', '😊', '😢', '❤', '💙', '字', 'Ω'];
const seeds = Array.from({ length: 40 }, (_, i) => i * 7919 - 1000);

test('every promised character has its own letter', () => {
  assert.deepEqual(PROMISED.filter((text) => !canWrite(text)), []);
  const drawings = PROMISED.slice(1).flatMap((text) => forms(text).map((form) => JSON.stringify(form)));
  assert.equal(new Set(drawings).size, drawings.length);
  assert.equal(forms(' ').flat().length, 0);
});

test('what the hand cannot write still gets a sign', () => {
  for (const text of OTHERS) assert.ok(forms(text).every((form) => form.length > 0), JSON.stringify(text));
  assert.equal(canWrite('字'), false);
  assert.deepEqual(forms('🥀'), forms('字'));
  assert.notDeepEqual(forms('😢'), forms('😊'));
  assert.notDeepEqual(forms('\x01'), forms('字'));
  assert.notDeepEqual(forms('\ufffd'), forms('字'));
  for (const name of ['constructor', '__proto__', 'a|b']) assert.deepEqual(forms(name), forms('字'));
});

test('strokes stay near their squares, whatever the seed', () => {
  for (const text of [...PROMISED, ...OTHERS]) {
    for (const seed of seeds) {
      for (const squares of new Set([1, squaresOf(text)])) {
        for (const [x, y] of strokes(text, seed, squares).flat()) {
          assert.ok(x > -0.12 && x < squares + 0.15 && y > -0.12 && y < 1.1, `${JSON.stringify(text)} seed ${seed} over ${squares}: ${x.toFixed(3)}, ${y.toFixed(3)}`);
        }
      }
    }
  }
});

test('on the sheet below no tail reaches the line under it', () => {
  for (const text of PROMISED.filter((each) => !',;|_¿¡£§()[]{}/\\$@'.includes(each))) {
    for (const seed of seeds) for (const [, y] of strokes(text, seed, squaresOf(text), true).flat()) assert.ok(y < 0.96 && y > -0.17, `${text} seed ${seed}: ${y.toFixed(3)}`);
  }
});

test('curves are smooth: no long steps between points', () => {
  for (const text of ACCENTED) {
    for (const stroke of strokes(text, 3)) {
      stroke.slice(1).forEach(([x, y], i) => assert.ok(Math.hypot(x - stroke[i]![0], y - stroke[i]![1]) < 0.16, text));
    }
  }
});

test('the same seed writes the same letter, another seed does not', () => {
  for (const text of ['a', 'ã', 'R', '7']) {
    assert.deepEqual(strokes(text, 42), strokes(text, 42));
    assert.notDeepEqual(strokes(text, 42), strokes(text, 43));
  }
});

test('frequent letters have alternates, and all of them get used', () => {
  for (const text of 'aeostnrim') {
    assert.ok(forms(text).length >= 2, text);
    const lengths = new Set(seeds.map((seed) => strokes(text, seed).map((stroke) => stroke.length).join()));
    assert.ok(lengths.size >= 2, text);
  }
});

test('a letter of two bytes fills its two squares', () => {
  assert.equal(squaresOf('ã'), 2);
  assert.equal(squaresInLine('ã', 31), 1);
  assert.equal(squaresInLine('ã', 30), 2);
  for (const text of 'áãçéêúñ') {
    const xs = strokes(text, 9).flat().map(([x]) => x);
    assert.ok(Math.min(...xs) < 0.6 && Math.max(...xs) > 1.75, text);
  }
});

test('the pen moves forward in time, from 0 to 1', () => {
  for (const text of ['ã', 'E', '.', '%']) {
    const times = penPaths(text, 5).flat().map(({ time }) => time);
    times.slice(1).forEach((time, i) => assert.ok(time >= times[i]!, text));
    assert.ok(times[0]! >= 0 && Math.abs(times.at(-1)! - 1) < 1e-9);
    assert.ok(effort(text, 5) > 0);
  }
  const [path] = penPaths('o', 1);
  assert.equal(written(path!, 1).length, path!.length);
  assert.equal(written(path!, 0.5).at(-1)!.time, 0.5);
});

test('painting leaves the canvas as it was and draws nothing before it starts', () => {
  let calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, { get: (kept, name: string) => kept[name] ?? (() => calls.push(name)), set: (kept, name: string, value) => { kept[name] = value; return true; } }) as unknown as CanvasRenderingContext2D;
  paint(ctx, 'a', { x: 0, y: 0, size: 20, seed: 1, until: 0 });
  assert.deepEqual(calls, []);
  for (const pressure of [false, true]) {
    calls = [];
    paint(ctx, 'a', { x: 0, y: 0, size: 20, seed: 1, pressure });
    assert.equal(calls[0], 'save');
    assert.equal(calls.at(-1), 'restore');
    assert.ok(calls.includes(pressure ? 'fill' : 'stroke'));
  }
});
