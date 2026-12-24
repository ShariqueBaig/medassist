'use strict';
/** Call signalling. Who you are comes from the session cookie; which call you may join comes from the database. */
const { Server } = require('socket.io');
const { createLimiter } = require('./lib/auth');
const { sameOrigin } = require('./app');

const MAX_LINES = 2000;

function attachSockets(server, { db, auth, logAccess }) {
    const io = new Server(server, {
        serveClient: true,
        maxHttpBufferSize: 1e5,
        allowRequest: (req, done) => done(null, sameOrigin(req)),
    });
    const events = createLimiter(600, 60000);
    const calls = new Map(); // appointment id -> { video, joined: Map(role -> socket id) }
    const userRoom = (role, id) => `user:${role}:${id}`;
    const callRoom = (id) => `call:${id}`;

    io.use((socket, next) => {
        const user = auth.userFromCookie(socket.request.headers.cookie);
        if (!user) return next(new Error('unauthorised'));
        socket.data.user = user;
        next();
    });

    const appointmentFor = (user, id) => (Number.isInteger(id)
        ? db.get(`SELECT * FROM appointments WHERE id = ? AND status = 'upcoming' AND ${user.role === 'doctor' ? 'doctor_id' : 'patient_id'} = ?`, [id, user.id])
        : null);

    function endCall(id) {
        if (!calls.delete(id)) return;
        io.to(callRoom(id)).emit('call:ended', { id });
        io.in(callRoom(id)).socketsLeave(callRoom(id));
    }

    io.on('connection', (socket) => {
        const { user } = socket.data;
        socket.join([userRoom(user.role, user.id), `session:${user.session}`]);

        // A signed-out or expired session stops working at once, and floods are dropped.
        socket.use((packet, next) => {
            if (!auth.userFromCookie(socket.request.headers.cookie)) return socket.disconnect(true);
            if (events.take(socket.id)) next();
        });

        const leave = () => {
            const id = socket.data.call;
            socket.data.call = null;
            const call = id && calls.get(id);
            if (call && call.joined.get(user.role) === socket.id) endCall(id);
        };

        const join = (id, call) => {
            leave();
            socket.join(callRoom(id));
            socket.data.call = id;
            call.joined.set(user.role, socket.id);
        };
        const inCall = () => calls.has(socket.data.call) && socket.rooms.has(callRoom(socket.data.call));
        const reply = (ack, value) => { if (typeof ack === 'function') ack(value); };

        socket.on('call:start', (msg, ack) => {
            const a = user.role === 'doctor' && appointmentFor(user, msg && msg.id);
            if (!a) return reply(ack, { error: 'This visit is not open.' });
            const room = userRoom('patient', a.patient_id);
            if (!io.sockets.adapter.rooms.get(room)) return reply(ack, { error: 'The patient is not online.' });
            endCall(a.id);
            const call = { video: msg.video === true, joined: new Map() };
            calls.set(a.id, call);
            join(a.id, call);
            logAccess(user, a.patient_id, 'started_call');
            io.to(room).emit('call:incoming', { id: a.id, doctor: user.name, video: call.video });
            reply(ack, { ok: true });
        });

        socket.on('call:accept', (msg, ack) => {
            const a = user.role === 'patient' && appointmentFor(user, msg && msg.id);
            const call = a && calls.get(a.id);
            if (!call || call.joined.has('patient')) return reply(ack, { error: 'This call has ended.' });
            join(a.id, call);
            socket.to(userRoom('patient', user.id)).emit('call:answered', { id: a.id });
            socket.to(callRoom(a.id)).emit('call:ready', { id: a.id });
            reply(ack, { ok: true });
        });

        socket.on('call:decline', (msg) => {
            const a = user.role === 'patient' && appointmentFor(user, msg && msg.id);
            const call = a && calls.get(a.id);
            if (call && !call.joined.has('patient')) {
                io.to(callRoom(a.id)).emit('call:declined', { id: a.id });
                endCall(a.id);
            }
        });

        // Only the two people in the call can exchange these.
        socket.on('signal', (payload) => {
            if (inCall()) socket.to(callRoom(socket.data.call)).emit('signal', payload);
        });

        socket.on('transcript', (msg) => {
            const id = socket.data.call;
            const line = msg && typeof msg.text === 'string' ? msg.text.trim().slice(0, 1000) : '';
            if (!line || !inCall()) return;
            const a = appointmentFor(user, id);
            if (!a) return;
            const transcript = JSON.parse(a.transcript);
            if (transcript.length >= MAX_LINES) return;
            const entry = { role: user.role, text: line, at: new Date().toISOString() };
            transcript.push(entry);
            db.run('UPDATE appointments SET transcript = ? WHERE id = ?', [JSON.stringify(transcript), id]);
            io.to(callRoom(id)).emit('transcript', entry);
        });

        socket.on('call:end', leave);
        socket.on('disconnect', leave);
    });

    return { io, endSession: (session) => io.in(`session:${session}`).disconnectSockets(true) };
}

module.exports = { attachSockets };
