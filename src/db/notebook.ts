/** The real SQLite, compiled to WebAssembly, keeping the letters in memory only. */
import type { Note, Notebook, Sheet } from '../contracts.ts';
import { TABLE, TEXT_LIMIT } from './limits.ts';
import { foresee, sheetOf } from './page.ts';

export { TEXT_LIMIT };

const SETUP = [
  // 1024 instead of the usual 8192, so that a page is a sheet of 32 x 32 squares.
  'PRAGMA page_size = 1024',
  // Already the default of this build. Said out loud because everything here depends on it.
  'PRAGMA secure_delete = OFF',
  `CREATE TABLE ${TABLE}(id INTEGER PRIMARY KEY, body TEXT NOT NULL)`,
];

export type Refusal = 'empty' | 'too-long' | 'page-full';

/** Nothing was written. */
export class NotebookError extends Error {
  override name = 'NotebookError';
  readonly reason: Refusal;
  constructor(reason: Refusal) { super(`text refused: ${reason}`); this.reason = reason; }
}

/** SQLite ready to work. Keep one and open as many notebooks as needed: loading is the slow part. */
export interface Engine { readonly version: string; open(): Notebook }

const byteLength = (text: string): number => new TextEncoder().encode(text).length;

/** Null when the text can be stored in the page as it is now. Ask before insert, for example while a person types. */
export function refusal(sheet: Sheet, text: string): Refusal | null {
  const size = byteLength(text);
  if (size === 0) return 'empty';
  if (size > TEXT_LIMIT) return 'too-long';
  return foresee(sheet, size) === 'full' ? 'page-full' : null;
}

/** `wasm` is the address of sqlite3.wasm, or its bytes. */
export async function loadEngine(wasm: string | URL | Uint8Array<ArrayBuffer>): Promise<Engine> {
  // Both at once: neither needs the other until they are started.
  const [module, { default: init }] = await Promise.all([compile(wasm), import('@sqlite.org/sqlite-wasm')]);
  // Memory only: turns off every kind of browser storage this build knows. Inside a worker it could start another one for that.
  // SQLite reads this global when it starts, and removes it.
  Object.assign(globalThis, { sqlite3ApiConfig: { disable: { vfs: { kvvfs: true, opfs: true, 'opfs-vfs': true, 'opfs-wl': true, 'opfs-sahpool': true } } } });
  const sqlite3 = await new Promise<Awaited<ReturnType<typeof init>>>((done, fail) => {
    const start = init as (options: { instantiateWasm: (imports: WebAssembly.Imports, ready: (instance: WebAssembly.Instance) => void) => object }) => ReturnType<typeof init>;
    start({
      instantiateWasm(imports, ready) {
        WebAssembly.instantiate(module, imports).then(ready, fail);
        return {};
      },
    }).then(done, fail);
  });
  return { version: sqlite3.version.libVersion, open: () => openNotebook(sqlite3) };
}

async function compile(wasm: string | URL | Uint8Array<ArrayBuffer>): Promise<WebAssembly.Module> {
  if (wasm instanceof Uint8Array) return WebAssembly.compile(wasm);
  const response = await fetch(wasm);
  if (!response.ok) throw new Error(`sqlite3.wasm: ${response.status}`);
  // Compiling while it downloads works only when the server names the type right.
  if (response.headers.get('Content-Type')?.startsWith('application/wasm')) return WebAssembly.compileStreaming(response);
  return WebAssembly.compile(await response.arrayBuffer());
}

type Sqlite3 = Awaited<ReturnType<typeof import('@sqlite.org/sqlite-wasm')['default']>>;
type Value = string | number;

function openNotebook({ oo1, capi }: Sqlite3): Notebook {
  const db = new oo1.DB(':memory:', 'c');
  const log: { sql: string; result: string }[] = [];

  /** Runs one statement and keeps what was really run, with the values in their places. */
  function run(sql: string, values: Value[] = []): Value[][] {
    const statement = db.prepare(sql);
    try {
      if (values.length > 0) statement.bind(values);
      const rows: Value[][] = [];
      while (statement.step()) rows.push(statement.get([]) as Value[]);
      const count = /^(INSERT|DELETE)/.test(sql) ? db.changes() : rows.length;
      const result = sql.startsWith('PRAGMA') && rows[0] ? String(rows[0][0]) : statement.columnCount > 0 || count > 0 || sql.startsWith('DELETE') ? `${count} ${count === 1 ? 'row' : 'rows'}` : 'ok';
      log.push({ sql: capi.sqlite3_expanded_sql(statement), result });
      return rows;
    } finally {
      statement.finalize();
    }
  }
  const notes = (rows: Value[][]): Note[] => rows.map(([row, text]) => ({ row: Number(row), text: String(text) }));
  const file = (): Uint8Array => capi.sqlite3_js_db_export(db);
  const sheet = (): Sheet => sheetOf(file(), TABLE);

  for (const sql of SETUP) run(sql);

  return {
    sqliteVersion: capi.sqlite3_libversion(),
    log,
    insert(text) {
      const reason = refusal(sheet(), text);
      if (reason) throw new NotebookError(reason);
      run(`INSERT INTO ${TABLE}(body) VALUES (?)`, [text]);
      return { row: Number(capi.sqlite3_last_insert_rowid(db)), text };
    },
    remove(row) {
      run(`DELETE FROM ${TABLE} WHERE id = ?`, [row]);
      return db.changes();
    },
    search(text) {
      // The whole text and not a piece of it: a letter that says only "cat" is not the note about cat food.
      return notes(run(`SELECT id, body FROM ${TABLE} WHERE body = ?`, [text]));
    },
    all: () => notes(run(`SELECT id, body FROM ${TABLE} ORDER BY id`)),
    setTrueEraser(on) { run(`PRAGMA secure_delete = ${on ? 'ON' : 'OFF'}`); },
    copyClean() { run('VACUUM'); },
    file,
    sheet,
    close: () => db.close(),
  };
}
