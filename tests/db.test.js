'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const initSqlJs = require('sql.js');
const { openDb } = require('../server/lib/db');

const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'medassist-')), 'x.db');

test('data survives a restart, and links are still enforced after saving', async () => {
    const file = temp();
    const a = await openDb(file);
    a.run("INSERT INTO patients (email, password_hash, full_name) VALUES ('a@b.c', 'x', 'A')");
    assert.throws(() => a.run("INSERT INTO appointments (patient_id, doctor_id, starts_at) VALUES (1, 99, '2030-01-01T09:00')"), /FOREIGN KEY/);
    assert.equal((await openDb(file)).get('SELECT full_name FROM patients').full_name, 'A');
});
test('a failed transaction leaves nothing behind', async () => {
    const db = await openDb(null);
    assert.throws(() => db.transaction(() => { db.run("INSERT INTO patients (email, password_hash, full_name) VALUES ('a@b.c','x','A')"); throw new Error('stop'); }));
    assert.equal(db.get('SELECT COUNT(*) AS n FROM patients').n, 0);
});
test('an old version 1 or 2 database is kept as a backup', async () => {
    const file = temp();
    const SQL = await initSqlJs();
    const old = new SQL.Database();
    old.run('CREATE TABLE patients (id INTEGER)');
    fs.writeFileSync(file, Buffer.from(old.export()));
    assert.equal((await openDb(file)).get('SELECT COUNT(*) AS n FROM patients').n, 0);
    assert.equal(fs.readdirSync(path.dirname(file)).filter((f) => f.endsWith('.bak')).length, 1);
});
