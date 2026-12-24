'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { start } = require('./helpers');

let s;
const open = [];
before(async () => { s = await start(); });
after(async () => { open.forEach((x) => x.close()); await s.stop(); });

const connect = (cookie, extra = {}) => new Promise((resolve, reject) => {
    const socket = io(s.base, { transports: ['websocket'], reconnection: false, forceNew: true, extraHeaders: { cookie, ...extra } });
    open.push(socket);
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
});
const next = (socket, event) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ${event}`)), 2000);
    socket.once(event, (v) => { clearTimeout(t); resolve(v); });
});
const silent = (socket, event) => new Promise((resolve) => {
    let got = false;
    socket.once(event, () => { got = true; });
    setTimeout(() => resolve(!got), 250);
});
async function people() {
    const [doc, pat, otherDoc, otherPat] = await Promise.all([s.as('doctor', 'fatima.rizwan'), s.as('patient', 'ahmed.raza'),
        s.as('doctor', 'usman.ali'), s.as('patient', 'hina.tariq')]);
    const { id } = (await doc.get('/api/doctor/appointments')).body.appointments.find((a) => a.patient_name === 'Ahmed Raza' && a.status === 'upcoming');
    return { doc, pat, otherDoc, otherPat, id };
}

test('strangers and other sites cannot connect', async () => {
    await assert.rejects(connect(''));
    const { pat } = await people();
    await assert.rejects(connect(pat.cookie, { origin: 'https://evil.example' }));
});

test('a full call: ring, accept, exchange, transcript saved, end', async () => {
    const { doc, pat, id } = await people();
    const [D, P] = await Promise.all([connect(doc.cookie), connect(pat.cookie)]);
    const ringing = next(P, 'call:incoming');
    assert.deepEqual(await D.emitWithAck('call:start', { id, video: true }), { ok: true });
    assert.deepEqual(await ringing, { id, doctor: 'Dr. Fatima Rizwan', video: true });
    const ready = next(D, 'call:ready');
    assert.deepEqual(await P.emitWithAck('call:accept', { id }), { ok: true });
    await ready;
    const signal = next(P, 'signal');
    D.emit('signal', { offer: 'x' });
    assert.deepEqual(await signal, { offer: 'x' });
    const line = next(D, 'transcript');
    P.emit('transcript', { text: ' my head hurts ', role: 'doctor' });
    const got = await line;
    assert.deepEqual([got.role, got.text], ['patient', 'my head hurts'], 'the speaker comes from the session');
    const ended = next(D, 'call:ended');
    P.emit('call:end');
    await ended;
    const saved = (await doc.get(`/api/doctor/appointments/${id}`)).body;
    assert.equal(saved.transcript[0].text, 'my head hurts');
    assert.ok(saved.triage.messages.length > 0, 'the intake chat is still there');
    D.close(); P.close();
});

test('nobody else can start, answer or listen to the call', async () => {
    const { doc, pat, otherDoc, otherPat, id } = await people();
    const [D, P, OD, OP] = await Promise.all([doc, pat, otherDoc, otherPat].map((c) => connect(c.cookie)));
    assert.ok((await OD.emitWithAck('call:start', { id })).error);
    assert.ok((await P.emitWithAck('call:start', { id })).error);
    await D.emitWithAck('call:start', { id });
    assert.ok((await OP.emitWithAck('call:accept', { id })).error);
    const quiet = [silent(D, 'signal'), silent(D, 'transcript'), silent(OP, 'signal')];
    OP.emit('signal', { offer: 'evil' });
    OD.emit('transcript', { text: 'evil' });
    P.emit('signal', { offer: 'not joined yet' });
    assert.deepEqual(await Promise.all(quiet), [true, true, true]);
    for (const bad of [undefined, null, {}, { id: 'x' }, { id: `${id}` }]) assert.ok((await D.emitWithAck('call:start', bad)).error);
    [D, P, OD, OP].forEach((x) => x.close());
});

test('declining tells the doctor; an offline patient is reported', async () => {
    const { doc, pat, id } = await people();
    const D = await connect(doc.cookie);
    assert.match((await D.emitWithAck('call:start', { id })).error, /not online/);
    const P = await connect(pat.cookie);
    await D.emitWithAck('call:start', { id });
    const declined = next(D, 'call:declined');
    P.emit('call:decline', { id });
    await declined;
    assert.ok((await P.emitWithAck('call:accept', { id })).error);
    D.close(); P.close();
});

test('signing out closes the live connection', async () => {
    const { pat } = await people();
    const P = await connect(pat.cookie);
    const gone = next(P, 'disconnect');
    await pat.post('/api/logout');
    await gone;
});
