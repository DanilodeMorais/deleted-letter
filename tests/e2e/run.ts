/** Tells the whole story in a real browser, in many ways: node tests/e2e/run.ts [part of a name] */
import assert from 'node:assert/strict';
import { STORIES } from '../../src/db/story.ts';
import { words as en } from '../../src/words/en.ts';
import { words as pt } from '../../src/words/pt.ts';
import type { Words } from '../../src/words/shape.ts';
import { serve } from '../../tools/serve.ts';
import { type Tab, type TabOptions, openChrome, pause } from './lib/chrome.ts';
import { GO, SIDE, press, reads, rub, says, seen, sql, toTheThirdNote, until } from './lib/story.ts';

const site = await serve(0);
const LEFT = { en: 'Mom, I still carry your old note', pt: 'Mãe, ainda guardo o seu bilhete' } as const;
const PHONE = { width: 390, height: 844, ratio: 2 }, DESKTOP = { width: 1440, height: 900 };
const address = (words: Words): string => site.url + (words.lang === 'pt' ? 'pt/' : '');

interface Check { readonly name: string; readonly screen: TabOptions; readonly flags?: readonly string[]; readonly expects?: RegExp; run(tab: Tab): Promise<void> }
const checks: Check[] = [];

/** What must be true on any screen at any step. Returns what is wrong. */
const LAYOUT = `(() => {
  const wrong = [], box = (s) => document.querySelector(s).getBoundingClientRect(), desk = box('#desk');
  const shown = [...document.querySelectorAll('#desk button, #desk a, #desk textarea')].filter((it) => it.checkVisibility({ visibilityProperty: true }));
  for (const it of shown) {
    const { width, height, left, right, top, bottom } = it.getBoundingClientRect(), name = it.textContent.trim() || it.className;
    if (width < 43.5 || height < 43.5) wrong.push(name + ' is only ' + Math.round(width) + 'x' + Math.round(height));
    if (left < -1 || right > innerWidth + 1 || top < desk.top - 1 || bottom > desk.bottom + 1) wrong.push(name + ' is outside');
  }
  if (!document.querySelector('#desk').classList.contains('writing')) {
    const words = [...document.querySelectorAll('.line, .more')].filter((it) => it.textContent).map((it) => it.getBoundingClientRect());
    const top = Math.min(...words.map((it) => it.top)), bottom = Math.max(...words.map((it) => it.bottom)), right = Math.max(...words.map((it) => it.right));
    if (top < box('.bar').bottom - 6) wrong.push('the sentence covers the title');
    if (right > innerWidth) wrong.push('the sentence is cut');
    const next = innerWidth / innerHeight > 1.25 ? box('.acts') : box('.stage');
    if (bottom > next.top + 3) wrong.push('the sentence covers what is below it by ' + Math.round(bottom - next.top));
  }
  if (document.documentElement.scrollWidth > innerWidth) wrong.push('the page scrolls sideways');
  return wrong;
})()`;
async function tidy(tab: Tab, where: string): Promise<void> { assert.deepEqual(await tab.run(LAYOUT), [], `${where}: "${await says(tab)}"`); }

/** Nothing leaves, nothing stays. */
async function staysHere(tab: Tab): Promise<void> {
  const { hosts, kept } = await tab.run<{ hosts: string[]; kept: number }>(`(async () => ({
    hosts: [...new Set(performance.getEntriesByType('resource').map(({ name }) => new URL(name)).filter(({ protocol }) => protocol !== 'blob:' && protocol !== 'data:').map(({ host }) => host))],
    kept: localStorage.length + sessionStorage.length + document.cookie.length + (await indexedDB.databases()).length,
  }))()`);
  assert.deepEqual(hosts, [new URL(site.url).host]);
  assert.equal(kept, 0);
}

/** From the open page to the end, checking every sentence. */
async function whole(tab: Tab, words: Words, { touch = false, calm = false }: { readonly touch?: boolean; readonly calm?: boolean } = {}): Promise<void> {
  const story = STORIES[words.lang], look = (where: string): Promise<void> => tidy(tab, where);
  await tab.open(address(words));
  await tab.until(seen(GO), 'the letter to be written', 6000);
  assert.equal(await says(tab), words.write.line); await look('write');
  await press(tab, GO);
  await until(tab, words.saved.line); await look('saved');
  assert.match(await sql(tab), /^INSERT INTO letters.* 1 (row|linha)$/);
  await press(tab, GO);
  await until(tab, words.none.line);
  assert.match(await sql(tab), /^SELECT .* = .*→ 0 (rows|linhas)$/); await look('none');
  await until(tab, words.pencil.line);
  await tab.until(seen(SIDE)); await look('pencil');
  const scrolled = await tab.run('scrollY');
  await rub(tab, { from: 19, to: 25, touch });
  assert.equal(await tab.run('scrollY'), scrolled, 'the page moved under the finger');
  await until(tab, words.found, 8000);
  assert.equal(await reads(tab), `“${story.letter}”`); await look('found');
  await press(tab, GO);
  await until(tab, words.choose.line);
  for (const [turn, line] of words.left.entries()) {
    await tab.until(seen('.notes')); await look(`note ${turn}`);
    await press(tab, `.note:nth-child(${turn + 1})`);
    await until(tab, line);
    assert.ok(`“${story.letter}`.startsWith((await reads(tab)).slice(0, -1)), 'what is left is the beginning of the letter');
  }
  assert.equal(await reads(tab), `“${LEFT[words.lang]}”`);
  await tab.until(seen(GO)); await look('three notes');
  if (!calm) {
    // A phone hands the picture to its own share sheet; a computer downloads it.
    await tab.run(`void (window.links = [], HTMLAnchorElement.prototype.click = function () { window.links.push(this.download, this.href); },
      navigator.canShare = () => true, navigator.share = async ({ files }) => { window.links.push(files[0].name, files[0].type, 'shared'); })`);
    await press(tab, SIDE);
    await tab.until('window.links.length >= 2', 'the picture to be saved');
    assert.equal(await tab.run('window.links.includes("shared") === matchMedia("(pointer: coarse)").matches'), true);
    assert.equal(await tab.run('window.links[0]'), words.pictureFile);
  }
  await press(tab, GO);
  await until(tab, words.ways.line); await look('ways');
  await press(tab, '.ways button:nth-child(1)');
  await until(tab, words.eraserOn, 20_000);
  await until(tab, words.nothing.line, 20_000);
  await tab.until(seen(SIDE)); await look('eraser');
  await press(tab, SIDE);
  await until(tab, words.copying);
  await until(tab, words.nothing.line, 20_000);
  assert.match(await sql(tab), /^VACUUM/); await look('clean');
  await press(tab, GO);
  await until(tab, words.copyMade);
  await until(tab, words.backup.line);
  await tab.until(seen(GO));
  assert.match(await sql(tab), /DELETE→ .*\d/); await look('copies');
  await staysHere(tab);
  // Below, the page of the file still has the leftovers.
  assert.equal(await tab.run("document.querySelector('.parts button').value"), 'residue');
}

for (const words of [en, pt]) {
  checks.push({ name: `story ${words.lang} phone`, screen: PHONE, run: (tab) => whole(tab, words, { touch: true }) });
  checks.push({ name: `story ${words.lang} desktop`, screen: DESKTOP, run: (tab) => whole(tab, words) });
  for (const [width, height] of [[320, 256], [320, 568], [360, 640], [360, 740], [430, 932], [844, 390], [667, 375], [768, 1024], [1024, 768], [720, 450], [1920, 1080]] as const) {
    checks.push({ name: `layout ${words.lang} ${width}x${height} reduced motion`, screen: { width, height, reducedMotion: true }, run: (tab) => whole(tab, words, { touch: width < 700, calm: true }) });
  }
}

async function own(tab: Tab, words: Words, text: string): Promise<void> {
  await tab.open(address(words));
  await press(tab, SIDE);
  await tab.until("document.activeElement?.id === 'own'", 'the field to have the keyboard');
  await pause(420);
  await tab.type(text);
}

checks.push({
  name: 'own words with accents and emoji', screen: PHONE, async run(tab) {
    const text = 'Vó, já sei fazer o seu pão de queijo 🧀! Coração ❤️ e família 👩‍👩‍👧. Até sábado';
    await own(tab, pt, text);
    await tidy(tab, 'writing');
    await tab.resize({ width: 390, height: 844 - 336, ratio: 2 });
    await pause(200);
    await tidy(tab, 'writing with the keyboard open');
    await tab.resize(PHONE);
    await press(tab, '.own .go');
    await press(tab, GO);
    await until(tab, pt.none.line);
    await press(tab, SIDE);
    await until(tab, pt.found);
    assert.equal(await reads(tab), `“${text}”`);
    await press(tab, GO);
    await press(tab, SIDE);
    await pause(420);
    await tab.type("D'água 💧; DROP TABLE letters;--");
    await press(tab, '.own .go');
    await until(tab, pt.left[0]!);
    assert.match(await sql(tab), /1 linha/);
    await staysHere(tab);
  },
}, {
  name: 'own long words', screen: DESKTOP, async run(tab) {
    await own(tab, en, 'All work and no play makes a dull letter. '.repeat(20));
    const kept = await tab.run<string>("document.querySelector('#own').value");
    assert.equal(kept.length, 320);
    assert.equal(await tab.run("document.querySelector('.status').textContent"), en.room(0));
    await tidy(tab, 'long');
    await press(tab, '.own .go');
    await press(tab, GO);
    await press(tab, SIDE);
    await until(tab, en.found);
    await tidy(tab, 'long found');
    await press(tab, GO);
    for (const [turn, line] of en.left.entries()) { await press(tab, `.note:nth-child(${turn + 1})`); await until(tab, line); await tidy(tab, `long ${turn}`); }
  },
}, {
  name: 'own words too short for a note to fit', screen: PHONE, async run(tab) {
    await own(tab, en, 'Hi');
    await press(tab, '.own .go');
    await press(tab, GO);
    await press(tab, SIDE);
    await until(tab, en.found);
    await press(tab, GO);
    await press(tab, '.note:nth-child(1)');
    await until(tab, en.untouched);
    assert.equal(await reads(tab), '“Hi”');
    await tidy(tab, 'untouched');
  },
}, {
  name: 'an empty letter cannot be kept, and the example comes back', screen: PHONE, async run(tab) {
    await own(tab, en, '   ');
    assert.equal(await tab.run("document.querySelector('.own .go').disabled"), true);
    await press(tab, '.back');
    await until(tab, en.write.line);
    await press(tab, GO);
    await until(tab, en.saved.line);
  },
}, {
  name: 'impatience', screen: PHONE, async run(tab) {
    await tab.open(address(en));
    const tap = async (selector: string): Promise<void> => {
      await tab.until(seen(selector), selector, 20_000);
      const [x, y] = await tab.run<[number, number]>(`(() => { const b = document.querySelector('${selector}').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
      // Until something happens, then twice too many.
      const before = await says(tab);
      for (let extra = 0, i = 0; extra < 2 && i < 40; i++) { await tab.clickAt(x, y); await pause(70); if (await says(tab) !== before || !(await tab.run(seen(selector)))) extra++; }
    };
    // Taps on the paper while the pen writes finish the writing at once.
    await pause(500); await tab.clickAt(200, 400);
    await tab.until(seen(GO), 'the pen to finish early', 900);
    await tap(GO); assert.equal(await says(tab), en.saved.line);
    await tap(GO);
    await tab.until(seen(SIDE), 'the pencil', 15_000); assert.equal(await says(tab), en.pencil.line);
    await press(tab, SIDE);
    // A tap on the paper stops the pencil, and then it can be asked again.
    await pause(300); await tab.touch([[200, 560], [201, 561]]);
    await tab.until(seen(SIDE), 'the pencil to be offered again', 2000);
    await tap(SIDE); await until(tab, en.found);
    await tap(GO); await until(tab, en.choose.line);
    for (const [turn, line] of en.left.entries()) { await tap(`.note:nth-child(${turn + 1})`); await until(tab, line); }
    assert.equal(await reads(tab), `“${LEFT.en}”`);
    await tab.until(seen(GO)); await tap(GO); await until(tab, en.ways.line);
    await tap('.ways button:nth-child(2)'); await until(tab, en.nothing.line, 20_000);
    await tab.until(seen(GO)); await tap(GO); await until(tab, en.backup.line);
    // Starting over many times in the middle of everything.
    for (let i = 0; i < 6; i++) { await tab.click('.restart'); await pause(160 * i); }
    await tab.until(seen(GO), 'the letter again', 9000);
    await press(tab, GO); await until(tab, en.saved.line);
  },
}, {
  name: 'turning the phone in the middle', screen: PHONE, async run(tab) {
    await tab.open(address(pt));
    await pause(700);
    await tab.resize({ width: 844, height: 390, ratio: 2 });
    await press(tab, GO); await tab.resize(PHONE); await press(tab, GO);
    await pause(400); await tab.resize({ width: 844, height: 390, ratio: 2 });
    await until(tab, pt.pencil.line); await tab.until(seen(SIDE)); await tidy(tab, 'on its side');
    await rub(tab, { from: 19, to: 22, touch: true });
    await tab.resize(PHONE); await pause(250);
    await rub(tab, { from: 21, to: 25, touch: true });
    await until(tab, pt.found, 8000);
    await press(tab, GO); await press(tab, '.note:nth-child(1)');
    await pause(500); await tab.resize({ width: 1000, height: 700 });
    await until(tab, pt.left[0]!); await tidy(tab, 'larger');
  },
}, {
  name: 'the other language and back', screen: DESKTOP, async run(tab) {
    await tab.open(address(en));
    await press(tab, GO); await until(tab, en.saved.line);
    await tab.click('.bar .other');
    await tab.until(`location.pathname.endsWith('/pt/') && ${seen(GO)}`, 'Portuguese');
    assert.equal(await tab.run('document.documentElement.lang'), 'pt-BR');
    await tab.run('history.back()');
    await tab.until(`!location.pathname.endsWith('/pt/') && ${seen(GO)}`, 'English again');
    await press(tab, GO); await pause(300);
    // Kept by the browser or loaded again, it goes on.
    assert.ok([en.saved.line, en.removed].includes(await says(tab)));
    await tab.click('.bar .other');
    await tab.until(`location.pathname.endsWith('/pt/')`);
  },
}, {
  name: 'only the keyboard', screen: DESKTOP, async run(tab) {
    await tab.open(address(en));
    await tab.until(seen(GO));
    const focused = (): Promise<string> => tab.run<string>("document.activeElement.value || document.activeElement.className || document.activeElement.tagName");
    const goTo = async (what: string): Promise<void> => {
      await pause(420);
      for (let i = 0; i < 30; i++) {
        if ((await focused()) === what) { assert.notEqual(await tab.run("getComputedStyle(document.activeElement).outlineStyle"), 'none', `${what} shows no focus`); return; }
        await tab.key('Tab');
      }
      throw new Error(`Tab never reaches ${what}, it is on ${await focused()}`);
    };
    const go = async (what: string, line: string): Promise<void> => { await goTo(what); await tab.key('Enter'); await until(tab, line, 25_000); };
    await go('mine', en.writeMine.line);
    await pause(420); await tab.type('Dear Ana, the tree you planted is taller than the house now. Come and see it on a Sunday, when the birds are loud and nobody is in a hurry.');
    await tab.key('Tab'); await tab.key('Enter'); await until(tab, en.saved.line);
    // The keyboard stays with the buttons: no need to look for them again.
    await tab.until(seen(GO)); await pause(420); assert.equal(await focused(), 'remove');
    await tab.key('Enter');
    // Nothing to press while the sheet flies: the keyboard waits where the next button will be.
    await pause(500); await tab.key('Tab'); assert.match(await focused(), /^acts/); assert.equal(await tab.run('scrollY'), 0);
    await until(tab, en.pencil.line, 15_000);
    await tab.until(seen(SIDE)); await go('rub', en.found); await tab.until(seen(GO)); await go('over', en.choose.line);
    for (const [turn, line] of en.left.entries()) { await tab.until(seen('.notes')); await go(STORIES.en.notes[turn]!, line); }
    await tab.until(seen(GO)); await go('how', en.ways.line); await go('clean', en.nothing.line);
    await tab.until(seen(GO)); await go('copies', en.backup.line);
    await tab.until(seen(GO)); await goTo('board');
    await tab.key('ArrowRight');
    assert.match(await tab.run<string>("document.querySelector('.board').getAttribute('aria-valuetext')"), /leftovers/);
    await tab.key('ArrowDown'); await tab.key('End');
    assert.equal(await tab.run("document.querySelector('.board').getAttribute('aria-valuenow')"), '1024');
    await goTo('residue'); await tab.key(' ');
    assert.equal(await tab.run("document.activeElement.getAttribute('aria-pressed')"), 'true');
    assert.equal(await tab.run("document.querySelectorAll('[aria-live], [role=status], [role=alert]').length"), 2);
  },
}, {
  name: 'without WebGL', screen: PHONE, flags: ['--disable-gpu', '--disable-3d-apis'], run: (tab) => whole(tab, pt, { touch: true }),
}, {
  name: 'the database does not come, then it does', screen: PHONE, expects: /sqlite3|Failed to load|wasm/i, async run(tab) {
    await tab.send('Network.enable');
    await tab.send('Network.setBlockedURLs', { urls: ['*sqlite3*'] });
    await tab.open(address(en));
    await press(tab, GO); await until(tab, en.failed.line);
    await tab.until(seen(GO)); await tidy(tab, 'failed');
    await press(tab, GO); await pause(300); await until(tab, en.failed.line);
    await tab.send('Network.setBlockedURLs', { urls: [] });
    await press(tab, GO); await until(tab, en.saved.line);
  },
}, {
  name: 'a slow connection', screen: PHONE, async run(tab) {
    await tab.send('Network.enable');
    await tab.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 90_000, uploadThroughput: 90_000 });
    await tab.open(address(en));
    await press(tab, GO); await until(tab, en.opening, 3000); await until(tab, en.saved.line, 20_000);
  },
}, {
  name: 'without JavaScript', screen: PHONE, async run(tab) {
    await tab.send('Emulation.setScriptExecutionDisabled', { value: true });
    await tab.open(address(pt));
    await pause(400);
    const shown = await tab.run<[boolean, boolean, boolean]>("['.without', '#desk', '#how'].map((s) => document.querySelector(s).checkVisibility())");
    assert.deepEqual(shown, [true, false, true]);
    await tab.run("document.querySelector('.without img').scrollIntoView()");
    await tab.until("document.querySelector('.without img').naturalWidth === 1080", 'the picture');
  },
}, {
  name: 'without WebAssembly', screen: DESKTOP, async run(tab) {
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: 'delete globalThis.WebAssembly;' });
    await tab.open(address(en));
    await tab.until("document.querySelector('.without').checkVisibility() && !document.querySelector('#desk').checkVisibility()", 'the story in words');
  },
}, {
  name: 'smooth rubbing', screen: { ...PHONE, ratio: 3 }, async run(tab) {
    await tab.open(address(en));
    await press(tab, GO); await press(tab, GO); await tab.until(seen(SIDE), 'the pencil', 15_000); await pause(300);
    await tab.run('void (window.frames = [], (function next(last) { requestAnimationFrame((now) => { frames.push(now - last); next(now); }); })(performance.now()))');
    await rub(tab, { from: 6, to: 16, touch: true });
    const frames = (await tab.run<number[]>('window.frames')).slice(2).sort((a, b) => a - b);
    const middle = frames[Math.floor(frames.length / 2)]!, high = frames[Math.floor(frames.length * 0.95)]!;
    console.log(`      ${frames.length} frames while rubbing: ${middle.toFixed(1)} ms in the middle, ${high.toFixed(1)} ms at 95%`);
    assert.ok(middle < 20, 'half of the frames are late');
  },
});

/** How much lighter the squares with a letter are than the spaces between words, from 0 to 255. Only grooves in graphite do that. */
async function legible(tab: Tab, { text, row = 20, image = '', at }: { readonly text: string; readonly row?: number; readonly image?: string; readonly at?: { readonly x: number; readonly y: number; readonly square: number } }): Promise<number> {
  const [x, y, w] = await tab.run<[number, number, number]>("(() => { const b = document.querySelector('.rubbing').getBoundingClientRect(); return [b.x, b.y, b.width]; })()");
  const square = at?.square ?? w / 33.7, left = at?.x ?? x + 0.85 * square, top = at?.y ?? y + (2.2 + row) * square;
  let offset = 0;
  const squares = [...text].map((letter) => { const mine = { x: offset % 32, y: Math.floor(offset / 32), full: letter !== ' ' }; offset += Buffer.byteLength(letter); return mine; });
  const picture = image || `data:image/png;base64,${(await tab.picture()).toString('base64')}`;
  return tab.run<number>(`(async () => {
    const image = new Image(); image.src = ${JSON.stringify(picture)}; await image.decode();
    const canvas = document.createElement('canvas'), scale = ${at ? 1 : `image.width / innerWidth`}; canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
    const sums = { true: [0, 0], false: [0, 0] };
    for (const each of ${JSON.stringify(squares)}) {
      const { data } = ctx.getImageData((${left} + each.x * ${square}) * scale, (${top} + each.y * ${square}) * scale, ${square} * scale, ${square} * scale);
      let light = 0;
      for (let i = 0; i < data.length; i += 4) light += (data[i] + data[i + 1] + data[i + 2]) / 3;
      sums[each.full][0] += light / (data.length / 4); sums[each.full][1]++;
    }
    return sums.true[0] / sums.true[1] - sums.false[0] / sums.false[1];
  })()`);
}

/** The promise of the page, checked on the picture and not on the words: the letter can be read, and later it cannot. */
async function onPaper(tab: Tab): Promise<void> {
  const text = STORIES.en.letter, CLEAR = 14;
  await tab.open(address(en));
  await press(tab, GO); await press(tab, GO); await press(tab, SIDE); await until(tab, en.found); await pause(700);
  const found = await legible(tab, { text });
  await press(tab, GO);
  for (const turn of [1, 2, 3]) await press(tab, `.note:nth-child(${turn})`);
  await until(tab, en.left[2]); await pause(900);
  const stayed = await legible(tab, { text: LEFT.en }), eaten = await legible(tab, { text: text.slice(32, 128), row: 21 });
  await tab.until(seen(SIDE));
  await tab.run('void (window.make = URL.createObjectURL, URL.createObjectURL = (blob) => { window.saved = blob; return "#"; })');
  await press(tab, SIDE); await tab.until('window.saved', 'the picture');
  const image = await tab.run<string>('new Promise((done) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.readAsDataURL(window.saved); })');
  const png = Buffer.from(image.split(',')[1]!, 'base64');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1080]);
  const square = 1080 / 32.8, saved = await legible(tab, { text: LEFT.en, image, at: { square, x: (1080 - 32 * square) / 2, y: 336 + 8 * square } });
  await press(tab, GO); await press(tab, '.ways button:nth-child(1)'); await until(tab, en.nothing.line, 20_000); await pause(600);
  const erased = await legible(tab, { text });
  await press(tab, SIDE); await until(tab, en.earlier); await until(tab, en.copying, 9000); await until(tab, en.nothing.line, 20_000); await pause(600);
  const copied = await legible(tab, { text });
  await press(tab, GO); await until(tab, en.backup.line, 20_000); await pause(600);
  const backup = await legible(tab, { text });
  console.log(`      letters against spaces: found ${found.toFixed(0)}, stayed ${stayed.toFixed(0)}, saved ${saved.toFixed(0)}, backup ${backup.toFixed(0)}; under the notes ${eaten.toFixed(0)}, erased ${erased.toFixed(0)}, copied clean ${copied.toFixed(0)}`);
  for (const [name, value] of Object.entries({ found, stayed, saved, backup })) assert.ok(value > CLEAR, `${name}: the letter cannot be read, ${value.toFixed(1)}`);
  for (const [name, value] of Object.entries({ eaten, erased, copied })) assert.ok(Math.abs(value) < CLEAR / 2, `${name}: something of the letter is there, ${value.toFixed(1)}`);
}
checks.push({ name: 'the letter on the paper, seen', screen: DESKTOP, run: onPaper }, { name: 'the letter on the paper, seen without WebGL', screen: DESKTOP, flags: ['--disable-gpu', '--disable-3d-apis'], run: onPaper });

for (const [words, text] of [[pt, 'casa'], [en, 'cat'], [en, 'a'], [pt, 'Julia']] as const) checks.push({
  name: `a word of another note: ${text}`, screen: PHONE, async run(tab) {
    await own(tab, words, text);
    assert.equal(await tab.run("document.querySelector('.status').textContent"), words.short);
    await press(tab, '.own .go'); await until(tab, words.saved.line);
    assert.match(await sql(tab), new RegExp(`\\('${text}'\\)→ 1`));
    await press(tab, GO); await until(tab, words.none.line);
  },
});
checks.push({
  name: 'the words of another note', screen: PHONE, async run(tab) {
    await own(tab, pt, STORIES.pt.before[0]!);
    await press(tab, '.own .go'); await press(tab, GO); await until(tab, pt.same(1).line);
    await tidy(tab, 'same words');
  },
}, {
  name: 'short letters lose their end little by little', screen: PHONE, async run(tab) {
    const text = 'Desculpa por ontem. Eu te amo.';
    await own(tab, pt, text);
    await press(tab, '.own .go'); await press(tab, GO); await press(tab, SIDE); await until(tab, pt.found); await press(tab, GO);
    let before = text;
    for (const [turn, line] of pt.left.entries()) {
      await press(tab, `.note:nth-child(${turn + 1})`); await until(tab, line);
      const left = (await reads(tab)).slice(1, -1);
      assert.ok(left && left.length < before.length && text.startsWith(left), left);
      before = left;
    }
    await tab.until(seen(SIDE)); await tidy(tab, 'short');
  },
}, {
  name: 'a note with the words of the letter covers it', screen: DESKTOP, async run(tab) {
    const text = 'I love you, please come home, I miss you';
    await own(tab, en, text);
    await press(tab, '.own .go'); await press(tab, GO); await press(tab, SIDE); await until(tab, en.found); await press(tab, GO);
    await press(tab, SIDE); await pause(420); await tab.type(text); await press(tab, '.own .go');
    await until(tab, en.gone.line);
  },
}, {
  name: 'rubbing the wrong place gets help', screen: PHONE, async run(tab) {
    await tab.open(address(pt));
    await press(tab, GO); await press(tab, GO); await tab.until(seen(SIDE), 'the pencil', 15_000);
    await rub(tab, { from: 2, to: 11, touch: true });
    await tab.until(`document.querySelector('.more').textContent === ${JSON.stringify(pt.lower)}`, 'the advice', 2500);
    await rub(tab, { from: 19, to: 25, touch: true });
    await until(tab, pt.found, 8000);
  },
}, {
  name: 'saving and sharing never hold the story', screen: DESKTOP, async run(tab) {
    await tab.run('void 0'); await tab.open(address(en));
    await tab.run('void (HTMLAnchorElement.prototype.click = () => undefined)');
    await toTheThirdNote(tab);
    await press(tab, SIDE); await pause(60); await tab.click(GO); await until(tab, en.ways.line, 1500);
    await press(tab, '.ways button:nth-child(2)'); await until(tab, en.nothing.line, 20_000); await press(tab, GO); await until(tab, en.backup.line, 20_000);
    await press(tab, '.side [value=share]'); await pause(300); await tab.click(GO); await until(tab, en.writeMine.line, 3000);
  },
}, {
  name: 'the paper itself opens the writing', screen: PHONE, async run(tab) {
    await tab.open(address(en));
    await tab.until(seen(GO)); await pause(450); await tab.clickAt(200, 450);
    await tab.until("document.activeElement?.id === 'own'", 'the field', 2000);
  },
}, {
  name: 'the graphics card leaves and does not return', screen: PHONE, expects: /context|WebGL/i, async run(tab) {
    await tab.open(address(en));
    await press(tab, GO); await press(tab, GO); await press(tab, SIDE); await until(tab, en.found); await pause(400);
    await tab.run("void document.querySelector('#desk > canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()");
    await tab.until("document.querySelector('#desk > canvas').getContext('2d')", 'the paper without it', 5000); await pause(500);
    assert.ok(await legible(tab, { text: STORIES.en.letter }) > 14, 'the letter is not on the new paper');
    await press(tab, GO); await press(tab, '.note:nth-child(1)'); await until(tab, en.left[0]);
  },
});

const wanted = process.argv[2] ?? '', chosen = checks.filter(({ name }) => name.includes(wanted));
let failed = 0;
const browsers = new Map<string, ReturnType<typeof openChrome>>();
const browser = (flags: readonly string[] = []): ReturnType<typeof openChrome> => { const key = flags.join(' '); if (!browsers.has(key)) browsers.set(key, openChrome(...flags)); return browsers.get(key)!; };
async function perform({ name, screen, flags, expects, run }: Check): Promise<void> {
  const tab = await (await browser(flags)).tab(screen), start = Date.now();
  try {
    await run(tab);
    assert.deepEqual(tab.errors.filter((error) => !expects?.test(error)), []);
    console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}\n      ${(error as Error).message.replaceAll('\n', '\n      ')}\n      ${tab.errors.join('\n      ')}`);
  } finally { await tab.close(); }
}
try {
  // The one that measures time runs alone.
  const alone = chosen.filter(({ name }) => name === 'smooth rubbing'), rest = chosen.filter((each) => !alone.includes(each));
  for (const each of alone) await perform(each);
  await Promise.all(Array.from({ length: 4 }, async () => { for (let next = rest.shift(); next; next = rest.shift()) await perform(next); }));
} finally {
  for (const each of browsers.values()) await (await each).close();
  await site.close();
}
console.log(failed ? `${failed} of ${chosen.length} failed` : `${chosen.length} passed`);
process.exitCode = failed ? 1 : 0;
