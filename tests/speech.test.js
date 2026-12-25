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
test('the spoken greeting matches the one on screen, and the mouth set covers every shape', () => {
    const file = (...p) => fs.readFileSync(path.join(__dirname, '..', 'public', ...p), 'utf8');
    const i18n = file('js', 'i18n.js');
    assert.ok(i18n.includes(INTRO.en) && i18n.includes(INTRO.ur));
    const m = JSON.parse(file('media', 'mouths.json'));
    assert.equal(m.visemes.length, 22);
    assert.ok(m.visemes.every((n) => m.feat[n]));
    assert.ok(m.head.length === 192 && m.head.every((t) => t.length === 4));
});
