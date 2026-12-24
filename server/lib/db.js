'use strict';
/** SQLite through sql.js (no native build). The whole file is written atomically after each change. */
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const SCHEMA_VERSION = 3;

const SCHEMA = `
CREATE TABLE patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    date_of_birth TEXT,
    gender TEXT CHECK (gender IN ('male','female','other')),
    allergies TEXT NOT NULL DEFAULT '',
    conditions TEXT NOT NULL DEFAULT '',
    medications TEXT NOT NULL DEFAULT '',
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE TABLE doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    experience_years INTEGER NOT NULL DEFAULT 0,
    work_days TEXT NOT NULL DEFAULT '1,2,3,4,5,6',
    start_time TEXT NOT NULL DEFAULT '09:00',
    end_time TEXT NOT NULL DEFAULT '17:00',
    is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK (role IN ('patient','doctor')),
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE TABLE triage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    messages TEXT NOT NULL DEFAULT '[]',
    specialty TEXT,
    urgent INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
-- starts_at is clinic local time, 'YYYY-MM-DDTHH:MM'
CREATE TABLE appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    doctor_id INTEGER NOT NULL REFERENCES doctors(id),
    starts_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming','completed','cancelled')),
    reason TEXT NOT NULL DEFAULT '',
    triage_id INTEGER REFERENCES triage(id),
    ai_summary TEXT,
    transcript TEXT NOT NULL DEFAULT '[]',
    diagnosis TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
-- The database itself refuses double bookings.
CREATE UNIQUE INDEX one_booking_per_doctor_slot ON appointments(doctor_id, starts_at) WHERE status <> 'cancelled';
CREATE UNIQUE INDEX one_booking_per_patient_slot ON appointments(patient_id, starts_at) WHERE status <> 'cancelled';
CREATE TABLE prescriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    appointment_id INTEGER NOT NULL REFERENCES appointments(id),
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    doctor_id INTEGER NOT NULL REFERENCES doctors(id),
    medicine TEXT NOT NULL,
    dosage TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','refill_requested','stopped')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE TABLE access_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    patient_id INTEGER NOT NULL,
    actor_role TEXT NOT NULL,
    actor_id INTEGER NOT NULL,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL
);
CREATE TRIGGER access_log_no_update BEFORE UPDATE ON access_log BEGIN SELECT RAISE(ABORT, 'access log is append-only'); END;
CREATE TRIGGER access_log_no_delete BEFORE DELETE ON access_log BEGIN SELECT RAISE(ABORT, 'access log is append-only'); END;
PRAGMA user_version = ${SCHEMA_VERSION};
`;

/** @param {string|null} file null keeps the database in memory (tests). */
async function openDb(file) {
    const SQL = await initSqlJs();
    let raw = null;
    let inTransaction = false;

    const create = () => {
        raw = new SQL.Database();
        raw.exec(SCHEMA);
        raw.exec('PRAGMA foreign_keys = ON');
    };

    if (file && fs.existsSync(file)) {
        raw = new SQL.Database(fs.readFileSync(file));
        const version = raw.exec('PRAGMA user_version')[0].values[0][0];
        if (version !== SCHEMA_VERSION) {
            raw.close();
            const backup = `${file}.v${version}-${Date.now()}.bak`;
            fs.renameSync(file, backup);
            console.log(`Older database format found. Kept as ${path.basename(backup)}; starting a new one.`);
            create();
        }
    } else {
        create();
    }
    raw.exec('PRAGMA foreign_keys = ON');

    function save() {
        if (!file || inTransaction) return;
        const data = Buffer.from(raw.export());
        raw.exec('PRAGMA foreign_keys = ON'); // export() resets pragmas
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, data, { mode: 0o600 });
        fs.renameSync(tmp, file);
    }

    function all(sql, params = []) {
        const stmt = raw.prepare(sql);
        try {
            stmt.bind(params);
            const rows = [];
            while (stmt.step()) rows.push(stmt.getAsObject());
            return rows;
        } finally {
            stmt.free();
        }
    }

    const db = {
        all,
        get: (sql, params) => all(sql, params)[0] || null,
        run(sql, params = []) {
            raw.run(sql, params);
            const changes = raw.getRowsModified();
            const id = raw.exec('SELECT last_insert_rowid()')[0].values[0][0];
            save();
            return { changes, id };
        },
        transaction(fn) {
            raw.exec('BEGIN');
            inTransaction = true;
            let result;
            try {
                result = fn();
                raw.exec('COMMIT');
            } catch (err) {
                raw.exec('ROLLBACK');
                throw err;
            } finally {
                inTransaction = false;
            }
            save();
            return result;
        },
        /** Start again with an empty database (demo reset). */
        wipe() {
            raw.close();
            create();
            save();
        },
    };
    save();
    return db;
}

module.exports = { openDb };
