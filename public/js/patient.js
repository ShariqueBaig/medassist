import { get, post, put } from './api.js';
import { h, icon, toast, modal, confirmBox, busy, field, empty } from './dom.js';
import { t, fmtWhen, fmtDate, fmtTime, fmtStamp } from './i18n.js';
import { createChat } from './chat.js';
import { createCalls } from './call.js';

const TABS = [['home', 'home'], ['chat', 'chat'], ['visits', 'calendar'], ['records', 'record']];

export function patientApp({ me, config, header }) {
    const view = h('main', { id: 'view', tabindex: '-1' });
    const nav = h('nav', { class: 'tabbar', 'aria-label': 'Main' });
    const chat = createChat({ aiEnabled: config.aiEnabled, onBook: book });
    const calls = createCalls({ me, onChange: (on) => el.classList.toggle('in-call', on) });
    const el = h('div', { class: 'patient' }, header(me), calls.panel, view, nav);
    let tab = 'home';
    const reminded = new Set();

    function draw() {
        nav.replaceChildren(...TABS.map(([name, ic]) => h('a', { href: `#${name}`, 'aria-current': name === tab ? 'page' : null }, icon(ic), h('span', {}, t(name)))));
        if (tab === 'chat') { view.replaceChildren(chat.el); chat.focus(); return; }
        const wanted = tab;
        view.replaceChildren(h('p', { class: 'loading' }, t('loading')));
        ({ home, visits, records })[tab]().then((c) => { if (tab === wanted) view.replaceChildren(...[c].flat(Infinity).filter(Boolean)); })
            .catch((err) => { if (tab === wanted) view.replaceChildren(empty(err.message)); });
    }
    const go = () => {
        const want = location.hash.slice(1);
        tab = TABS.some(([n]) => n === want) ? want : 'home';
        chat.stop();
        draw();
    };
    window.addEventListener('hashchange', go);

    const nextOf = (list) => list.filter((a) => a.status === 'upcoming' && a.minutes_until > -120).sort((a, b) => a.minutes_until - b.minutes_until)[0];

    async function home() {
        const next = nextOf(await get('/my/appointments'));
        const tile = (href, ic, title, text, click) => h('a', { class: 'tile', href, onclick: click }, icon(ic), h('strong', {}, title), h('span', {}, text));
        return [
            h('h1', {}, t('hello', { name: me.name.split(' ')[0] })),
            h('section', { class: 'hero' }, h('img', { src: '/media/avatar.jpg', alt: '' }),
                h('div', {}, h('h2', {}, t('ask_title')), h('p', {}, t('ask_text')), h('a', { class: 'btn light', href: '#chat' }, icon('chat'), t('start_chat')))),
            h('section', { class: 'card next' }, icon('calendar'), h('div', {}, h('h2', {}, t('next_visit')),
                next ? [h('p', {}, h('strong', {}, next.doctor_name), `, ${t(next.specialty)}`), h('p', {}, fmtWhen(next.starts_at),
                    next.minutes_until >= 0 && next.minutes_until <= 60 && ` (${t('in_min', { n: next.minutes_until })})`),
                next.minutes_until <= 60 && h('p', { class: 'fine' }, t('stay_open'))] : h('p', {}, t('no_next')))),
            h('div', { class: 'tiles' },
                tile('#home', 'calendar', t('book'), t('book_text'), (e) => { e.preventDefault(); book({}); }),
                tile('#records', 'pill', t('prescriptions'), t('rx_text')),
                tile('#records', 'record', t('records'), t('record_text')),
                tile('#records', 'shield', t('who_viewed'), t('privacy_text'))),
        ];
    }

    async function slotPicker(doctorId, onPick) {
        const { today } = await get(`/doctors/${doctorId}/slots`);
        const max = new Date(Date.parse(`${today}T00:00:00Z`) + 90 * 864e5).toISOString().slice(0, 10);
        const date = h('input', { type: 'date', value: today, min: today, max });
        const slots = h('div', { class: 'slots', role: 'group', 'aria-label': t('time') });
        let request = 0;
        const load = async () => {
            onPick(null);
            if (!date.value) return;
            const mine = ++request;
            slots.replaceChildren(t('loading'));
            try {
                const out = await get(`/doctors/${doctorId}/slots?date=${date.value}`);
                if (mine !== request) return;
                const free = out.slots.filter((s) => s.free);
                slots.replaceChildren(...(free.length ? free.map((s) => h('button', { type: 'button', class: 'slot', 'aria-pressed': 'false', onclick: (e) => {
                    slots.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
                    e.currentTarget.setAttribute('aria-pressed', 'true');
                    onPick(`${out.date}T${s.time}`);
                } }, fmtTime(s.time))) : [empty(t('no_slots'))]));
            } catch (err) { if (mine === request) slots.replaceChildren(empty(err.message)); }
        };
        date.addEventListener('change', load);
        await load();
        return h('div', {}, field(t('date'), date), h('p', { class: 'label' }, t('time')), slots);
    }

    async function book({ specialty, triageId }) {
        let doctors;
        try { doctors = await get('/doctors'); } catch (err) { toast(err.message, 'error'); return; }
        doctors.sort((a, b) => (b.specialty === specialty) - (a.specialty === specialty));
        const body = h('div', {});
        const dialog = modal(t('book'), body, { closeLabel: t('close') });
        const list = () => body.replaceChildren(h('p', { class: 'label' }, t('choose_doctor')), h('div', { class: 'doctors' }, doctors.map((d) =>
            h('button', { type: 'button', class: 'doctor', onclick: (e) => busy(e.currentTarget, () => times(d)) },
                h('span', { class: 'initials', 'aria-hidden': 'true' }, d.full_name.replace(/^Dr\.?\s*/, '').split(' ').map((x) => x[0]).join('').slice(0, 2)),
                h('span', {}, h('strong', {}, d.full_name), h('small', {}, `${t(d.specialty)}, ${t('years', { n: d.experience_years })}`)),
                d.specialty === specialty && h('span', { class: 'tag good' }, t('suggested'))))));
        async function times(d) {
            let chosen = null;
            const reason = h('input', { type: 'text', maxlength: 300, dir: 'auto' });
            const confirm = h('button', { class: 'btn primary wide', type: 'button', disabled: true, onclick: () => busy(confirm, async () => {
                await post('/my/appointments', { doctor_id: d.id, starts_at: chosen, reason: reason.value, triage_id: triageId });
                dialog.close();
                toast(t('booked', { when: fmtWhen(chosen) }), 'success');
                if (location.hash === '#visits') draw(); else location.hash = 'visits';
            }) }, t('choose_time'));
            const picker = await slotPicker(d.id, (at) => { chosen = at; confirm.disabled = !at; confirm.textContent = at ? `${t('confirm_book')}: ${fmtWhen(at)}` : t('choose_time'); });
            body.replaceChildren(h('button', { class: 'btn quiet', type: 'button', onclick: list }, t('choose_doctor')),
                h('p', {}, h('strong', {}, d.full_name), `, ${t(d.specialty)}`), picker, field(t('reason'), reason), triageId && h('p', { class: 'fine' }, t('shares_chat')), confirm);
        }
        list();
    }

    async function reschedule(a) {
        let chosen = null;
        const save = h('button', { class: 'btn primary wide', type: 'button', disabled: true, onclick: () => busy(save, async () => {
            await post(`/my/appointments/${a.id}/reschedule`, { starts_at: chosen });
            dialog.close();
            toast(t('moved', { when: fmtWhen(chosen) }), 'success');
            draw();
        }) }, t('move'));
        const picker = await slotPicker(a.doctor_id, (at) => { chosen = at; save.disabled = !at; });
        const dialog = modal(t('move'), h('div', {}, h('p', {}, a.doctor_name), picker, save), { closeLabel: t('close') });
    }

    async function visits() {
        const list = await get('/my/appointments');
        const up = list.filter((a) => a.status === 'upcoming').reverse();
        const past = list.filter((a) => a.status !== 'upcoming');
        const head = (a) => [h('div', { class: 'row between' }, h('h3', {}, a.doctor_name), a.status !== 'upcoming' && h('span', { class: 'tag' }, t(a.status === 'completed' ? 'completed' : 'cancelled_s'))),
            h('p', {}, `${t(a.specialty)}. ${fmtWhen(a.starts_at)}`), a.reason && h('p', { class: 'fine', dir: 'auto' }, a.reason)];
        return [
            h('div', { class: 'row between' }, h('h1', {}, t('visits')), h('button', { class: 'btn primary', type: 'button', onclick: () => book({}) }, t('book'))),
            h('h2', {}, t('upcoming')),
            up.length ? up.map((a) => h('article', { class: 'card' }, head(a), h('div', { class: 'row' },
                h('button', { class: 'btn', type: 'button', onclick: (e) => busy(e.currentTarget, () => reschedule(a)) }, t('move')),
                h('button', { class: 'btn', type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
                    if (!await confirmBox(t('cancel_q'), t('cancel'), t('keep'))) return;
                    await post(`/my/appointments/${a.id}/cancel`);
                    toast(t('cancelled'));
                    draw();
                }) }, t('cancel'))))) : empty(t('no_next')),
            h('h2', {}, t('past')),
            past.length ? past.map((a) => h('article', { class: 'card' }, head(a), a.diagnosis && h('p', { dir: 'auto' }, h('strong', {}, `${t('assessment')}: `), a.diagnosis),
                a.notes && h('p', { class: 'pre', dir: 'auto' }, a.notes))) : empty(t('none')),
        ];
    }

    async function records() {
        const [rx, p, log] = await Promise.all([get('/my/prescriptions'), get('/my/profile'), get('/my/access-log')]);
        const area = (v) => h('textarea', { rows: 2, maxlength: 1000, dir: 'auto', value: v });
        const inputs = {
            phone: h('input', { type: 'tel', maxlength: 30, dir: 'ltr', value: p.phone }), date_of_birth: h('input', { type: 'date', value: p.date_of_birth || '' }),
            gender: h('select', {}, [['', 'not_said'], ['female', 'female'], ['male', 'male'], ['other', 'other']].map(([v, k]) => h('option', { value: v }, t(k)))),
            allergies: area(p.allergies), conditions: area(p.conditions), medications: area(p.medications),
        };
        inputs.gender.value = p.gender || '';
        const save = h('button', { class: 'btn primary', type: 'submit' }, t('save'));
        return [
            h('h1', {}, t('records')),
            h('h2', {}, t('prescriptions')),
            rx.length ? rx.map((r) => h('article', { class: 'card' }, h('div', { class: 'row between' }, h('h3', { dir: 'auto' }, r.medicine), h('span', { class: `tag ${r.status === 'active' ? 'good' : ''}` }, t({ active: 'active', refill_requested: 'refill_sent', stopped: 'stopped' }[r.status]))),
                h('p', { dir: 'auto' }, r.dosage), r.notes && h('p', { class: 'fine', dir: 'auto' }, r.notes), h('p', { class: 'fine' }, t('by', { name: r.doctor_name, date: fmtDate(r.created_at.slice(0, 10)) })),
                r.status === 'active' && h('button', { class: 'btn', type: 'button', onclick: (e) => busy(e.currentTarget, async () => { await post(`/my/prescriptions/${r.id}/refill`); toast(t('refill_sent'), 'success'); draw(); }) }, t('refill')))) : empty(t('none')),
            h('h2', {}, t('details')),
            h('form', { class: 'card form', onsubmit: (e) => { e.preventDefault(); busy(save, async () => { await put('/my/profile', Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]))); toast(t('saved'), 'success'); }); } },
                h('p', { class: 'fine' }, t('details_help')),
                h('div', { class: 'grid3' }, field(t('phone'), inputs.phone), field(t('dob'), inputs.date_of_birth), field(t('gender'), inputs.gender)),
                field(t('allergies'), inputs.allergies), field(t('conditions'), inputs.conditions), field(t('medications'), inputs.medications), save),
            h('h2', {}, t('who_viewed')),
            h('div', { class: 'card' }, log.length ? h('ul', { class: 'log' }, log.slice(0, 30).map((l) => h('li', {}, h('span', {}, h('strong', {}, l.actor_name), ` ${t(`log_${l.action}`)}`), h('time', { datetime: l.at }, fmtStamp(l.at))))) : empty(t('none'))),
            h('h2', {}, t('account')),
            h('div', { class: 'card row' }, h('a', { class: 'btn', href: '/api/my/export', download: 'medassist-my-data.json' }, t('export')),
                !me.isDemo && h('button', { class: 'btn', type: 'button', onclick: () => passwordForm() }, t('change_pw'))),
        ];
    }

    async function remind() {
        try {
            for (const a of await get('/my/appointments')) {
                if (a.status === 'upcoming' && a.minutes_until > 0 && a.minutes_until <= 15 && !reminded.has(a.id)) {
                    reminded.add(a.id);
                    toast(t('reminder', { name: a.doctor_name, n: a.minutes_until }));
                }
            }
        } catch { /* try again in a minute */ }
    }
    const timer = setInterval(remind, 60000);
    remind();
    go();
    return { el, inCall: calls.active, stop() { clearInterval(timer); window.removeEventListener('hashchange', go); chat.stop(); calls.stop(); } };
}

export function passwordForm() {
    const current = h('input', { type: 'password', autocomplete: 'current-password', required: true, dir: 'ltr' });
    const next = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 10, dir: 'ltr' });
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('save'));
    const d = modal(t('change_pw'), h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); busy(save, async () => { await post('/password', { current: current.value, next: next.value }); d.close(); toast(t('saved'), 'success'); }); } },
        field(t('current_pw'), current), field(t('new_pw'), next), h('p', { class: 'fine' }, t('password_hint')), save), { closeLabel: t('close') });
}
