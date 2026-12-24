import { get, post, whenSignedOut } from './api.js';
import { h, toast } from './dom.js';
import { applyLang, toggleLang, t } from './i18n.js';
import { loginPage } from './login.js';
import { patientApp } from './patient.js';
import { doctorApp } from './doctor.js';

// Version 2 kept the user, role and Gemini key in the browser. Remove them.
['medassist_user', 'medassist_role', 'medassist_gemini_api_key'].forEach((k) => localStorage.removeItem(k));

const root = document.getElementById('app');
let current = null;

async function boot() {
    if (current && current.stop) current.stop();
    current = null;
    applyLang();
    document.querySelectorAll('dialog').forEach((d) => d.close());
    const config = await get('/config');
    let me = null;
    try { me = await get('/me'); } catch (err) { if (err.status !== 401) throw err; }
    document.title = t('app');
    if (!me) { root.replaceChildren(loginPage({ config, onDone: start, langButton })); return; }
    const make = me.role === 'doctor' ? doctorApp : patientApp;
    current = make({ me, config, header });
    root.replaceChildren(current.el);
}
const start = () => boot().catch((err) => {
    root.replaceChildren(h('div', { class: 'card narrow' }, h('p', {}, err.message), h('button', { class: 'btn primary', onclick: start }, '↻')));
});

function langButton() {
    return h('button', { class: 'btn quiet', type: 'button', onclick: () => {
        if (current && current.inCall && current.inCall()) return;
        toggleLang();
        start();
    } }, t('other_lang'));
}
function header(me) {
    return h('header', { class: 'top' },
        h('div', { class: 'brand' }, h('img', { src: '/media/icon-192.png', alt: '', width: 32, height: 32 }), h('strong', {}, t('app'))),
        h('span', { class: 'who' }, me.name),
        langButton(),
        h('button', { class: 'btn quiet', type: 'button', onclick: async () => {
            try { await post('/logout'); } catch (err) { toast(err.message, 'error'); return; }
            location.hash = '';
            start();
        } }, t('sign_out')));
}
let leaving = false;
whenSignedOut(() => { if (!leaving) { leaving = true; start().finally(() => { leaving = false; }); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
start();
