// backend/database/db.js
const path = require("path");
const fs = require("fs");

// ============================================================
// SQLITE DRIVER
// ============================================================
// The backend runs inside Electron's main process, so a native module has to be
// compiled against Electron's own ABI. When that rebuild is missing, sqlite3
// aborts with "Could not locate the bindings file" and the app never starts.
// Node 22.13+ / Electron 35+ ship SQLite inside the runtime, so we open the
// database with the built-in `node:sqlite` module and only fall back to the
// npm `sqlite`/`sqlite3` packages on an older runtime.
//
// Both drivers are wrapped in the same small async API used across the backend:
//   db.exec(sql)         -> Promise<void>
//   db.all(sql, params)  -> Promise<row[]>
//   db.get(sql, params)  -> Promise<row | undefined>
//   db.run(sql, params)  -> Promise<{ lastID, changes }>
//   db.close()           -> Promise<void>
let driverPromise = null;

function loadDriver() {
    if (driverPromise) return driverPromise;
    driverPromise = (async () => {
        try {
            const { DatabaseSync } = require("node:sqlite");
            return { kind: "node:sqlite", DatabaseSync };
        } catch (err) {
            // Runtime without node:sqlite (Node < 22.13 / old Electron).
        }

        try {
            const sqlite3 = require("sqlite3").verbose();
            const { open } = require("sqlite");
            return { kind: "sqlite3", open, sqlite3 };
        } catch (err) {
            throw new Error(
                "No SQLite driver is available. This build needs Electron 35+ / Node 22.13+ " +
                "(built-in node:sqlite), or the sqlite3 package rebuilt for Electron. " +
                `Last error: ${err.message}`
            );
        }
    })();
    return driverPromise;
}

function bindArgs(params) {
    if (params === undefined || params === null) return [];
    return Array.isArray(params) ? params : [params];
}

function plainRow(row) {
    return row ? { ...row } : row;
}

class NodeSqliteDatabase {
    constructor(DatabaseSync, filename) {
        this.db = new DatabaseSync(filename);
    }

    async exec(sql) {
        this.db.exec(sql);
    }

    async all(sql, params) {
        const rows = this.db.prepare(sql).all(...bindArgs(params));
        return rows.map(plainRow);
    }

    async get(sql, params) {
        const row = this.db.prepare(sql).get(...bindArgs(params));
        return plainRow(row);
    }

    async run(sql, params) {
        const info = this.db.prepare(sql).run(...bindArgs(params));
        return {
            lastID: Number(info.lastInsertRowid),
            changes: Number(info.changes),
        };
    }

    async close() {
        this.db.close();
    }
}

async function openDatabase(dbFilePath) {
    const driver = await loadDriver();
    if (driver.kind === "node:sqlite") {
        return new NodeSqliteDatabase(driver.DatabaseSync, dbFilePath);
    }
    return driver.open({
        filename: dbFilePath,
        driver: driver.sqlite3.Database,
    });
}

let dbPromise = null;

async function initSchema(db) {
    await db.exec(`
        CREATE TABLE IF NOT EXISTS watchlist (
            anime_id INTEGER PRIMARY KEY,
            title TEXT,
            image TEXT,
            status TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS history (
            anime_id INTEGER PRIMARY KEY,
            title TEXT NOT NULL,
            title_english TEXT,
            image TEXT,
            episode INTEGER DEFAULT 1,
            watched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            hidden INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS downloads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            anime_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            episode INTEGER NOT NULL,
            image TEXT,
            file_path TEXT NOT NULL,
            file_size INTEGER DEFAULT 0,
            status TEXT DEFAULT 'downloading',
            progress INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

    `);

    const cols = await db.all("PRAGMA table_info(history)");
    if (!cols.some((c) => c.name === "hidden")) {
        await db.exec("ALTER TABLE history ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
    }
    if (!cols.some((c) => c.name === "title_english")) {
        await db.exec("ALTER TABLE history ADD COLUMN title_english TEXT");
    }

    const downloadCols = await db.all("PRAGMA table_info(downloads)");
    if (!downloadCols.some((c) => c.name === "error")) {
        await db.exec("ALTER TABLE downloads ADD COLUMN error TEXT");
    }
}

function getDB() {
    if (!dbPromise) {
        dbPromise = (async () => {
            const dataDir = process.env.APPDATA
                ? path.join(process.env.APPDATA, "AnimeViewer")
                : path.resolve(__dirname, "..");

            if (!fs.existsSync(dataDir)) {
                fs.mkdirSync(dataDir, { recursive: true });
            }

            const dbFilePath = path.join(dataDir, "database.sqlite");
            const db = await openDatabase(dbFilePath);

            await db.exec(`
                PRAGMA journal_mode=WAL;
                PRAGMA synchronous=NORMAL;
                PRAGMA busy_timeout=5000;
            `);

            await initSchema(db);
            await db.exec("PRAGMA wal_checkpoint(TRUNCATE)");

            return db;
        })().catch((err) => {
            dbPromise = null;
            throw err;
        });
    }
    return dbPromise;
}

async function closeDB() {
    if (!dbPromise) return;
    try {
        const db = await dbPromise;
        await db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
        await db.close();
    } catch (error) {
        console.error("Error while closing database:", error);
    } finally {
        dbPromise = null;
    }
}

async function getSetting(key, fallback = null) {
    const db = await getDB();
    const row = await db.get("SELECT value FROM settings WHERE key = ?", [key]);
    return row ? row.value : fallback;
}

async function setSetting(key, value) {
    const db = await getDB();
    await db.run(
        `INSERT INTO settings (key, value, updated_at)
         VALUES (?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`,
        [key, value]
    );
}

async function deleteSetting(key) {
    const db = await getDB();
    await db.run("DELETE FROM settings WHERE key = ?", [key]);
}

module.exports = getDB;
module.exports.closeDB = closeDB;
module.exports.getSetting = getSetting;
module.exports.setSetting = setSetting;
module.exports.deleteSetting = deleteSetting;
