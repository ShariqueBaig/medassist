'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const { createAuth, createLimiter } = require('./lib/auth');
const { INTRO } = require('./lib/speech');
const { redact } = require('./lib/ai');
const { clinicNow, minutesUntil, isRealDate, addDays, workingSlots } = require('./lib/time');

class HttpError extends Error {
    constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
const fail = (status, message, extra) => { throw new HttpError(status, message, extra); };

/** Read a text field from a request body. */
function text(body, key, { max = 200, required = false, label = key } = {}) {
    const v = body ? body[key] : undefined;
    if (v === undefined || v === null || v === '') return required ? fail(400, `${label} is required.`) : '';
    if (typeof v !== 'string') fail(400, `${label} must be text.`);
    const t = v.trim();
    if (required && !t) fail(400, `${label} is required.`);
    if (t.length > max) fail(400, `${label} is too long (${max} characters at most).`);
    return t;
}
const id = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : fail(404, 'Not found.'));
const wrap = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res)).then((out) => {
    if (out !== undefined && !res.headersSent) res.json(out);
}).catch(next);

/** Visitor address for rate limits. Azure writes it as 'ip:port', and the port changes on every connection. */
function visitor(req) {
    const ip = req.ip || '';
    return ip.replace(/^\[(.+)\]:\d+$/, '$1').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
}

function sameOrigin(req) {
    const { origin, host } = req.headers;
    if (!origin) return true;
    try { return new URL(origin).host === host; } catch { return false; }
}

function createApp({ db, config, ai, speech, demoAccounts = () => null, onLogout = () => {} }) {
    const app = express();
    const auth = createAuth(db, config);
    const loginByAccount = createLimiter(8, 15 * 60000);
    const loginByIp = createLimiter(60, 15 * 60000);
    const signupByIp = createLimiter(10, 60 * 60000);
    const aiByUser = createLimiter(40, 10 * 60000);
    const speechByUser = createLimiter(60, 10 * 60000);
    const now = () => clinicNow(config.timeZone);

    if (config.trustProxy) app.set('trust proxy', 1);
    app.disable('x-powered-by');
    app.use(helmet({
        contentSecurityPolicy: {
            useDefaults: false,
            directives: {
                defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'"], mediaSrc: ["'self'", 'blob:'],
                connectSrc: ["'self'"], manifestSrc: ["'self'"], workerSrc: ["'self'"],
                baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"],
            },
        },
        referrerPolicy: { policy: 'no-referrer' },
        strictTransportSecurity: config.cookieSecure ? { maxAge: 15552000 } : false,
    }));
    app.use((req, res, next) => { res.set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()'); next(); });
    app.get(['/login.html', '/app.html'], (req, res) => res.redirect(301, '/')); // addresses from version 2
    app.use(express.static(path.join(__dirname, '..', 'public')));

    const api = express.Router();
    app.use('/api', api);
    api.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        if (!['GET', 'HEAD'].includes(req.method)) {
            if (!sameOrigin(req)) return res.status(403).json({ error: 'Request came from another site.' });
            if (!req.is('application/json')) return res.status(415).json({ error: 'Send JSON.' });
        }
        next();
    });
    api.use(express.json({ limit: '32kb' }));

    const logAccess = (user, patientId, action) => db.run(
        'INSERT INTO access_log (patient_id, actor_role, actor_id, actor_name, action) VALUES (?,?,?,?,?)',
        [patientId, user.role, user.id, user.name, action]);

    // ----- public -----
    api.get('/health', wrap(() => ({ ok: !!db.get('SELECT 1 AS x') })));
    api.get('/config', wrap(() => ({ demo: config.demo ? demoAccounts() : null, aiEnabled: ai.enabled() })));

    // ----- accounts -----
    api.post('/login', wrap(async (req, res) => {
        const role = req.body.role === 'doctor' ? 'doctor' : 'patient';
        const email = text(req.body, 'email', { required: true, label: 'Email' }).toLowerCase();
        const password = text(req.body, 'password', { required: true, label: 'Password' });
        const ip = visitor(req);
        const key = `${role}:${email}:${ip}`;
        if (!loginByIp.take(ip) || !loginByAccount.take(key)) fail(429, 'Too many attempts. Try again in 15 minutes.');
        const userId = await auth.checkPassword(role, email, password);
        if (!userId) fail(401, 'Wrong email or password.');
        loginByAccount.clear(key);
        auth.startSession(res, role, userId);
        return { ok: true };
    }));

    const profileFields = (body) => {
        const dob = text(body, 'date_of_birth', { label: 'Date of birth' });
        if (dob && (!isRealDate(dob) || dob > now().slice(0, 10) || dob < '1900-01-01')) fail(400, 'Enter a valid date of birth.');
        const gender = text(body, 'gender', { label: 'Gender' });
        if (gender && !['male', 'female', 'other'].includes(gender)) fail(400, 'Choose a valid gender.');
        return { phone: text(body, 'phone', { max: 30, label: 'Phone' }), date_of_birth: dob || null, gender: gender || null };
    };
    const newPassword = (body, key) => {
        const p = typeof body[key] === 'string' ? body[key] : '';
        if (p.length < 10) fail(400, 'Use a password of at least 10 characters.');
        if (Buffer.byteLength(p) > 72) fail(400, 'That password is too long.'); // bcrypt ignores anything past 72 bytes
        return p;
    };

    api.post('/register', wrap(async (req, res) => {
        if (!signupByIp.take(visitor(req))) fail(429, 'Too many new accounts from this network. Try later.');
        const name = text(req.body, 'full_name', { required: true, max: 80, label: 'Name' });
        const email = text(req.body, 'email', { required: true, max: 120, label: 'Email' }).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email.');
        const f = profileFields(req.body);
        const hash = await auth.hashPassword(newPassword(req.body, 'password'));
        if (db.get('SELECT id FROM patients WHERE email = ?', [email])) fail(409, 'An account with this email already exists.');
        const { id: userId } = db.run(
            'INSERT INTO patients (email, password_hash, full_name, phone, date_of_birth, gender) VALUES (?,?,?,?,?,?)',
            [email, hash, name, f.phone, f.date_of_birth, f.gender]);
        auth.startSession(res, 'patient', userId);
        res.status(201);
        return { ok: true };
    }));

    const any = auth.requireRole();
    api.get('/me', any, wrap((req) => ({
        id: req.user.id, role: req.user.role, name: req.user.name, email: req.user.email, isDemo: req.user.isDemo,
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, ...(config.turn ? [config.turn] : [])],
    })));
    api.post('/logout', any, wrap((req, res) => { auth.endSession(res, req.user); onLogout(req.user.session); return { ok: true }; }));
    api.post('/password', any, wrap(async (req) => {
        if (req.user.isDemo) fail(403, 'Demo accounts are shared, so their password cannot change.');
        if (!loginByAccount.take(`pw:${req.user.role}:${req.user.id}`)) fail(429, 'Too many attempts. Try again in 15 minutes.');
        const ok = await auth.checkPassword(req.user.role, req.user.email, String(req.body.current || ''));
        if (!ok) fail(400, 'Your current password is wrong.');
        const hash = await auth.hashPassword(newPassword(req.body, 'next'));
        db.run(`UPDATE ${req.user.role === 'doctor' ? 'doctors' : 'patients'} SET password_hash = ? WHERE id = ?`, [hash, req.user.id]);
        auth.endOtherSessions(req.user);
        return { ok: true };
    }));

    // ----- doctors and slots -----
    api.get('/doctors', any, wrap(() => db.all('SELECT id, full_name, specialty, experience_years FROM doctors ORDER BY full_name')));
    const freeSlots = (doctor, date) => {
        const taken = new Set(db.all("SELECT starts_at FROM appointments WHERE doctor_id = ? AND status <> 'cancelled' AND starts_at LIKE ?",
            [doctor.id, `${date}T%`]).map((a) => a.starts_at.slice(11)));
        const current = now();
        return workingSlots(doctor, date).map((time) => ({ time, free: !taken.has(time) && `${date}T${time}` > current }));
    };
    const getDoctor = (v) => db.get('SELECT * FROM doctors WHERE id = ?', [id(v)]) || fail(404, 'Doctor not found.');
    api.get('/doctors/:id/slots', any, wrap((req) => {
        const today = now().slice(0, 10);
        const date = req.query.date === undefined ? today : req.query.date;
        if (typeof date !== 'string' || !isRealDate(date)) fail(400, 'Choose a valid date.');
        return { date, today, slots: freeSlots(getDoctor(req.params.id), date) };
    }));
    function checkSlot(doctorId, startsAt) {
        const [date, time] = String(startsAt).split('T');
        if (!isRealDate(date)) fail(400, 'Choose a valid date and time.');
        if (date > addDays(now().slice(0, 10), 90)) fail(400, 'Bookings open 90 days ahead.');
        const slot = freeSlots(getDoctor(doctorId), date).find((s) => s.time === time);
        if (!slot) fail(400, 'The doctor does not work at that time.');
        if (!slot.free) fail(409, 'That time is no longer available. Please choose another.');
        return `${date}T${time}`;
    }
    const uniqueSlot = (fn) => {
        try { return fn(); } catch (err) {
            if (/UNIQUE/.test(err.message)) fail(409, 'You already have an appointment then, or the slot was just taken.');
            throw err;
        }
    };

    // ----- patient -----
    const patient = auth.requireRole('patient');
    const MY_APPOINTMENTS = `SELECT a.id, a.starts_at, a.status, a.reason, a.diagnosis, a.notes, a.doctor_id, d.full_name AS doctor_name, d.specialty
        FROM appointments a JOIN doctors d ON d.id = a.doctor_id WHERE a.patient_id = ? ORDER BY a.starts_at DESC`;
    const myAppointments = (user) => db.all(MY_APPOINTMENTS, [user.id]).map((a) => ({ ...a, minutes_until: minutesUntil(a.starts_at, now()) }));
    const myPrescriptions = (user) => db.all(`SELECT p.id, p.medicine, p.dosage, p.notes, p.status, p.created_at, d.full_name AS doctor_name
        FROM prescriptions p JOIN doctors d ON d.id = p.doctor_id WHERE p.patient_id = ? ORDER BY p.id DESC`, [user.id]);
    const myProfile = (user) => db.get(`SELECT full_name, email, phone, date_of_birth, gender, allergies, conditions, medications, created_at
        FROM patients WHERE id = ?`, [user.id]);
    const myAccessLog = (user) => db.all('SELECT at, actor_role, actor_name, action FROM access_log WHERE patient_id = ? ORDER BY id DESC LIMIT 200', [user.id]);

    api.post('/triage', patient, wrap(async (req) => {
        const message = text(req.body, 'message', { required: true, max: 1000, label: 'Message' });
        if (!aiByUser.take(`p${req.user.id}`)) fail(429, 'You are sending messages very quickly. Please wait a few minutes.');
        const row = req.body.triage_id
            ? db.get('SELECT * FROM triage WHERE id = ? AND patient_id = ?', [id(req.body.triage_id), req.user.id]) || fail(404, 'Conversation not found.')
            : null;
        const messages = row ? JSON.parse(row.messages) : [];
        if (messages.length >= 40) fail(400, 'This conversation is full. Please start a new one or book a doctor.');
        messages.push({ role: 'user', text: message });
        const out = await ai.triage(messages);
        if (!out) fail(503, 'The AI assistant is not available right now. You can still book a doctor.', { ai_unavailable: true });
        const { spoken, ...shown } = out;
        messages.push({ role: 'assistant', text: out.reply, ...(spoken && { spoken }) });
        let triageId = row && row.id;
        if (row) {
            db.run('UPDATE triage SET messages = ?, specialty = COALESCE(?, specialty), urgent = MAX(urgent, ?) WHERE id = ?',
                [JSON.stringify(messages), out.specialty, out.urgent ? 1 : 0, row.id]);
        } else {
            triageId = db.run('INSERT INTO triage (patient_id, messages, specialty, urgent) VALUES (?,?,?,?)',
                [req.user.id, JSON.stringify(messages), out.specialty, out.urgent ? 1 : 0]).id;
        }
        return { triage_id: triageId, ...shown };
    }));

    /** Reads out the greeting or the assistant's last reply. It never accepts text, so it cannot be used to voice anything else. */
    api.post('/speech', patient, wrap(async (req) => {
        if (!speechByUser.take(`p${req.user.id}`)) fail(429, 'Please wait a few minutes.');
        let words = INTRO[req.body.lang === 'ur' ? 'ur' : 'en'];
        if (req.body.triage_id) {
            const row = db.get('SELECT messages FROM triage WHERE id = ? AND patient_id = ?', [id(req.body.triage_id), req.user.id]) || fail(404, 'Conversation not found.');
            const last = JSON.parse(row.messages).filter((m) => m.role === 'assistant').pop();
            words = last.spoken || last.text;
        }
        return await speech.say(redact(words)) || fail(503, 'The voice is not available right now.');
    }));

    api.get('/my/appointments', patient, wrap((req) => myAppointments(req.user)));
    api.post('/my/appointments', patient, wrap((req, res) => {
        const reason = text(req.body, 'reason', { max: 300, label: 'Reason' });
        const triage = req.body.triage_id
            ? db.get('SELECT id FROM triage WHERE id = ? AND patient_id = ?', [id(req.body.triage_id), req.user.id]) || fail(404, 'Conversation not found.')
            : null;
        const open = db.get("SELECT COUNT(*) AS n FROM appointments WHERE patient_id = ? AND status = 'upcoming'", [req.user.id]).n;
        if (open >= 10) fail(400, 'You already have 10 upcoming appointments.');
        const doctorId = id(req.body.doctor_id);
        const startsAt = checkSlot(doctorId, req.body.starts_at);
        const out = uniqueSlot(() => db.run('INSERT INTO appointments (patient_id, doctor_id, starts_at, reason, triage_id) VALUES (?,?,?,?,?)',
            [req.user.id, doctorId, startsAt, reason, triage && triage.id]));
        res.status(201);
        return { id: out.id, starts_at: startsAt };
    }));
    const myUpcoming = (req) => {
        const a = db.get('SELECT * FROM appointments WHERE id = ? AND patient_id = ?', [id(req.params.id), req.user.id]) || fail(404, 'Appointment not found.');
        if (a.status !== 'upcoming') fail(409, 'Only upcoming appointments can change.');
        return a;
    };
    api.post('/my/appointments/:id/cancel', patient, wrap((req) => {
        db.run("UPDATE appointments SET status = 'cancelled' WHERE id = ?", [myUpcoming(req).id]);
        return { ok: true };
    }));
    api.post('/my/appointments/:id/reschedule', patient, wrap((req) => {
        const a = myUpcoming(req);
        const startsAt = checkSlot(a.doctor_id, req.body.starts_at);
        uniqueSlot(() => db.run('UPDATE appointments SET starts_at = ? WHERE id = ?', [startsAt, a.id]));
        return { ok: true, starts_at: startsAt };
    }));
    api.get('/my/prescriptions', patient, wrap((req) => myPrescriptions(req.user)));
    api.post('/my/prescriptions/:id/refill', patient, wrap((req) => {
        const { changes } = db.run("UPDATE prescriptions SET status = 'refill_requested' WHERE id = ? AND patient_id = ? AND status = 'active'",
            [id(req.params.id), req.user.id]);
        return changes ? { ok: true } : fail(409, 'This prescription cannot be refilled.');
    }));
    api.get('/my/profile', patient, wrap((req) => myProfile(req.user)));
    api.put('/my/profile', patient, wrap((req) => {
        const f = profileFields(req.body);
        const long = (k, label) => text(req.body, k, { max: 1000, label });
        db.run('UPDATE patients SET phone=?, date_of_birth=?, gender=?, allergies=?, conditions=?, medications=? WHERE id=?',
            [f.phone, f.date_of_birth, f.gender, long('allergies', 'Allergies'), long('conditions', 'Conditions'), long('medications', 'Medicines'), req.user.id]);
        return { ok: true };
    }));
    api.get('/my/access-log', patient, wrap((req) => myAccessLog(req.user)));
    api.get('/my/export', patient, wrap((req, res) => {
        res.set('Content-Disposition', 'attachment; filename="medassist-my-data.json"');
        return {
            profile: myProfile(req.user), appointments: myAppointments(req.user), prescriptions: myPrescriptions(req.user),
            conversations: db.all('SELECT created_at, messages, urgent FROM triage WHERE patient_id = ?', [req.user.id])
                .map((t) => ({ ...t, messages: JSON.parse(t.messages) })),
            call_transcripts: db.all("SELECT id AS appointment_id, transcript FROM appointments WHERE patient_id = ? AND transcript <> '[]'", [req.user.id])
                .map((t) => ({ ...t, transcript: JSON.parse(t.transcript) })),
            access_log: myAccessLog(req.user),
        };
    }));

    // ----- doctor: only patients who booked with this doctor -----
    const doctor = auth.requireRole('doctor');
    const ownAppointment = (req) => db.get('SELECT * FROM appointments WHERE id = ? AND doctor_id = ?', [id(req.params.id), req.user.id])
        || fail(404, 'Appointment not found.');
    const triageOf = (a) => {
        const t = a.triage_id && db.get('SELECT * FROM triage WHERE id = ?', [a.triage_id]);
        return t ? { messages: JSON.parse(t.messages), urgent: !!t.urgent, specialty: t.specialty } : { messages: [], urgent: false, specialty: null };
    };
    const profileText = (p) => `Known conditions: ${p.conditions || 'not stated'}\nAllergies: ${p.allergies || 'not stated'}\nCurrent medicines: ${p.medications || 'not stated'}`;

    api.get('/doctor/appointments', doctor, wrap((req) => ({
        today: now().slice(0, 10),
        appointments: db.all(`SELECT a.id, a.starts_at, a.status, a.reason, p.full_name AS patient_name, COALESCE(t.urgent, 0) AS urgent
            FROM appointments a JOIN patients p ON p.id = a.patient_id LEFT JOIN triage t ON t.id = a.triage_id
            WHERE a.doctor_id = ? AND a.status <> 'cancelled' ORDER BY a.starts_at`, [req.user.id]),
        refills: db.all(`SELECT r.id, r.medicine, r.dosage, p.full_name AS patient_name FROM prescriptions r JOIN patients p ON p.id = r.patient_id
            WHERE r.doctor_id = ? AND r.status = 'refill_requested' ORDER BY r.id`, [req.user.id]),
    })));
    api.get('/doctor/appointments/:id', doctor, wrap((req) => {
        const a = ownAppointment(req);
        const p = db.get(`SELECT id, full_name, date_of_birth, gender, phone, allergies, conditions, medications FROM patients WHERE id = ?`, [a.patient_id]);
        logAccess(req.user, a.patient_id, 'viewed_record');
        return {
            id: a.id, starts_at: a.starts_at, status: a.status, reason: a.reason, diagnosis: a.diagnosis, notes: a.notes,
            ai_summary: a.ai_summary ? JSON.parse(a.ai_summary) : null, transcript: JSON.parse(a.transcript), patient: p, triage: triageOf(a),
            prescriptions: db.all('SELECT id, medicine, dosage, notes, status FROM prescriptions WHERE appointment_id = ? ORDER BY id', [a.id]),
            // Earlier visits with this doctor only.
            history: db.all(`SELECT starts_at, reason, diagnosis, notes FROM appointments
                WHERE patient_id = ? AND doctor_id = ? AND status = 'completed' AND id <> ? ORDER BY starts_at DESC`, [a.patient_id, req.user.id, a.id]),
        };
    }));
    api.post('/doctor/appointments/:id/summary', doctor, wrap(async (req) => {
        const a = ownAppointment(req);
        if (!aiByUser.take(`d${req.user.id}`)) fail(429, 'Too many AI requests. Please wait a few minutes.');
        const p = db.get('SELECT allergies, conditions, medications FROM patients WHERE id = ?', [a.patient_id]);
        const summary = await ai.summarise({ messages: triageOf(a).messages, reason: a.reason, profile: profileText(p) });
        db.run('UPDATE appointments SET ai_summary = ? WHERE id = ?', [JSON.stringify(summary), a.id]);
        logAccess(req.user, a.patient_id, 'made_summary');
        return summary;
    }));
    api.post('/doctor/appointments/:id/hints', doctor, wrap(async (req) => {
        const a = ownAppointment(req);
        if (!aiByUser.take(`d${req.user.id}`)) fail(429, 'Too many AI requests. Please wait a few minutes.');
        const p = db.get('SELECT allergies, conditions, medications FROM patients WHERE id = ?', [a.patient_id]);
        const transcript = JSON.parse(a.transcript);
        return { hints: transcript.length ? await ai.hints(transcript, profileText(p)) : [] };
    }));
    api.post('/doctor/appointments/:id/complete', doctor, wrap((req) => {
        const a = ownAppointment(req);
        if (a.status !== 'upcoming') fail(409, 'This visit is already closed.');
        const diagnosis = text(req.body, 'diagnosis', { required: true, max: 300, label: 'Assessment' });
        const notes = text(req.body, 'notes', { max: 4000, label: 'Notes' });
        db.transaction(() => {
            db.run("UPDATE appointments SET status = 'completed', diagnosis = ?, notes = ? WHERE id = ?", [diagnosis, notes, a.id]);
            logAccess(req.user, a.patient_id, 'completed_visit');
        });
        return { ok: true };
    }));
    api.post('/doctor/appointments/:id/prescriptions', doctor, wrap((req, res) => {
        const a = ownAppointment(req);
        const medicine = text(req.body, 'medicine', { required: true, max: 120, label: 'Medicine' });
        const dosage = text(req.body, 'dosage', { required: true, max: 200, label: 'Dosage' });
        const notes = text(req.body, 'notes', { max: 500, label: 'Instructions' });
        const { allergies } = db.get('SELECT allergies FROM patients WHERE id = ?', [a.patient_id]);
        const clash = allergies.split(/[,;\n،]/).map((x) => x.trim()).filter((x) => x.length > 2)
            .find((x) => medicine.toLowerCase().includes(x.toLowerCase()) || x.toLowerCase().includes(medicine.toLowerCase()));
        if (clash && req.body.override_allergy !== true) {
            fail(409, `The patient lists an allergy to "${clash}".`, { allergy: clash });
        }
        const out = db.transaction(() => {
            const r = db.run('INSERT INTO prescriptions (appointment_id, patient_id, doctor_id, medicine, dosage, notes) VALUES (?,?,?,?,?,?)',
                [a.id, a.patient_id, req.user.id, medicine, dosage, notes]);
            logAccess(req.user, a.patient_id, clash ? 'prescribed_despite_allergy' : 'prescribed');
            return r;
        });
        res.status(201);
        return { id: out.id };
    }));
    api.post('/doctor/prescriptions/:id/refill', doctor, wrap((req) => {
        const rx = db.get("SELECT * FROM prescriptions WHERE id = ? AND doctor_id = ? AND status = 'refill_requested'", [id(req.params.id), req.user.id])
            || fail(404, 'Refill request not found.');
        const approve = req.body.approve === true;
        db.transaction(() => {
            db.run('UPDATE prescriptions SET status = ? WHERE id = ?', [approve ? 'active' : 'stopped', rx.id]);
            logAccess(req.user, rx.patient_id, approve ? 'approved_refill' : 'declined_refill');
        });
        return { ok: true };
    }));

    api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
    app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
        if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
        if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
        if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large.' });
        console.error(err);
        res.status(500).json({ error: 'Something went wrong. Please try again.' });
    });
    return { app, auth, logAccess };
}

module.exports = { createApp, sameOrigin };
