import { h } from './dom.js';
import { t } from './i18n.js';

/**
 * The assistant's face. A listening clip (breathing, blinking) plays all the time. While it speaks, real mouth
 * frames are drawn over the clip, chosen from the mouth-shape times that arrive with the sound.
 */
const LEAD = 45; // lips move slightly before the sound they make
const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

export function createFace() {
    const still = h('img', { src: '/media/avatar.jpg', alt: '' });
    const video = h('video', { src: '/media/doctor.mp4', loop: true, muted: true, playsinline: true, preload: 'auto', 'aria-hidden': 'true' });
    const canvas = h('canvas', { width: 640, height: 640, 'aria-hidden': 'true' });
    const el = h('div', { class: 'avatar' }, video, canvas, h('span', { class: 'badge' }, t('ai_face')));
    const ctx = canvas.getContext('2d');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const mouths = new Image();
    let data = null;
    let audio = null; // AudioContext: its clock keeps lips and sound together
    let now = null; // what is being said: { keys, clock, end, source }
    let running = false;
    let videoTime = 0;
    let shown = 0; // how visible the speaking mouth is, 0 to 1
    let was = 0;
    const pick = { now: -1, before: -1, at: 0 };
    let aim = null;

    fetch('/media/mouths.json').then((r) => r.json()).then((d) => { data = d; mouths.src = '/media/mouths.webp'; }).catch(() => {});
    still.addEventListener('load', () => ctx.drawImage(still, 0, 0, 640, 640));
    const onFrame = (_, m) => { videoTime = m.mediaTime; video.requestVideoFrameCallback(onFrame); };
    video.requestVideoFrameCallback?.(onFrame);

    /** Where the mouth should be at this moment, as a point between two mouth shapes. */
    function target(ms) {
        const { keys } = now;
        let i = keys.length - 1;
        while (i > 0 && keys[i][0] > ms) i--;
        const a = data.feat[data.visemes[keys[i][1]]];
        const next = keys[i + 1];
        if (!next) return a;
        const b = data.feat[data.visemes[next[1]]];
        const u = smooth(((ms - keys[i][0]) / Math.max(1, next[0] - keys[i][0]) - 0.3) / 0.7);
        return a.map((v, k) => v + (b[k] - v) * u);
    }
    function nearest(point) {
        let best = 0;
        let least = Infinity;
        data.feat.forEach((f, n) => {
            let d = n === pick.now ? -0.02 : 0; // stay unless another frame is clearly closer
            for (let k = 0; k < f.length; k++) d += (f[k] - point[k]) ** 2;
            if (d < least) { least = d; best = n; }
        });
        return best;
    }
    function drawMouth(n, alpha) {
        const [w, hgt] = data.cell;
        const time = video.requestVideoFrameCallback ? videoTime : video.currentTime;
        const [x, y, a, b] = data.head[calm.matches ? 0 : Math.min(data.head.length - 1, Math.max(0, Math.round(time * data.fps)))];
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.setTransform(a, b, -b, a, x, y);
        ctx.drawImage(mouths, (n % data.cols) * w, Math.floor(n / data.cols) * hgt, w, hgt, -w / 2, -hgt / 2, w, hgt);
        ctx.restore();
    }
    function draw(stamp) {
        if (!el.isConnected) { running = false; video.pause(); return; }
        const dt = Math.min(60, stamp - (was || stamp));
        was = stamp;
        if (!calm.matches && video.readyState >= 2) ctx.drawImage(video, 0, 0, 640, 640);
        else if (still.complete && still.naturalWidth) ctx.drawImage(still, 0, 0, 640, 640);
        const ms = now ? now.clock() + LEAD : 0;
        const speaking = now && ms >= 0 && ms < now.end;
        shown = Math.min(1, Math.max(0, shown + (speaking ? dt / 110 : -dt / 220)));
        if (data && mouths.complete && mouths.naturalWidth && shown > 0) {
            const point = speaking ? target(ms) : data.feat[data.visemes[0]];
            const k = 1 - Math.exp(-dt / 22);
            aim = aim ? aim.map((v, i) => v + (point[i] - v) * k) : point;
            const n = nearest(aim);
            if (n !== pick.now) { pick.before = pick.now; pick.now = n; pick.at = stamp; }
            const mix = Math.min(1, (stamp - pick.at) / 45);
            if (pick.before >= 0 && mix < 1) drawMouth(pick.before, shown);
            drawMouth(pick.now, shown * (pick.before < 0 ? 1 : mix));
        } else { aim = null; pick.now = pick.before = -1; }
        requestAnimationFrame(draw);
    }

    function hush() {
        if (!now) return;
        const { stop } = now;
        now = null;
        stop();
    }
    return {
        el, hush,
        start() {
            if (!calm.matches) video.play().catch(() => {});
            if (!running) { running = true; was = 0; requestAnimationFrame(draw); }
        },
        /** Browsers only allow sound after a tap or key press, so this is called from one. */
        unlock() {
            audio ||= new (window.AudioContext || window.webkitAudioContext)();
            if (audio.state === 'suspended') audio.resume().catch(() => {});
        },
        /** Azure voice: exact mouth times. */
        async play({ audio: base64, visemes }, current) {
            const buffer = await audio.decodeAudioData(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer);
            if (!current()) return;
            hush();
            const source = audio.createBufferSource();
            source.buffer = buffer;
            source.connect(audio.destination);
            const begin = audio.currentTime + 0.05;
            const lag = audio.outputLatency || 0;
            source.start(begin);
            const mine = { keys: visemes.length ? visemes : [[0, 0]], end: buffer.duration * 1000, clock: () => (audio.currentTime - begin - lag) * 1000, stop: () => source.stop() };
            now = mine;
            source.onended = () => { if (now === mine) now = null; };
        },
        /** The browser's own voice: mouth times are estimated from the letters and corrected at each word. */
        fallback(text, lang) {
            const speech = window.speechSynthesis;
            if (!speech) return;
            hush();
            const u = new SpeechSynthesisUtterance(text);
            u.lang = lang;
            const match = speech.getVoices().find((v) => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)));
            if (!match && lang.startsWith('ur')) return; // an English voice reading Urdu is only noise
            if (match) u.voice = match;
            const shape = (c) => (/[aáاآ]/i.test(c) ? 2 : /[eiyیے]/i.test(c) ? 6 : /[ouوw]/i.test(c) ? 8 : /[mbpمبپ]/i.test(c) ? 21 : /[fvف]/i.test(c) ? 18 : /[szxسزص]/i.test(c) ? 15 : /[\s.,!?۔،؟]/.test(c) ? 0 : 19);
            const STEP = 68;
            let base = Infinity;
            const mine = { keys: [...text].map((c, i) => [i * STEP, shape(c)]), end: Infinity, clock: () => performance.now() - base, stop: () => speech.cancel() };
            u.onstart = () => { base = performance.now(); };
            u.onboundary = (e) => { base = performance.now() - e.charIndex * STEP; };
            u.onend = u.onerror = () => { if (now === mine) now = null; };
            now = mine;
            speech.speak(u);
        },
    };
}
