import { post } from './api.js';
import { h, busy, field } from './dom.js';
import { t } from './i18n.js';

export function loginPage({ config, onDone, langButton }) {
    // Fetch the assistant's talking footage while the visitor is still choosing, so his face is ready for the first words.
    fetch('/media/talk.mp4').then((r) => r.blob()).catch(() => {});
    let role = 'patient';
    let creating = false;
    const box = h('div', { class: 'login' });

    async function signIn(email, password) { await post('/login', { role, email, password }); onDone(); }

    function draw() {
        const email = h('input', { type: 'email', name: 'email', autocomplete: 'username', required: true, maxlength: 120, dir: 'ltr' });
        const password = h('input', { type: 'password', name: 'password', autocomplete: creating ? 'new-password' : 'current-password', required: true, dir: 'ltr', minlength: creating ? 10 : null });
        const name = h('input', { type: 'text', name: 'name', autocomplete: 'name', required: true, maxlength: 80 });
        const submit = h('button', { class: 'btn primary wide', type: 'submit' }, t(creating ? 'create' : 'sign_in'));
        const tab = (r) => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(role === r), onclick: () => { role = r; creating = false; draw(); } }, t(r));
        box.replaceChildren(
            h('section', { class: 'login-intro' },
                h('img', { class: 'login-photo', src: '/media/photo.jpg', alt: '' }),
                h('h1', {}, t('app')), h('p', {}, t('tagline')), h('p', { class: 'fine' }, t('not_service'))),
            h('section', { class: 'card login-card' },
                h('div', { class: 'row between' }, h('div', { class: 'tabs' }, tab('patient'), tab('doctor')), langButton()),
                h('form', { onsubmit: (e) => {
                    e.preventDefault();
                    busy(submit, async () => {
                        if (!creating) return signIn(email.value, password.value);
                        await post('/register', { full_name: name.value, email: email.value, password: password.value });
                        onDone();
                    });
                } }, creating && field(t('full_name'), name), field(t('email'), email), field(t('password'), password),
                creating && h('p', { class: 'fine' }, t('password_hint')), submit),
                role === 'patient' && h('button', { class: 'btn quiet wide', type: 'button', onclick: () => { creating = !creating; draw(); } }, t(creating ? 'have_account' : 'create')),
                config.demo && !creating && h('div', { class: 'demo' }, h('h2', {}, t('demo_title')), h('p', { class: 'fine' }, t('demo_note')),
                    config.demo[role].map((a) => h('button', { class: 'demo-user', type: 'button', onclick: (e) => busy(e.currentTarget, () => signIn(a.email, config.demo.passwords[role])) },
                        h('span', {}, a.name), a.specialty && h('small', {}, t(a.specialty)))))));
    }
    draw();
    return box;
}
