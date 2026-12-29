/** The whole page as HTML. Without JavaScript it is still a page: the story in words, one picture, and how it works. */
import type { Words } from '../words/shape.ts';
import { AGAIN, ERASER, NOTEBOOK } from './drawings.ts';
import { CODE, PORTFOLIO, SITE } from './links.ts';

export interface Files {
  /** From this page to the root of the site: `./` or `../`. */
  readonly up: string;
  readonly css: string;
  readonly cssHash: string;
  /** The same as `.no-story`, for browsers that will never run the script. */
  readonly noScriptCss: string;
  readonly script: string;
  readonly fonts: readonly string[];
  readonly wasm: string;
  readonly icon: string;
  readonly share: string;
  readonly picture: string;
}

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const items = (texts: readonly string[]): string => texts.map((text) => `<li>${escape(text)}</li>`).join('\n');

export function pageOf(words: Words, files: Files): string {
  const { below, without } = words, pt = words.lang === 'pt';
  const here = `${SITE}${pt ? 'pt/' : ''}`, there = pt ? '../' : 'pt/';
  const policy = `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' '${files.cssHash}'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'`;
  const more = (href: string, text: string): string => `<a href="${href}">${escape(text)}</a>`;
  return `<!doctype html>
<html lang="${words.locale}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<title>${escape(words.title)}</title>
<meta name="description" content="${escape(words.description)}">
<meta name="author" content="Danilo de Morais">
<meta name="theme-color" content="#d9dfe6">
<meta name="color-scheme" content="light">
<link rel="canonical" href="${here}">
<link rel="alternate" hreflang="en" href="${SITE}">
<link rel="alternate" hreflang="pt-BR" href="${SITE}pt/">
<link rel="alternate" hreflang="x-default" href="${SITE}">
<meta property="og:type" content="website">
<meta property="og:url" content="${here}">
<meta property="og:title" content="${escape(words.title)}">
<meta property="og:description" content="${escape(words.description)}">
<meta property="og:locale" content="${words.locale.replace('-', '_')}">
<meta property="og:image" content="${SITE}${files.share}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(without.picture)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${files.up}${files.icon}" type="image/svg+xml">
${files.fonts.map((font) => `<link rel="preload" href="${files.up}${font}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<style>${files.css}</style>
<noscript><link rel="stylesheet" href="${files.up}${files.noScriptCss}"></noscript>
<script type="module" src="${files.up}${files.script}"></script>
</head>
<body>
<a class="skip" href="#how">${escape(words.skip)}</a>
<main>
<div class="without">
<h2>${escape(without.title)}</h2>
${without.text.map((text) => `<p>${escape(text)}</p>`).join('\n')}
<img src="${files.up}${files.picture}" width="1080" height="1080" loading="lazy" alt="${escape(without.picture)}">
</div>
<section id="desk" data-wasm="${files.up}${files.wasm}" aria-label="${escape(words.title)}">
<header class="bar">
<div class="name"><h1>${escape(words.title)}</h1><p>${escape(words.by)}</p></div>
<button type="button" class="restart" aria-label="${escape(words.restart)}" title="${escape(words.restart)}">${AGAIN}</button>
<a class="other" href="${there}" hreflang="${words.other.lang}" lang="${words.other.lang}" aria-label="${escape(words.other.full)}">${escape(words.other.label)}</a>
</header>
<div class="say" role="status" aria-live="polite" aria-atomic="true"><p class="line">${escape(words.write.line)}</p><p class="more"></p></div>
<div class="stage"></div>
<p class="on-paper hidden" id="on-paper"></p>
<p class="whisper hidden" role="status"></p>
<p class="sql"></p>
<div class="acts" tabindex="-1" role="group" aria-label="${escape(words.next)}">
<button type="button" class="go" aria-describedby="on-paper" hidden></button>
<div class="notes" hidden></div>
<div class="ways" hidden>
<button type="button" value="eraser">${ERASER}<b>${escape(words.eraser.name)}</b><span>${escape(words.eraser.about)}</span></button>
<button type="button" value="clean">${NOTEBOOK}<b>${escape(words.clean.name)}</b><span>${escape(words.clean.about)}</span></button>
</div>
<form class="own" hidden><label for="own"></label><textarea id="own" rows="3" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-describedby="own-status"></textarea><p class="status" id="own-status"></p><button type="submit" class="go"></button><button type="button" class="quiet back"></button></form>
<div class="side" hidden></div>
</div>
<canvas aria-hidden="true"></canvas>
<div class="rubbing" hidden></div>
<div class="tools" aria-hidden="true"></div>
</section>
<article id="how">
<section>
<h2 tabindex="-1">${escape(below.happened)}</h2>
<ol class="steps">
${items(below.steps)}
</ol>
</section>
<section id="sheet" class="waiting">
<h2>${escape(below.close)}</h2>
<p>${escape(below.closeIntro)}</p>
<p class="wait">${escape(below.closeWait)}</p>
<div class="map">
<div><div class="board" role="slider" tabindex="0" aria-label="${escape(below.sheetLabel)}" aria-valuemin="1" aria-valuemax="1024" aria-valuenow="1" aria-valuetext="${escape(below.closeKeys)}"><canvas aria-hidden="true"></canvas></div>
<p class="readout" aria-hidden="true">${escape(below.closeKeys)}</p></div>
<ul class="parts"></ul>
</div>
</section>
<section class="two">
<div><h2>${escape(below.real)}</h2>
<ul>
${items(below.realYes)}
</ul></div>
<div><h2>${escape(below.drawn)}</h2>
<ul>
${items(below.drawnYes)}
</ul></div>
</section>
<section>
<h2>${escape(below.limits)}</h2>
<ul>
${items(below.limitList)}
</ul>
</section>
<section>
<h2>${escape(below.similar)}</h2>
<p>${below.similarText}</p>
</section>
<footer>
<p>${escape(below.author)}</p>
<p class="licences">${more(`${files.up}LICENSES.txt`, below.licences)}</p>
<p>${more(CODE, below.code)} ${more(pt ? `${PORTFOLIO}pt/` : PORTFOLIO, below.portfolio)} ${more(there, words.other.full)}</p>
</footer>
</article>
</main>
</body>
</html>
`;
}
