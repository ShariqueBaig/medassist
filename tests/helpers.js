'use strict';
const { loadConfig } = require('../server/config');
const { createServer } = require('../server/create');
const { createAi } = require('../server/lib/ai');

/** Stands in for Gemini, so tests are free and repeatable. */
const fakeGemini = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'When did it start?', specialty: 'unknown', ready: false, urgent: false }) }] } }] }) });

async function start({ env = {}, ai = createAi({ geminiKey: 'test', geminiModel: 'test', aiDailyLimit: 1000 }, fakeGemini), speech } = {}) {
    const config = { ...loadConfig({ DEMO_MODE: '1', ...env }), dataFile: null };
    const made = await createServer(config, { ai, ...(speech && { speech }) });
    await new Promise((r) => made.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${made.server.address().port}`;
    const client = () => {
        const c = { cookie: '' };
        c.call = async (method, path, body, headers = {}) => {
            const res = await fetch(base + path, {
                method, headers: { cookie: c.cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
                body: body !== undefined ? JSON.stringify(body) : undefined,
            });
            const set = res.headers.getSetCookie()[0];
            if (set) { c.setCookie = set; c.cookie = set.split(';')[0]; }
            const type = res.headers.get('content-type') || '';
            return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() };
        };
        c.get = (p) => c.call('GET', p);
        c.post = (p, b = {}) => c.call('POST', p, b);
        return c;
    };
    const as = async (role, who) => {
        const c = client();
        const r = await c.post('/api/login', { role, email: `${who}@demo.medassist.example`, password: `${role}123` });
        if (r.status !== 200) throw new Error(`login failed: ${r.status}`);
        return c;
    };
    const freeSlot = async (c, doctorId, skip = 0) => {
        // Two weeks out: the demo's own visits are in the next few days and move with the time of day.
        for (let d = 14; d < 40; d++) {
            const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
            const free = (await c.get(`/api/doctors/${doctorId}/slots?date=${date}`)).body.slots.filter((s) => s.free);
            if (free.length > skip) return `${date}T${free[skip].time}`;
        }
        throw new Error('no slot');
    };
    const stop = () => new Promise((r) => { made.io.close(() => r()); made.server.closeAllConnections(); });
    return { ...made, base, client, as, freeSlot, stop };
}
module.exports = { start };
