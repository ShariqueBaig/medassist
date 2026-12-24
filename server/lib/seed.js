'use strict';
/** Fictional people for the demo. Dates are relative to today so the demo always looks current. */
const bcrypt = require('bcryptjs');
const { clinicNow, addDays, workingSlots } = require('./time');

const PASSWORDS = { patient: 'patient123', doctor: 'doctor123' };
const DOCTORS = [
    ['fatima.rizwan@demo.medassist.example', 'Dr. Fatima Rizwan', 'General Physician', 12],
    ['usman.ali@demo.medassist.example', 'Dr. Usman Ali', 'Cardiologist', 20],
    ['zainab.bashir@demo.medassist.example', 'Dr. Zainab Bashir', 'Dermatologist', 8],
    ['bilal.malik@demo.medassist.example', 'Dr. Bilal Malik', 'Pediatrician', 15],
    ['sadia.pervez@demo.medassist.example', 'Dr. Sadia Pervez', 'Neurologist', 18],
];
const PATIENTS = [
    ['ahmed.raza@demo.medassist.example', 'Ahmed Raza', '1985-03-15', 'male', 'Penicillin', 'Migraine; mild high blood pressure', 'Sumatriptan when needed'],
    ['hina.tariq@demo.medassist.example', 'Hina Tariq', '1990-07-22', 'female', '', 'Eczema; seasonal allergies', 'Moisturising cream'],
    ['kamran.shah@demo.medassist.example', 'Kamran Shah', '1978-11-08', 'male', '', '', ''],
];

function seedDemo(db, config) {
    const today = clinicNow(config.timeZone).slice(0, 10);
    const current = clinicNow(config.timeZone);
    const hash = { patient: bcrypt.hashSync(PASSWORDS.patient, 10), doctor: bcrypt.hashSync(PASSWORDS.doctor, 10) };
    const taken = new Set();
    const slot = (doctorId, direction, skip = 0) => {
        const doctor = db.get('SELECT * FROM doctors WHERE id = ?', [doctorId]);
        for (let d = direction > 0 ? 0 : 1, left = skip; d < 60; d++) {
            const date = addDays(today, d * direction);
            for (const time of workingSlots(doctor, date)) {
                const at = `${date}T${time}`;
                if (taken.has(`${doctorId}${at}`) || (direction > 0 && at <= current)) continue;
                if (left-- > 0) continue;
                taken.add(`${doctorId}${at}`);
                return at;
            }
        }
        throw new Error('no free demo slot');
    };
    const chat = (patientId, urgent, specialty, lines) => db.run(
        'INSERT INTO triage (patient_id, messages, specialty, urgent) VALUES (?,?,?,?)',
        [patientId, JSON.stringify(lines.map((text, i) => ({ role: i % 2 ? 'assistant' : 'user', text }))), specialty, urgent]).id;

    db.transaction(() => {
        for (const [email, name, specialty, years] of DOCTORS) {
            db.run('INSERT INTO doctors (email, password_hash, full_name, specialty, experience_years, is_demo) VALUES (?,?,?,?,?,1)',
                [email, hash.doctor, name, specialty, years]);
        }
        for (const [email, name, dob, gender, allergies, conditions, medications] of PATIENTS) {
            db.run(`INSERT INTO patients (email, password_hash, full_name, phone, date_of_birth, gender, allergies, conditions, medications, is_demo)
                VALUES (?,?,?,'',?,?,?,?,?,1)`, [email, hash.patient, name, dob, gender, allergies, conditions, medications]);
        }
        const past = (p, d, reason, diagnosis, notes, skip) => db.run(
            "INSERT INTO appointments (patient_id, doctor_id, starts_at, status, reason, diagnosis, notes) VALUES (?,?,?,'completed',?,?,?)",
            [p, d, slot(d, -1, skip), reason, diagnosis, notes]).id;
        const a1 = past(1, 1, 'Headaches for three days', 'Migraine', 'Keep a headache diary. Rest in a dark room. Return if attacks become more frequent.', 40);
        const a2 = past(2, 3, 'Dry, itchy hands', 'Eczema, improving', 'Continue moisturiser. Wear gloves for washing up.', 60);
        const rx = (a, p, d, m, dose, notes, status) => db.run(
            'INSERT INTO prescriptions (appointment_id, patient_id, doctor_id, medicine, dosage, notes, status) VALUES (?,?,?,?,?,?,?)', [a, p, d, m, dose, notes, status]);
        rx(a1, 1, 1, 'Sumatriptan', '50 mg when needed', 'Take at the start of a migraine. No more than two doses a day.', 'refill_requested');
        rx(a2, 2, 3, 'Moisturising cream', 'Apply freely', 'Use after washing hands and before bed.', 'active');

        const t1 = chat(1, 0, 'General Physician', ['The headache is back since yesterday', 'How bad is it on a scale of 1 to 10?',
            'About 7, bright light makes it worse', 'Any other symptoms, or medicine for it?', 'Some nausea. I took one sumatriptan last night',
            'Thank you. A General Physician is a good place to start.']);
        const t2 = chat(2, 0, 'Dermatologist', ['The rash on my hands has come back', 'How long have you had it?', 'About a week, since the weather got cold',
            'Thank you. A Dermatologist is a good place to start.']);
        const next = (p, d, reason, t, skip) => db.run('INSERT INTO appointments (patient_id, doctor_id, starts_at, reason, triage_id) VALUES (?,?,?,?,?)',
            [p, d, slot(d, 1, skip), reason, t]);
        next(1, 1, 'Headache with nausea', t1, 0);
        next(3, 1, 'Yearly check-up', null, 1);
        next(2, 3, 'Hand rash', t2, 2);
    });
}

const demoAccounts = () => ({
    patient: PATIENTS.map(([email, name]) => ({ email, name })), doctor: DOCTORS.map(([email, name, specialty]) => ({ email, name, specialty })),
    passwords: PASSWORDS,
});

module.exports = { seedDemo, demoAccounts };
