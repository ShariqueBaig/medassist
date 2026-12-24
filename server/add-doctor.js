'use strict';
/** Doctors cannot sign themselves up. Stop the server, then: npm run add-doctor */
const crypto = require('crypto');
const readline = require('readline/promises');
const bcrypt = require('bcryptjs');
const { loadConfig } = require('./config');
const { openDb } = require('./lib/db');
const { SPECIALTIES } = require('./lib/triage');

(async () => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const name = (await rl.question('Full name: ')).trim();
    const email = (await rl.question('Email: ')).trim().toLowerCase();
    const specialty = (await rl.question(`Specialty (${SPECIALTIES.join(', ')}): `)).trim();
    rl.close();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !SPECIALTIES.includes(specialty)) throw new Error('Check the name, email and specialty.');
    const password = crypto.randomBytes(12).toString('base64url');
    const db = await openDb(loadConfig().dataFile);
    db.run('INSERT INTO doctors (email, password_hash, full_name, specialty) VALUES (?,?,?,?)', [email, bcrypt.hashSync(password, 10), name, specialty]);
    console.log(`Added ${name}. First password (shown once, change it after signing in): ${password}`);
})().catch((err) => { console.error(err.message); process.exit(1); });
