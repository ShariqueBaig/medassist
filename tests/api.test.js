'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');
const { createAi } = require('../server/lib/ai');

let s;
before(async () => { s = await start(); });
after(() => s.stop());

test('every private route refuses visitors who are not signed in', async () => {
    const c = s.client();
    for (const p of ['/api/me', '/api/doctors', '/api/doctors/1/slots', '/api/my/appointments', '/api/my/profile', '/api/my/prescriptions',
        '/api/my/export', '/api/my/access-log', '/api/doctor/appointments', '/api/doctor/appointments/1']) {
        assert.equal((await c.get(p)).status, 401, p);
    }
    for (const p of ['/api/triage', '/api/my/appointments', '/api/doctor/appointments/1/prescriptions', '/api/doctor/appointments/1/complete']) {
        assert.equal((await c.post(p)).status, 401, p);
    }
    c.cookie = 'medassist_session=made-up';
    assert.equal((await c.get('/api/me')).status, 401);
});

test('the old open routes are gone', async () => {
    const c = await s.as('patient', 'ahmed.raza');
    for (const p of ['/api/patients/2', '/api/patients/2/appointments', '/api/appointments', '/api/prescriptions']) {
        assert.equal((await c.get(p)).status, 404, p);
    }
});

test('patients and doctors cannot use each other\'s routes', async () => {
    const p = await s.as('patient', 'ahmed.raza');
    const d = await s.as('doctor', 'fatima.rizwan');
    assert.equal((await p.get('/api/doctor/appointments')).status, 403);
    assert.equal((await d.get('/api/my/profile')).status, 403);
});

test('a doctor sees only patients who booked with them', async () => {
    const owner = await s.as('doctor', 'fatima.rizwan');
    const other = await s.as('doctor', 'usman.ali');
    const { appointments } = (await owner.get('/api/doctor/appointments')).body;
    const { id } = appointments.find((a) => a.patient_name === 'Ahmed Raza' && a.status === 'upcoming');
    assert.equal((await owner.get(`/api/doctor/appointments/${id}`)).body.patient.allergies, 'Penicillin');
    assert.equal((await other.get(`/api/doctor/appointments/${id}`)).status, 404);
    for (const action of ['summary', 'hints', 'complete', 'prescriptions']) {
        assert.equal((await other.post(`/api/doctor/appointments/${id}/${action}`, { medicine: 'x', dosage: 'y', diagnosis: 'z' })).status, 404, action);
    }
});

test('a patient cannot touch another patient\'s appointments, prescriptions or chats', async () => {
    const a = await s.as('patient', 'ahmed.raza');
    const b = await s.as('patient', 'hina.tariq');
    const appt = (await a.get('/api/my/appointments')).body.find((x) => x.status === 'upcoming');
    assert.equal((await b.post(`/api/my/appointments/${appt.id}/cancel`)).status, 404);
    assert.equal((await b.post(`/api/my/appointments/${appt.id}/reschedule`, { starts_at: await s.freeSlot(b, 1) })).status, 404);
    const rx = (await a.get('/api/my/prescriptions')).body[0];
    assert.equal((await b.post(`/api/my/prescriptions/${rx.id}/refill`)).status, 409);
    const chat = (await a.post('/api/triage', { message: 'I have a cough' })).body;
    assert.equal((await b.post('/api/triage', { message: 'hello', triage_id: chat.triage_id })).status, 404);
    assert.equal((await b.post('/api/my/appointments', { doctor_id: 1, starts_at: await s.freeSlot(b, 1), triage_id: chat.triage_id })).status, 404);
});

test('patients see who opened their record, and nobody can edit that log', async () => {
    const d = await s.as('doctor', 'zainab.bashir');
    const p = await s.as('patient', 'hina.tariq');
    const { id } = (await d.get('/api/doctor/appointments')).body.appointments.find((a) => a.status === 'upcoming');
    const count = async () => (await p.get('/api/my/access-log')).body.filter((l) => l.actor_name === 'Dr. Zainab Bashir').length;
    const n = await count();
    await d.get(`/api/doctor/appointments/${id}`);
    assert.equal(await count(), n + 1);
    assert.throws(() => s.db.run('DELETE FROM access_log'), /append-only/);
    assert.throws(() => s.db.run("UPDATE access_log SET actor_name = 'x'"), /append-only/);
});

test('booking: valid slot works, double booking, past times and odd times are refused', async () => {
    const a = await s.as('patient', 'kamran.shah');
    const b = await s.as('patient', 'hina.tariq');
    const at = await s.freeSlot(a, 2);
    const both = await Promise.all([a, b].map((c) => c.post('/api/my/appointments', { doctor_id: 2, starts_at: at })));
    assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await a.post('/api/my/appointments', { doctor_id: 2, starts_at: '2020-01-06T09:00' })).status, 409);
    for (const bad of [`${at.slice(0, 10)}T03:00`, `${at.slice(0, 10)}T09:07`, '2026-02-31T09:00', 'soon', '', null, '2999-01-01T09:00']) {
        assert.equal((await a.post('/api/my/appointments', { doctor_id: 2, starts_at: bad })).status, 400, String(bad));
    }
    assert.throws(() => s.db.run('INSERT INTO appointments (patient_id, doctor_id, starts_at) VALUES (1, 2, ?)', [at]), /UNIQUE/);
});

test('one patient cannot hold two visits at the same time', async () => {
    const c = await s.as('patient', 'ahmed.raza');
    const at = await s.freeSlot(c, 4, 9);
    assert.equal((await c.post('/api/my/appointments', { doctor_id: 4, starts_at: at })).status, 201);
    assert.equal((await c.post('/api/my/appointments', { doctor_id: 5, starts_at: at })).status, 409);
});

test('cancelling frees the slot, and rescheduling moves it', async () => {
    const c = s.client();
    await c.post('/api/register', { full_name: 'Mover', email: 'mover@example.com', password: 'a long password' });
    const [x, y] = [await s.freeSlot(c, 5), await s.freeSlot(c, 5, 1)];
    const { id } = (await c.post('/api/my/appointments', { doctor_id: 5, starts_at: x })).body;
    assert.equal((await c.post(`/api/my/appointments/${id}/reschedule`, { starts_at: y })).status, 200);
    assert.equal(await s.freeSlot(c, 5), x);
    assert.equal((await c.post(`/api/my/appointments/${id}/cancel`)).status, 200);
    assert.equal((await c.post(`/api/my/appointments/${id}/cancel`)).status, 409);
    assert.equal((await c.post('/api/my/appointments', { doctor_id: 5, starts_at: y })).status, 201);
});

test('prescribing warns about a listed allergy and records an override', async () => {
    const d = await s.as('doctor', 'fatima.rizwan');
    const p = await s.as('patient', 'ahmed.raza');
    const { id } = (await d.get('/api/doctor/appointments')).body.appointments.find((a) => a.patient_name === 'Ahmed Raza' && a.status === 'upcoming');
    const rx = { medicine: 'Penicillin V 250 mg', dosage: 'twice daily' };
    const warned = await d.post(`/api/doctor/appointments/${id}/prescriptions`, rx);
    assert.equal(warned.status, 409);
    assert.equal(warned.body.allergy, 'Penicillin');
    assert.equal((await d.post(`/api/doctor/appointments/${id}/prescriptions`, { ...rx, override_allergy: true })).status, 201);
    assert.equal((await p.get('/api/my/access-log')).body[0].action, 'prescribed_despite_allergy');
    assert.equal((await d.post(`/api/doctor/appointments/${id}/prescriptions`, { medicine: 'Paracetamol', dosage: '500 mg' })).status, 201);
});

test('refill: patient asks, the prescribing doctor decides', async () => {
    const p = await s.as('patient', 'hina.tariq');
    const d = await s.as('doctor', 'zainab.bashir');
    const other = await s.as('doctor', 'usman.ali');
    const rx = (await p.get('/api/my/prescriptions')).body[0];
    assert.equal((await p.post(`/api/my/prescriptions/${rx.id}/refill`)).status, 200);
    assert.equal((await other.post(`/api/doctor/prescriptions/${rx.id}/refill`, { approve: true })).status, 404);
    assert.equal((await d.post(`/api/doctor/prescriptions/${rx.id}/refill`, { approve: true })).status, 200);
    assert.equal((await p.get('/api/my/prescriptions')).body[0].status, 'active');
});

test('closing a visit shares the notes with the patient and cannot be repeated', async () => {
    const d = await s.as('doctor', 'fatima.rizwan');
    const p = await s.as('patient', 'kamran.shah');
    const { id } = (await d.get('/api/doctor/appointments')).body.appointments.find((a) => a.patient_name === 'Kamran Shah');
    assert.equal((await d.post(`/api/doctor/appointments/${id}/complete`, { notes: 'x' })).status, 400);
    assert.equal((await d.post(`/api/doctor/appointments/${id}/complete`, { diagnosis: 'Healthy', notes: 'Come back in a year' })).status, 200);
    assert.equal((await d.post(`/api/doctor/appointments/${id}/complete`, { diagnosis: 'Changed' })).status, 409);
    assert.equal((await p.get('/api/my/appointments')).body.find((a) => a.id === id).diagnosis, 'Healthy');
});

test('registration, profile, export and password change', async () => {
    const c = s.client();
    const me = { full_name: 'Test Person', email: 'New@Example.com', password: 'a long password' };
    assert.equal((await c.post('/api/register', { ...me, password: 'short' })).status, 400);
    assert.equal((await c.post('/api/register', { ...me, date_of_birth: '2999-01-01' })).status, 400);
    assert.equal((await c.post('/api/register', me)).status, 201);
    assert.equal((await s.client().post('/api/register', me)).status, 409);
    assert.equal((await c.get('/api/me')).body.role, 'patient');
    assert.equal((await c.call('PUT', '/api/my/profile', { allergies: 'Peanuts', gender: 'robot' })).status, 400);
    assert.equal((await c.call('PUT', '/api/my/profile', { allergies: 'Peanuts' })).status, 200);
    const out = await c.get('/api/my/export');
    assert.equal(out.body.profile.allergies, 'Peanuts');
    assert.ok(!JSON.stringify(out.body).includes('password'));

    const second = s.client();
    await second.post('/api/login', { role: 'patient', email: 'new@example.com', password: me.password });
    assert.equal((await c.post('/api/password', { current: 'wrong', next: 'another long one' })).status, 400);
    assert.equal((await c.post('/api/password', { current: me.password, next: 'another long one' })).status, 200);
    assert.equal((await c.get('/api/me')).status, 200);
    assert.equal((await second.get('/api/me')).status, 401, 'other sessions end');
});

test('demo accounts cannot have their password changed', async () => {
    const c = await s.as('patient', 'ahmed.raza');
    assert.equal((await c.post('/api/password', { current: 'patient123', next: 'locked everyone out' })).status, 403);
});

test('sessions: cookie flags, only a hash stored, sign-out works', async () => {
    const c = await s.as('patient', 'ahmed.raza');
    assert.match(c.setCookie, /HttpOnly/);
    assert.match(c.setCookie, /SameSite=Strict/);
    const token = c.cookie.split('=')[1];
    assert.equal(s.db.get('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?', [token]).n, 0);
    const old = c.cookie;
    await c.post('/api/logout');
    c.cookie = old;
    assert.equal((await c.get('/api/me')).status, 401);
});

test('expired sessions stop working', async () => {
    const c = await s.as('patient', 'kamran.shah');
    s.db.run("UPDATE sessions SET expires_at = 1 WHERE user_id = 3 AND role = 'patient'");
    assert.equal((await c.get('/api/me')).status, 401);
});

test('writes from another site or without JSON are refused', async () => {
    const c = await s.as('patient', 'ahmed.raza');
    assert.equal((await c.call('POST', '/api/triage', { message: 'x' }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await c.call('POST', '/api/logout', undefined, { 'content-type': 'text/plain' })).status, 415);
    const res = await fetch(`${s.base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' });
    assert.equal(res.status, 400);
});

test('without AI the chat says it is unavailable, and booking still works', async () => {
    const off = await start({ ai: createAi({ geminiKey: '' }) });
    try {
        const c = await off.as('patient', 'kamran.shah');
        const r = await c.post('/api/triage', { message: 'I have a cough' });
        assert.deepEqual([r.status, r.body.ai_unavailable], [503, true]);
        assert.equal((await c.post('/api/triage', { message: 'I have chest pain' })).body.urgent, true);
        assert.equal((await c.post('/api/my/appointments', { doctor_id: 1, starts_at: await off.freeSlot(c, 1) })).status, 201);
    } finally { await off.stop(); }
});

test('odd input gets a clear refusal, not a crash', async () => {
    const c = await s.as('patient', 'ahmed.raza');
    for (const message of [{ a: 1 }, ['x'], 5, '', '   ', 'x'.repeat(1001)]) {
        assert.equal((await c.post('/api/triage', { message })).status, 400);
    }
    assert.equal((await c.get("/api/doctors/1%20OR%201=1/slots")).status, 404);
    assert.equal((await c.get('/api/doctors/1/slots?date=x&date=y')).status, 400);
    assert.equal((await c.post('/api/login', { email: { $ne: null }, password: 'x' })).status, 400);
    assert.equal((await c.post('/api/triage', { message: 'x'.repeat(40000) })).status, 413);
});

test('pages carry a strict content policy with no inline scripts', async () => {
    const r = await s.client().get('/');
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.ok(!csp.includes('unsafe'));
    assert.doesNotMatch(r.body, /<script(?![^>]*src=)|\son\w+=|style="/i);
});

test('password guessing is slowed down', async () => {
    const c = s.client();
    const tries = [];
    for (let i = 0; i < 9; i++) tries.push((await c.post('/api/login', { role: 'doctor', email: 'sadia.pervez@demo.medassist.example', password: 'nope' })).status);
    assert.equal(tries[7], 401);
    assert.equal(tries[8], 429);
});

test('behind a proxy, a changing port does not reset the password limit', async () => {
    const proxied = await start({ env: { TRUST_PROXY: '1' } });
    try {
        const codes = [];
        for (let i = 0; i < 9; i++) {
            codes.push((await proxied.client().call('POST', '/api/login', { email: 'x@example.com', password: 'nope' }, { 'x-forwarded-for': `203.0.113.9:${4000 + i}` })).status);
        }
        assert.equal(codes[8], 429);
    } finally { await proxied.stop(); }
});

test('production mode has no demo people and marks cookies secure', async () => {
    const prod = await start({ env: { NODE_ENV: 'production', DEMO_MODE: '0' } });
    try {
        const c = prod.client();
        assert.equal((await c.get('/api/config')).body.demo, null);
        assert.equal(prod.db.get('SELECT COUNT(*) AS n FROM doctors').n, 0);
        await c.post('/api/register', { full_name: 'A', email: 'a@example.com', password: 'a long password' });
        assert.match(c.setCookie, /Secure/);
    } finally { await prod.stop(); }
});
