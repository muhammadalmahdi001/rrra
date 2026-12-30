// The part of better-sqlite3 that server/db.js and server/store.js use, on top of sql.js.
let SQL = null;
export function setSqlJs(module) { SQL = module; }

export default class Database {
  constructor(bytes) {
    this.raw = new SQL.Database(bytes || undefined);
    this.depth = 0;
    this.raw.run('PRAGMA foreign_keys = ON');
  }

  prepare(sql) {
    const run = (params, onRow) => {
      const stmt = this.raw.prepare(sql);
      try {
        if (params.length) stmt.bind(params);
        while (stmt.step()) if (onRow(stmt) === false) break;
      } finally {
        stmt.free();
      }
    };
    return {
      get: (...params) => {
        let row;
        run(params, (s) => { row = s.getAsObject(); return false; });
        return row;
      },
      all: (...params) => {
        const rows = [];
        run(params, (s) => { rows.push(s.getAsObject()); });
        return rows;
      },
      run: (...params) => {
        run(params, () => {});
        const changes = this.raw.getRowsModified();
        const lastInsertRowid = this.raw.exec('SELECT last_insert_rowid()')[0].values[0][0];
        return { changes, lastInsertRowid };
      },
    };
  }

  exec(sql) { this.raw.exec(sql); return this; }

  pragma(source) { this.raw.exec(`PRAGMA ${source}`); }

  // Nested calls become savepoints, as in better-sqlite3.
  transaction(fn) {
    return (...args) => {
      const name = `sp${this.depth}`;
      this.raw.run(`SAVEPOINT ${name}`);
      this.depth++;
      try {
        const result = fn(...args);
        this.raw.run(`RELEASE ${name}`);
        return result;
      } catch (err) {
        this.raw.run(`ROLLBACK TO ${name}`);
        this.raw.run(`RELEASE ${name}`);
        throw err;
      } finally {
        this.depth--;
      }
    };
  }

  totalChanges() { return this.raw.exec('SELECT total_changes()')[0].values[0][0]; }

  // sql.js reopens the database on export, which resets pragmas.
  export() {
    const bytes = this.raw.export();
    this.raw.run('PRAGMA foreign_keys = ON');
    return bytes;
  }

  close() { this.raw.close(); }
}
