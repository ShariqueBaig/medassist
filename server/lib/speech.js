'use strict';
/**
 * Turns the assistant's reply into speech with Azure AI Speech, plus the time of each mouth shape (viseme).
 * The app signs in with its own Azure identity, so there is no key to store or leak.
 * Anything that goes wrong returns null, and the browser's own voice takes over.
 */
const VOICES = { en: 'en-US-AndrewMultilingualNeural', ur: 'ur-PK-AsadNeural' };
const isUrdu = (text) => /[\u0600-\u06FF]/.test(text);

/** What the assistant says when a chat opens. The same words are shown on screen (public/js/i18n.js). */
const INTRO = {
    en: 'Hello. I am an automated assistant, not a doctor. I will ask a few questions so the right doctor can help you. What is troubling you today?',
    ur: 'السلام علیکم۔ میں ایک خودکار معاون ہوں، ڈاکٹر نہیں۔ میں چند سوال پوچھوں گا تاکہ مناسب ڈاکٹر آپ کی مدد کر سکے۔ آج آپ کو کیا تکلیف ہے؟',
};

/** A short-lived token from App Service's identity endpoint, reused until five minutes before it ends. */
function createToken(env, fetchImpl) {
    let token = null;
    return async () => {
        if (token && token.until - 300 > Date.now() / 1000) return token.value;
        const url = `${env.IDENTITY_ENDPOINT}?resource=https://cognitiveservices.azure.com/&api-version=2019-08-01`;
        const res = await fetchImpl(url, { headers: { 'X-IDENTITY-HEADER': env.IDENTITY_HEADER }, signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`identity ${res.status}`);
        const body = await res.json();
        token = { value: body.access_token, until: Number(body.expires_on) };
        return token.value;
    };
}

function azureSynth(config, env, fetchImpl) {
    const getToken = createToken(env, fetchImpl);
    return async (text, voice) => {
        const sdk = require('microsoft-cognitiveservices-speech-sdk'); // loaded on first use: most requests never need it
        const speech = sdk.SpeechConfig.fromAuthorizationToken(`aad#${config.speechResourceId}#${await getToken()}`, config.speechRegion);
        speech.speechSynthesisVoiceName = voice;
        speech.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
        const synth = new sdk.SpeechSynthesizer(speech, null);
        const visemes = [];
        synth.visemeReceived = (_, e) => visemes.push([Math.round(e.audioOffset / 10000), e.visemeId]);
        let timer;
        try {
            return await new Promise((resolve, reject) => {
                timer = setTimeout(() => reject(new Error('timed out')), 12000);
                synth.speakTextAsync(text, (r) => (r.audioData && r.audioData.byteLength
                    ? resolve({ audio: Buffer.from(r.audioData).toString('base64'), visemes })
                    : reject(new Error(r.errorDetails || 'no audio'))), (e) => reject(new Error(String(e))));
            });
        } finally { clearTimeout(timer); synth.close(); }
    };
}

function createSpeech(config, { env = process.env, fetchImpl = fetch, synth } = {}) {
    const enabled = !!synth || !!(config.speechRegion && config.speechResourceId && env.IDENTITY_ENDPOINT);
    const run = synth || (enabled && azureSynth(config, env, fetchImpl));
    const cache = new Map(); // the greeting and repeated questions cost nothing the second time
    return {
        enabled: () => enabled,
        async say(text) {
            if (!enabled || !text) return null;
            const voice = VOICES[isUrdu(text) ? 'ur' : 'en'];
            const key = `${voice}|${text}`;
            if (!cache.has(key)) {
                if (cache.size >= 60) cache.delete(cache.keys().next().value);
                cache.set(key, run(text, voice));
            }
            try { return await cache.get(key); } catch (err) {
                cache.delete(key);
                console.error('Speech failed:', err.message);
                return null;
            }
        },
    };
}

module.exports = { createSpeech, INTRO };
