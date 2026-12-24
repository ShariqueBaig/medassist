import { get, post } from './api.js';
import { h, icon, toast, confirmBox, busy, field, empty } from './dom.js';
import { t, fmtWhen, fmtTime } from './i18n.js';
import { createCalls } from './call.js';
import { passwordForm } from './patient.js';

export function doctorApp({ me, header }) {
    const list = h('aside', { class: 'visit-list' });
    const work = h('div', { class: 'work' }, h('p', { class: 'empty big' }, t('pick')));
    let openId = null;
    let transcriptBox = null;
    const addLine = (l) => {
        if (!transcriptBox) return;
        transcriptBox.querySelector('.empty')?.remove();
        transcriptBox.append(h('p', { dir: 'auto' }, h('strong', {}, `${t(l.role)}: `), l.text));
    };
    const calls = createCalls({ me, onTranscript: addLine, onChange: (on) => el.classList.toggle('in-call', on) });
    const el = h('div', { class: 'doctor-app' }, header(me), h('div', { class: 'doctor-grid' }, list, h('main', {}, calls.panel, work)));

    async function drawList() {
        const { today, appointments, refills } = await get('/doctor/appointments');
        const up = appointments.filter((a) => a.status === 'upcoming');
        const day = (a) => a.starts_at.slice(0, 10);
        const item = (a) => h('button', { type: 'button', class: 'visit', 'aria-current': a.id === openId ? 'true' : null, onclick: () => openVisit(a.id) },
            h('span', {}, h('strong', {}, a.patient_name), h('small', { dir: 'auto' }, a.reason)), h('span', { class: 'when' }, day(a) === today ? fmtTime(a.starts_at.slice(11)) : fmtWhen(a.starts_at)),
            a.urgent ? h('span', { class: 'tag bad' }, t('urgent')) : null);
        const group = (key, items, always) => (items.length || always) && [h('h2', {}, t(key)), items.length ? items.map(item) : empty(t('no_visits'))];
        list.replaceChildren(...[
            group('earlier', up.filter((a) => day(a) < today)), group('today_visits', up.filter((a) => day(a) === today), true), group('later', up.filter((a) => day(a) > today)),
            refills.length > 0 && [h('h2', {}, t('refills')), refills.map((r) => h('div', { class: 'card refill' }, h('p', {}, h('strong', {}, r.patient_name)), h('p', { dir: 'auto' }, `${r.medicine}, ${r.dosage}`),
                h('div', { class: 'row' }, [[true, 'approve'], [false, 'decline']].map(([approve, k]) => h('button', { class: 'btn', type: 'button', onclick: (e) => busy(e.currentTarget, async () => { await post(`/doctor/prescriptions/${r.id}/refill`, { approve }); await drawList(); }) }, t(k))))))],
            group('done_visits', appointments.filter((a) => a.status === 'completed').reverse().slice(0, 20)),
            !me.isDemo && h('button', { class: 'btn quiet', type: 'button', onclick: passwordForm }, t('change_pw')),
        ].flat(3).filter(Boolean));
    }

    async function openVisit(id) {
        if (calls.active()) return;
        openId = id;
        try {
            const v = await get(`/doctor/appointments/${id}`);
            if (openId !== id) return;
            work.replaceChildren(...workspace(v));
            await drawList();
            work.scrollIntoView({ block: 'start' });
        } catch (err) { toast(err.message, 'error'); }
    }

    function age(dob) {
        const now = new Date();
        const b = new Date(`${dob}T00:00:00Z`);
        return now.getUTCFullYear() - b.getUTCFullYear() - ((now.getUTCMonth() - b.getUTCMonth() || now.getUTCDate() - b.getUTCDate()) < 0 ? 1 : 0);
    }

    function summaryCard(v) {
        const body = h('div', {});
        const show = (s) => body.replaceChildren(...(s.engine === 'gemini' ? [
            h('dl', {}, ['symptoms', 'duration', 'severity'].map((k) => [h('dt', {}, t(k)), h('dd', { dir: 'auto' }, s[k])])),
            s.considerations.length > 0 && [h('p', { class: 'label' }, t('consider')), h('ul', { dir: 'auto' }, s.considerations.map((c) => h('li', {}, c)))], h('p', { class: 'fine' }, t('summary_ai')),
        ] : [h('ul', { dir: 'auto' }, s.quotes.map((q) => h('li', {}, q))), h('p', { class: 'fine' }, t('summary_rules'))]).flat().filter(Boolean));
        const said = v.triage.messages.some((m) => m.role === 'user');
        const make = h('button', { class: 'btn', type: 'button', onclick: () => busy(make, async () => show(await post(`/doctor/appointments/${v.id}/summary`))) }, t('make_summary'));
        if (v.ai_summary) show(v.ai_summary); else if (!said) body.append(empty(t('no_chat')));
        return h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, t('summary')), said && make), body,
            said && h('details', {}, h('summary', {}, t('full_chat')), v.triage.messages.map((m) => h('p', { dir: 'auto' }, h('strong', {}, `${t(m.role === 'user' ? 'patient' : 'assistant')}: `), m.text))));
    }

    function workspace(v) {
        const p = v.patient;
        const isOpen = v.status === 'upcoming';
        transcriptBox = h('div', { class: 'lines' }, v.transcript.length === 0 && empty(t('none')));
        v.transcript.forEach(addLine);
        const hintList = h('ul', { dir: 'auto' });
        const hintBtn = h('button', { class: 'btn', type: 'button', onclick: () => busy(hintBtn, async () => {
            const { hints } = await post(`/doctor/appointments/${v.id}/hints`);
            if (!hints || !hints.length) toast(t('no_hints')); else hintList.replaceChildren(...hints.map((x) => h('li', {}, x)));
        }) }, t('get_hints'));

        const rxList = h('ul', { class: 'rx' }, v.prescriptions.map((r) => h('li', { dir: 'auto' }, `${r.medicine}, ${r.dosage}`)));
        const medicine = h('input', { type: 'text', required: true, maxlength: 120, dir: 'auto' });
        const dosage = h('input', { type: 'text', required: true, maxlength: 200, dir: 'auto' });
        const instructions = h('input', { type: 'text', maxlength: 500, dir: 'auto' });
        const addRx = h('button', { class: 'btn primary', type: 'submit' }, t('add_rx'));
        const prescribe = async (override) => {
            try {
                await post(`/doctor/appointments/${v.id}/prescriptions`, { medicine: medicine.value, dosage: dosage.value, notes: instructions.value, override_allergy: override });
            } catch (err) {
                if (err.body?.allergy && !override) return (await confirmBox(t('allergy_warn', { a: err.body.allergy }), t('prescribe_anyway'), t('cancel_rx'))) ? prescribe(true) : undefined;
                throw err;
            }
            rxList.append(h('li', { dir: 'auto' }, `${medicine.value}, ${dosage.value}`));
            medicine.value = dosage.value = instructions.value = '';
            toast(t('rx_added'), 'success');
        };
        const diagnosis = h('input', { type: 'text', required: true, maxlength: 300, dir: 'auto' });
        const notes = h('textarea', { rows: 4, maxlength: 4000, dir: 'auto' });
        const finish = h('button', { class: 'btn primary', type: 'submit' }, t('finish'));
        const fact = (k, value, alert) => h('div', { class: alert && value ? 'fact alert' : 'fact' }, h('dt', {}, t(k)), h('dd', { dir: 'auto' }, value || t('not_said')));

        return [
            h('section', { class: 'card banner' },
                h('div', { class: 'row between' },
                    h('div', {}, h('h1', {}, p.full_name), h('p', {}, [p.date_of_birth && t('age', { n: age(p.date_of_birth) }), p.gender && t(p.gender), fmtWhen(v.starts_at)].filter(Boolean).join(', ')), v.reason && h('p', { dir: 'auto' }, v.reason)),
                    isOpen && h('div', { class: 'row' }, h('button', { class: 'btn success', type: 'button', onclick: (e) => busy(e.currentTarget, () => calls.start(v.id, true)) }, icon('video'), t('video_call')),
                        h('button', { class: 'btn', type: 'button', onclick: (e) => busy(e.currentTarget, () => calls.start(v.id, false)) }, icon('phone'), t('audio_call')))),
                v.triage.urgent && h('p', { class: 'tag bad' }, t('urgent')),
                h('dl', { class: 'facts' }, fact('allergies', p.allergies, true), fact('conditions', p.conditions), fact('medications', p.medications))),
            h('div', { class: 'cols' },
                h('div', {}, summaryCard(v),
                    h('section', { class: 'card' }, h('h2', {}, t('transcript')), transcriptBox, isOpen && [h('h2', {}, t('hints')), hintList, hintBtn]),
                    v.history.length > 0 && h('section', { class: 'card' }, h('h2', {}, t('history')), v.history.map((x) => h('details', {}, h('summary', {}, `${fmtWhen(x.starts_at)}: ${x.diagnosis}`), h('p', { class: 'pre', dir: 'auto' }, x.notes))))),
                h('div', {},
                    h('section', { class: 'card' }, h('h2', {}, t('prescribe')), rxList, h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); busy(addRx, () => prescribe(false)); } },
                        field(t('medicine'), medicine), field(t('dosage'), dosage), field(t('instructions'), instructions), addRx)),
                    h('section', { class: 'card' }, h('h2', {}, t('visit_notes')), isOpen
                        ? h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); busy(finish, async () => {
                            if (!await confirmBox(t('finish_q'), t('finish'), t('not_yet'))) return;
                            await post(`/doctor/appointments/${v.id}/complete`, { diagnosis: diagnosis.value, notes: notes.value });
                            toast(t('finished'), 'success');
                            await openVisit(v.id);
                        }); } }, field(t('assessment'), diagnosis), field(t('notes'), notes), finish)
                        : [h('p', { dir: 'auto' }, h('strong', {}, v.diagnosis)), h('p', { class: 'pre', dir: 'auto' }, v.notes)]))),
        ];
    }

    const refresh = () => drawList().catch((err) => toast(err.message, 'error'));
    const timer = setInterval(() => { if (!calls.active()) drawList().catch(() => {}); }, 30000);
    refresh();
    return { el, inCall: calls.active, stop() { clearInterval(timer); calls.stop(); } };
}
