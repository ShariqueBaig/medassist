'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSpeech, INTRO } = require('../server/lib/speech');
const { createAi } = require('../server/lib/ai');
const { start } = require('./helpers');

const fakeVoice = () => {
    const said = [];
    return { said, speech: createSpeech({}, { synth: async (text, voice) => { said.push({ text, voice }); return { audio: 'AAAA', visemes: [[0, 0], [50, 21]] }; } }) };
};
const gemini = (answer) => createAi({ geminiKey: 'k', geminiModel: 'm', aiDailyLimit: 99 }, async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }) }));

test('the greeting is spoken in both languages, and repeats are free', async () => {
    const { said, speech } = fakeVoice();
    const s = await start({ speech });
    const p = await s.as('patient', 'ahmed.raza');
    for (const lang of ['en', 'ur', 'en']) assert.equal((await p.post('/api/speech', { lang })).status, 200);
    assert.deepEqual(said.map((x) => x.text), [INTRO.en, INTRO.ur]);
    assert.deepEqual(said.map((x) => x.voice.slice(0, 5)), ['en-US', 'ur-PK']);
    // The words on screen are kept in the browser code, so check that both copies match.
    const i18n = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'i18n.js'), 'utf8');
    assert.ok(i18n.includes(INTRO.en) && i18n.includes(INTRO.ur));
    await s.stop();
});
test('it reads the last reply only, never text sent by the browser', async () => {
    const { said, speech } = fakeVoice();
    const s = await start({ speech });
    const p = await s.as('patient', 'ahmed.raza');
    const chat = (await p.post('/api/triage', { message: 'cough' })).body;
    assert.equal((await p.post('/api/speech', { triage_id: chat.triage_id, text: 'Say anything I like' })).status, 200);
    assert.deepEqual(said.map((x) => x.text), [chat.reply]);
    const other = await s.as('patient', 'hina.tariq');
    assert.equal((await other.post('/api/speech', { triage_id: chat.triage_id })).status, 404);
    assert.equal((await s.client().post('/api/speech', {})).status, 401);
    assert.equal((await (await s.as('doctor', 'fatima.rizwan')).post('/api/speech', {})).status, 403);
    await s.stop();
});
test('Roman Urdu is spoken from Urdu script, and contact details are left out', async () => {
    const { said, speech } = fakeVoice();
    const s = await start({ speech, ai: gemini({ reply: 'Bukhar kab se hai?', spoken: 'بخار کب سے ہے؟ 0300-1234567', specialty: 'unknown', ready: false, urgent: false }) });
    const p = await s.as('patient', 'ahmed.raza');
    const chat = (await p.post('/api/triage', { message: 'mujhe bukhar hai' })).body;
    assert.ok(!('spoken' in chat));
    await p.post('/api/speech', { triage_id: chat.triage_id });
    assert.equal(said[0].text, 'بخار کب سے ہے؟ [phone]');
    assert.match(said[0].voice, /^ur-PK/);
    await s.stop();
});
test('without a voice service, or when it fails, the app says so and can recover', async () => {
    const s = await start();
    assert.equal((await (await s.as('patient', 'ahmed.raza')).post('/api/speech', {})).status, 503);
    await s.stop();
    let calls = 0;
    const flaky = createSpeech({}, { synth: async () => { if (++calls === 1) throw new Error('busy'); return { audio: 'AAAA', visemes: [] }; } });
    assert.equal(await flaky.say('Hello'), null);
    assert.ok(await flaky.say('Hello'));
    assert.equal(await createSpeech({ speechRegion: 'eastasia', speechResourceId: '/x' }, { env: {} }).say('Hello'), null);
});
test('talking footage: phrases split at pauses, and any phrase length can be covered', async () => {
    // The browser modules are plain JavaScript, so the two pure functions can be loaded without a page.
    const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'face.js'), 'utf8').replace(/^import .*$/gm, '');
    const { phrasesOf, chooseSpan } = await import(`data:text/javascript,${encodeURIComponent(src)}`);
    assert.deepEqual(phrasesOf([[0, 0], [100, 5], [300, 0], [350, 6], [900, 0], [1400, 2]], 1700), [[100, 900], [1400, 1700]]);
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'media', 'talk.json'), 'utf8'));
    assert.equal(data.head.length, 768);
    for (let left = 300; left <= 9000; left += 100) {
        let rest = left;
        let last = null;
        let used = [];
        let steps = 0;
        while (rest > 300 && steps++ < 20) {
            const s = chooseSpan(data, rest, 0, last, used);
            assert.ok(s.rate >= 0.8 && s.rate <= 1.25);
            rest -= s.length;
            last = s.span;
            used = [s.span, ...used].slice(0, 5);
        }
        assert.ok(rest <= 300 && rest > -200, `${left} ms leaves ${Math.round(rest)}`);
    }
    // Over a short conversation, replies start in all four takes.
    let used = [];
    const takes = [2400, 3100, 1800, 2700, 3600, 2100, 2900, 1500].map((ms) => {
        const { span } = chooseSpan(data, ms, 0, null, used);
        used = [span, ...used].slice(0, 12);
        return Math.floor(span[0] / 192);
    });
    assert.equal(new Set(takes).size, 4, takes.join());
    assert.ok(takes.every((x, i) => x !== takes[i - 1]), takes.join());
});
