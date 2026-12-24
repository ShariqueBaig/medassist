'use strict';
/** Appointments are stored in clinic local time, so a server in another time zone cannot shift them. */

function clinicNow(timeZone, date = new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
        timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(date).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const asUtc = (local) => Date.parse(`${local}:00Z`);
const minutesUntil = (startsAt, now) => Math.round((asUtc(startsAt) - asUtc(now)) / 60000);

function isRealDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    const d = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Every 30-minute slot a doctor works on a date, as 'HH:MM'. */
function workingSlots(doctor, date) {
    const weekday = String(new Date(`${date}T00:00:00Z`).getUTCDay());
    if (!doctor.work_days.split(',').includes(weekday)) return [];
    const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    const slots = [];
    for (let m = mins(doctor.start_time); m + 30 <= mins(doctor.end_time); m += 30) {
        slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    }
    return slots;
}

module.exports = { clinicNow, minutesUntil, isRealDate, addDays, workingSlots };
