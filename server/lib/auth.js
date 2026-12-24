'use strict';
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const COOKIE = 'medassist_session';
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
// Compared when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);
const TABLES = { patient: 'patients', doctor: 'doctors' };

function readCookie(header) {
    for (const part of (header || '').split(';')) {
        const i = part.indexOf('=');
        if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
    }
    return null;
}

function createAuth(db, config) {
    const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, path: '/' };

    /** Resolve a cookie header to a signed-in user, or null. Identity never comes from the client. */
    function userFromCookie(header) {
        const token = readCookie(header);
        if (!token) return null;
        const tokenHash = hash(token);
        const s = db.get('SELECT * FROM sessions WHERE token_hash = ?', [tokenHash]);
        if (!s || s.expires_at <= Date.now()) return null;
        const u = db.get(`SELECT id, email, full_name, is_demo FROM ${TABLES[s.role]} WHERE id = ?`, [s.user_id]);
        return u && { id: u.id, role: s.role, name: u.full_name, email: u.email, isDemo: !!u.is_demo, session: tokenHash };
    }

    return {
        userFromCookie,
        async checkPassword(role, email, password) {
            const row = db.get(`SELECT id, password_hash FROM ${TABLES[role]} WHERE email = ?`, [email]);
            const ok = await bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);
            return row && ok ? row.id : null;
        },
        hashPassword: (password) => bcrypt.hash(password, 10),
        startSession(res, role, userId) {
            const token = crypto.randomBytes(32).toString('base64url');
            db.run('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
            db.run('INSERT INTO sessions (token_hash, role, user_id, expires_at) VALUES (?,?,?,?)',
                [hash(token), role, userId, Date.now() + config.sessionHours * 3600000]);
            res.cookie(COOKIE, token, { ...cookieOptions, maxAge: config.sessionHours * 3600000 });
        },
        endSession(res, user) {
            db.run('DELETE FROM sessions WHERE token_hash = ?', [user.session]);
            res.clearCookie(COOKIE, cookieOptions);
        },
        endOtherSessions(user) {
            db.run('DELETE FROM sessions WHERE role = ? AND user_id = ? AND token_hash <> ?', [user.role, user.id, user.session]);
        },
        requireRole: (role) => (req, res, next) => {
            const user = userFromCookie(req.headers.cookie);
            if (!user) return res.status(401).json({ error: 'Please sign in.' });
            if (role && user.role !== role) return res.status(403).json({ error: 'Your account cannot do this.' });
            req.user = user;
            next();
        },
    };
}

/** Small fixed-window limiter. One process only; use a shared store if you run several. */
function createLimiter(max, windowMs) {
    const hits = new Map();
    return {
        take(key) {
            const now = Date.now();
            if (hits.size > 5000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
            let h = hits.get(key);
            if (!h || h.until <= now) hits.set(key, (h = { n: 0, until: now + windowMs }));
            return ++h.n <= max;
        },
        clear: (key) => hits.delete(key),
    };
}

module.exports = { createAuth, createLimiter };
