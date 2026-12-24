'use strict';
const http = require('http');
const { openDb } = require('./lib/db');
const { createAi } = require('./lib/ai');
const { seedDemo, demoAccounts } = require('./lib/seed');
const { createApp } = require('./app');
const { attachSockets } = require('./sockets');

/** Build the whole server without listening, so tests can use it too. */
async function createServer(config, { ai = createAi(config) } = {}) {
    const db = await openDb(config.dataFile);
    const seedIfEmpty = () => { if (config.demo && !db.get('SELECT id FROM doctors LIMIT 1')) seedDemo(db, config); };
    seedIfEmpty();
    let sockets;
    const { app, auth, logAccess } = createApp({ db, config, ai, demoAccounts, onLogout: (s) => sockets.endSession(s) });
    const server = http.createServer(app);
    sockets = attachSockets(server, { db, auth, logAccess });
    if (config.demo && config.demoResetHours > 0) {
        setInterval(() => { sockets.io.disconnectSockets(true); db.wipe(); seedIfEmpty(); }, config.demoResetHours * 3600000).unref();
    }
    return { server, app, db, io: sockets.io };
}

module.exports = { createServer };
