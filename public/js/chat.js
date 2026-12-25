import { post } from './api.js';
import { h, icon, toast } from './dom.js';
import { t, speechLang } from './i18n.js';
import { createFace } from './face.js';

/** Intake chat. State lives outside the page view, so moving between tabs keeps the conversation. */
export function createChat({ aiEnabled, onBook }) {
    let triageId = null;
    let waiting = false;
    let voice = localStorage.getItem('medassist_voice') !== 'off';
    let turn = 0; // goes up whenever speech should stop, so a late reply stays silent
    let recognition = null;

    const log = h('div', { class: 'messages', 'aria-live': 'polite' });
    const input = h('input', { type: 'text', maxlength: 1000, 'aria-label': t('chat_place'), placeholder: t('chat_place'), autocomplete: 'off', dir: 'auto' });
    const send = h('button', { class: 'btn primary', type: 'submit' }, t('send'));
    const mic = h('button', { class: 'btn icon-btn', type: 'button', 'aria-label': t('speak'), title: t('speech_note'), onclick: listen }, icon('mic'));
    const face = createFace();
    const voiceBtn = h('button', { class: 'btn quiet', type: 'button', onclick: () => {
        voice = !voice;
        localStorage.setItem('medassist_voice', voice ? 'on' : 'off');
        showVoice();
        if (voice) { face.unlock(); say(lastSaid, triageId); } else hush();
    } });
    let lastSaid = '';
    let greeted = false;
    function showVoice() {
        voiceBtn.setAttribute('aria-pressed', String(voice));
        voiceBtn.replaceChildren(icon('sound'), t(voice ? 'voice_on' : 'voice_off'));
    }
    showVoice();

    function hush() { turn++; face.hush(); }
    async function say(text, id) {
        lastSaid = text;
        if (!voice || !text) return;
        hush();
        const mine = turn;
        const current = () => mine === turn && voice;
        face.unlock();
        try {
            await face.play(await post('/speech', id ? { triage_id: id } : { lang: speechLang().slice(0, 2) }), current);
        } catch {
            if (current()) face.fallback(text, /[\u0600-\u06FF]/.test(text) ? 'ur-PK' : 'en-US');
        }
    }
    function add(role, text, extra) {
        const el = h('div', { class: `msg ${role}`, dir: 'auto' }, text, extra);
        log.append(el);
        log.scrollTop = log.scrollHeight;
        return el;
    }
    async function submit(e) {
        e?.preventDefault();
        const message = input.value.trim();
        if (!message || waiting) return;
        waiting = send.disabled = true;
        hush();
        if (voice) face.unlock();
        input.value = '';
        add('user', message);
        const dots = add('assistant pending', t('thinking'));
        try {
            const out = await post('/triage', { message, triage_id: triageId });
            triageId = out.triage_id;
            add(out.urgent ? 'assistant alert' : 'assistant', out.reply, out.urgent
                ? h('a', { class: 'btn danger', href: 'tel:1122' }, icon('phone'), t('call_1122'))
                : out.ready && h('button', { class: 'btn primary', type: 'button', onclick: () => onBook({ specialty: out.specialty, triageId }) }, t('book_with', { s: t(out.specialty) })));
            say(out.reply, triageId);
        } catch (err) {
            input.value = message;
            if (err.body?.ai_unavailable) unavailable(); else toast(err.message, 'error');
        } finally {
            dots.remove();
            waiting = send.disabled = false;
            input.focus();
        }
    }
    function listen() {
        const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Rec) return toast(t('no_speech'), 'error');
        if (recognition) return recognition.stop();
        hush();
        recognition = new Rec();
        recognition.lang = speechLang();
        recognition.onstart = () => { mic.classList.add('on'); input.placeholder = t('listening'); };
        recognition.onresult = (e) => { input.value = e.results[0][0].transcript; submit(); };
        recognition.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') toast(t('no_speech'), 'error'); };
        recognition.onend = () => { recognition = null; mic.classList.remove('on'); input.placeholder = t('chat_place'); };
        recognition.start();
    }
    function unavailable() {
        add('assistant', t('chat_off'), h('button', { class: 'btn primary', type: 'button', onclick: () => onBook({ triageId }) }, t('book')));
    }
    function reset() {
        triageId = null;
        hush();
        log.replaceChildren();
        if (aiEnabled) { add('assistant', t('chat_intro')); lastSaid = t('chat_intro'); } else unavailable();
    }

    /** Say the greeting, but only if the visitor has already tapped something: browsers block sound before that. */
    const greet = () => { if (aiEnabled && !greeted && navigator.userActivation?.hasBeenActive !== false) { greeted = true; say(t('chat_intro')); } };

    const el = h('section', { class: 'chat' },
        h('div', { class: 'chat-side' }, face.el, h('div', { class: 'row' }, voiceBtn, h('button', { class: 'btn quiet', type: 'button', onclick: () => { if (!waiting) { reset(); greeted = false; greet(); } } }, t('new_chat'))),
            aiEnabled && h('p', { class: 'fine' }, t('chat_ai'))),
        h('div', { class: 'card chat-main' }, log, h('form', { class: 'chat-form', onsubmit: submit }, mic, input, send)));
    reset();
    return { el, stop() { hush(); recognition?.abort(); }, focus: () => { input.focus(); face.start(); if (log.children.length === 1) greet(); log.scrollTop = log.scrollHeight; } };
}
