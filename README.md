# The Deleted Letter

**[Open it](https://danilodemorais.github.io/deleted-letter/)** · [Em português](https://danilodemorais.github.io/deleted-letter/pt/) · [Leia em português](#a-carta-apagada)

![The site after three notes. On squared paper covered in graphite, one line of the deleted letter is still white, "Mom, I still carry your old note", with three newer notes in blue right below it.](media/story-en.jpg)

You write a letter in a real database, you delete it, search finds nothing. Then you rub a pencil over the paper and the letter is still there.

By [Danilo de Morais](https://danilodemorais.github.io/), software engineer.

## How it works

The page runs SQLite in your browser. After each step it exports the database file, takes the page of the file where the letters live, and lays its 1024 bytes on a sheet of 32 by 32 squares, one byte in each. Bytes that spell text become grooves in the paper. The pencil only shows what is pressed there.

When SQLite deletes a record, in this configuration, it marks the space as free and leaves the text. New notes take the end of that space first, so the letter disappears from the end to the beginning.

### The hardest decision

The story needed three things at once: a real file, a drawing a person understands in a second, and no cheating between the two.

The build used here starts with pages of 8192 bytes. That is a sheet nobody can read on a phone. This project uses 1024, which SQLite also accepts, because then one page is one sheet. The price is a small notebook, and a configuration that is not the usual one, so the page says so.

The other half of the decision was where the text comes from. It would be simpler to remember what the person typed and draw it back. Instead, the sheet under the pencil receives only what was found in the exported bytes by a reader written for this project. If SQLite moves a note, wipes a space or packs the page, the drawing changes, because it has nothing else to show.

## What is real, and what is drawn

Real:

- The database, its commands and their answers, shown in the small line under the paper.
- Every letter the pencil reveals, read from the file exported at that moment.
- Both ways of really deleting: `PRAGMA secure_delete` turned on before the delete, and `VACUUM`.
- The copy at the end, exported before the delete and read again.

Drawn:

- The pad, the pencil and the handwriting. No image or font was used for them.
- The example letter and the notes are made up, and sized so that each note covers one line of the letter.
- The letter is pressed harder than the other notes, so that it can be found quickly.
- On the top sheet you write from the top. In the file, SQLite picks the place.

## Limits

- It holds for this database in this configuration: SQLite 3.55.0, pages of 1024 bytes, `secure_delete` off, which is the default of this build. Some programs ship SQLite with it on.
- It says nothing about any particular app, about encrypted files or about other databases.
- "No longer in the file" means the file. Copies, and the memory of the device until the page closes, are another matter.
- The reader handles table leaf pages whose records fit in the page. That is all this project needs, and it refuses the rest instead of guessing.
- Checked in Chrome, and by hand in Safari on a simulated iPhone 17 (iOS 26.5). Firefox, real phones and screen readers still need a person.

What you write stays in memory on your device. The page has no cookies, no counters and no requests to other sites.

## Numbers

Measured on a MacBook Pro with an M3 Pro, macOS 26.7.3, headless Chrome 159, on December 29, 2026.

| | |
| --- | --- |
| First load, compressed | 102.2 kB |
| Database, loaded after the page | 486.5 kB |
| Time between frames while rubbing, 364 frames | 16.7 ms in the middle, 16.7 ms at 95% |
| Export the file and read the page | 0.02 ms |
| Database arrives, at 1.6 Mbit/s with a processor 4 times slower | 3.7 s |

The first button shows up 0.9 s after the page opens, on purpose, while the pen is still writing. The database loads during that time.

The page reader is tested against 400 notebooks filled and emptied at random. The test watches every write, so it knows who wrote each byte. In 1,225,264 bytes of leftover text, the reader and the test disagree on 42.

## Run it and test it

Node 22.18 or newer, and Google Chrome for the browser tests.

```sh
npm install
npm run build
npm run serve        # http://127.0.0.1:4310/deleted-letter/
npm run serve -- --lan   # also for phones on the same network
```

```sh
npm run typecheck
npm test             # 66 tests: the page reader, the story, the hand, the paper
npm run test:e2e     # 53 checks in Chrome: the whole story, sizes, keyboard, failures
npm run check        # all of it
npm run pictures     # takes the pictures again, from the site itself
```

One of the browser checks looks at the pixels and not at the words. It compares the squares that hold the letter with the spaces between the words: they must differ after rubbing, after the third note and in the saved picture, and must not differ after the eraser and after the clean copy.

The site is static. `docs/` is what GitHub Pages serves.

## Use the page reader in your project

`src/db/page.ts` reads a page of a SQLite file and names every byte. `src/db/glyphs.ts` finds the text that was left behind. They have no dependencies, and need only `src/contracts.ts`, `src/db/ghosts.ts` and each other.

```ts
import { residueGlyphs } from './db/glyphs.ts';
import { sheetOf } from './db/page.ts';

const sheet = sheetOf(file, 'letters'); // file: Uint8Array with pages of 1024 bytes
for (const { kind, start, end } of sheet.spans) console.log(kind, start, end - start);
console.log(residueGlyphs(sheet).map(({ text }) => text).join(''));
```

For a table where "Meet me at noon" was the only record, and was deleted, it prints:

```
page-header 0 8
residue 8 2
never-used 10 994
residue 1004 20
Meet me at noon
```

For another page size, change `PAGE_SIZE` in `src/contracts.ts`.

## Others who looked inside these files

- [Project Nayuki](https://www.nayuki.io/page/sqlite-database-file-visualizations) has visualizations of SQLite files, page by page.
- [SQBrite](https://github.com/mattboyer/sqbrite), by Matt Boyer, recovers deleted rows.
- The [SQLite documentation](https://sqlite.org/fileformat2.html) describes the format byte by byte, and explains [secure_delete](https://sqlite.org/pragma.html#pragma_secure_delete).

## Licences

The code is under the [MIT licence](LICENSE). The site also distributes SQLite (public domain), sqlite-wasm (Apache 2.0), parts of Emscripten (MIT) and the Barlow typeface (SIL Open Font License). Their notices are in [docs/LICENSES.txt](docs/LICENSES.txt).

---

# A Carta Apagada

**[Abrir](https://danilodemorais.github.io/deleted-letter/pt/)**

![O site depois de três anotações. No papel quadriculado coberto de grafite, uma linha da carta apagada continua branca, "Mãe, ainda guardo o seu bilhete", com três anotações novas em azul logo abaixo.](media/story-pt.jpg)

Você escreve uma carta num banco de dados de verdade, apaga, e a busca não acha nada. Aí passa o lápis no papel e a carta ainda está lá.

Por [Danilo de Morais](https://danilodemorais.github.io/), engenheiro de software.

## Como funciona

A página roda o SQLite no seu navegador. Depois de cada passo, ela exporta o arquivo do banco, pega a página do arquivo onde ficam as cartas e coloca os 1024 bytes dela numa folha de 32 por 32 quadradinhos, um byte em cada. Os bytes que formam texto viram sulcos no papel. O lápis só mostra o que está marcado ali.

Quando o SQLite apaga um registro, nesta configuração, ele marca o espaço como livre e deixa o texto. As anotações novas ocupam primeiro o fim desse espaço, e por isso a carta some do fim para o começo.

### A decisão mais difícil

A história precisava de três coisas ao mesmo tempo: um arquivo de verdade, um desenho que qualquer pessoa entende na hora e nenhum truque entre os dois.

A versão usada aqui começa com páginas de 8192 bytes. É uma folha que ninguém consegue ler num celular. Este projeto usa 1024, que o SQLite também aceita, porque assim uma página é uma folha. O preço é um caderno pequeno e uma configuração que não é a mais comum, e a página avisa isso.

A outra metade da decisão foi de onde vem o texto. Seria mais simples lembrar o que a pessoa digitou e desenhar de novo. Em vez disso, a folha embaixo do lápis recebe só o que foi encontrado nos bytes exportados, por um leitor escrito para este projeto. Se o SQLite muda uma anotação de lugar, limpa um espaço ou arruma a página, o desenho muda, porque não tem outra coisa para mostrar.

## O que é real e o que é desenho

É real:

- O banco, os comandos e as respostas, que aparecem na linha pequena embaixo do papel.
- Cada letra que o lápis revela, lida do arquivo exportado naquele momento.
- Os dois jeitos de apagar de verdade: `PRAGMA secure_delete` ligado antes de apagar, e `VACUUM`.
- A cópia do final, exportada antes de apagar e lida de novo.

É desenho:

- O bloco, o lápis e a letra de mão. Não há imagem nem fonte neles.
- A carta do exemplo e as anotações são inventadas, com a medida certa para cada anotação cobrir uma linha da carta.
- A carta aparece mais marcada que as outras anotações, para ser achada logo.
- Na folha de cima você escreve a partir do alto. No arquivo, o SQLite escolhe o lugar.

## Limites

- Vale para este banco, nesta configuração: SQLite 3.55.0, páginas de 1024 bytes e `secure_delete` desligado, que é o padrão desta versão. Alguns programas usam o SQLite com ele ligado.
- Não diz nada sobre um aplicativo específico, sobre arquivos criptografados ou sobre outros bancos.
- "Não está mais no arquivo" é só isso: o arquivo. Cópias, e a memória do aparelho até a página fechar, são outra história.
- O leitor entende páginas de tabela cujos registros cabem na página. É o que este projeto precisa, e o resto ele recusa em vez de adivinhar.
- Conferido no Chrome e, à mão, no Safari de um iPhone 17 simulado (iOS 26.5). Firefox, celulares de verdade e leitores de tela ainda precisam de uma pessoa.

O que você escreve fica na memória do seu aparelho. A página não usa cookies, não conta visitas e não fala com outros sites.

## Rodar, testar e reaproveitar

Os comandos, as medidas e o exemplo do leitor de páginas estão [na parte em inglês](#numbers). Em resumo: `npm install`, `npm run build`, `npm run serve`, e `npm run check` para todos os testes.

## Licenças

O código está sob a [licença MIT](LICENSE). O site também distribui o SQLite (domínio público), o sqlite-wasm (Apache 2.0), partes do Emscripten (MIT) e a fonte Barlow (SIL Open Font License). Os avisos estão em [docs/LICENSES.txt](docs/LICENSES.txt).
