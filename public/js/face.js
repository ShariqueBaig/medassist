import { h } from './dom.js';
import { t } from './i18n.js';

/**
 * The assistant's face: real, unedited video. A listening clip plays all the time. Each spoken phrase gets a stretch
 * of talking footage of about the same length that starts and ends with his mouth closed, so the changes do not show.
 * His lips follow the rhythm of the voice (talking, pausing), not each single word.
 */
const FADE = 200; // ms to blend one clip into the next, with his head lined up in both
const GAP = 170; // ms of silence that counts as a pause between phrases

/** Turn mouth-shape times into phrases. Shape 0 is silence. */
export function phrasesOf(visemes, end) {
    const out = [];
    visemes.forEach(([at, shape], i) => {
        if (shape === 0) return;
        const until = visemes[i + 1] ? visemes[i + 1][0] : end;
        const last = out[out.length - 1];
        if (last && at - last[1] < GAP) last[1] = until; else out.push([at, until]);
    });
    return out;
}

const TAKE = 192; // frames in each take; the takes are joined into one file
const takeOf = (span) => Math.floor(span[0] / TAKE);

/**
 * Pick the stretch that best fits the time left. Going on from where the last one ended needs no cut at all, so that
 * is strongly preferred; otherwise his head should be in about the same place.
 */
export function chooseSpan({ spans, head, fps }, left, wait, last, used, at = null) {
    let best = null;
    let least = Infinity;
    for (const s of spans) {
        const length = ((s[1] - s[0]) / fps) * 1000;
        const rest = left - length;
        const rate = rest > 450 ? 1 : Math.min(1.25, Math.max(0.8, length / left)); // a long phrase takes several stretches
        const miss = rest > 450 ? 0.25 + 400 / length : Math.abs(length / rate - left) / (length / rate > left ? 50 : 150) + Math.abs(rate - 1) * 3; // stopping late looks worse than stopping early
        const gap = last ? s[0] - last[1] : Infinity;
        const onward = gap >= 0 && gap <= 2 + (wait / 1000) * fps;
        const from = last ? head[last[1]] : at || head[0];
        const again = last ? 0 : used.slice(0, 6).filter((u) => takeOf(u) === takeOf(s)).length * 1.5; // a new reply starts in a take not seen lately
        const cut = onward ? 0 : again + 2.5 + Math.hypot(head[s[0]][0] - from[0], head[s[0]][1] - from[1]) / (last ? 8 : 2.5) + (used.some((u) => s[0] < u[1] && u[0] < s[1]) ? 1.5 : 0);
        if (miss + cut < least) { least = miss + cut; best = { span: s, rate, length: length / rate, onward }; }
    }
    return best;
}

export function createFace() {
    const still = h('img', { src: '/media/avatar.jpg', alt: '' });
    const clip = (props) => h('video', { muted: true, playsinline: true, preload: 'auto', 'aria-hidden': 'true', ...props });
    const listening = clip({ src: '/media/listen.mp4', loop: true });
    const talking = [clip(), clip()]; // one plays while the other gets ready
    const canvas = h('canvas', { width: 640, height: 640, 'aria-hidden': 'true' });
    const el = h('div', { class: 'avatar' }, listening, ...talking, canvas, h('span', { class: 'badge' }, t('ai_face')));
    const ctx = canvas.getContext('2d');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    let data = null;
    let audio = null; // AudioContext: its clock keeps face and sound together
    let now = null; // what is being said: { phrases, clock, stop }
    let shot = null; // the talking stretch on screen or about to be
    let used = [];
    let running = false;
    let was = 0;
    let view = listening; // the clip on screen
    let before = null; // the clip it is replacing
    let mix = 1;

    // Loaded once and kept in memory, so jumping to a stretch is instant.
    const ready = Promise.all([fetch('/media/talk.json').then((r) => r.json()), fetch('/media/talk.mp4').then((r) => r.blob())]).then(([d, blob]) => {
        const url = URL.createObjectURL(blob);
        for (const v of talking) v.src = url;
        data = d;
    }).catch(() => {}); // the listening clip and the voice still work
    still.addEventListener('load', () => ctx.drawImage(still, 0, 0, 640, 640));

    /** While the listening clip is out of sight, move it to where his head is closest to the end of what he is saying. */
    function rejoin(to) {
        if (view === listening && !before) return;
        const far = (i) => Math.hypot(data.listen[i][0] - to[0], data.listen[i][1] - to[1]);
        let best = 0;
        for (let i = 1; i < 150; i++) if (far(i) < far(best) - 0.5) best = i;
        listening.currentTime = (best + 0.5) / data.fps;
    }
    /** Get the next stretch ready before it is needed. */
    function prepare(phrase, start, wait) {
        const next = chooseSpan(data, now.phrases[phrase][1] - start, wait, shot && shot.span, used, headIn(listening));
        let video = shot && shot.video;
        if (!next.onward || !video) {
            video = talking[video === talking[0] ? 1 : 0];
            video.pause();
            video.currentTime = (next.span[0] + 0.5) / data.fps;
        }
        used = [next.span, ...used].slice(0, 12);
        return { ...next, video, phrase, start, end: start + next.length, on: false };
    }
    /** Play up to a frame, then hold there. */
    function runTo(video, frame, rate) {
        if (video.currentTime * data.fps >= frame + 0.4) { if (!video.paused) video.pause(); return; }
        if (video.playbackRate !== rate) video.playbackRate = rate;
        if (video.paused) video.play().catch(() => {});
    }
    /** Decide what he does at this moment. Returns the clip to show. */
    function direct(ms) {
        if (!now || !data || calm.matches) { shot = null; return listening; }
        if (!shot) {
            const i = now.phrases.findIndex((p) => p[1] - ms > 250);
            if (i < 0 || (before && view === listening)) return listening;
            shot = prepare(i, Math.max(now.phrases[i][0], ms + FADE), 0);
        }
        if (!shot.on) {
            // Between phrases: his mouth is closed. Stay with the same take while it leads to the next stretch.
            if (shot.onward) runTo(shot.video, shot.span[0], 1);
            const set = shot.video.readyState >= 2 && !shot.video.seeking;
            // Blend over before he speaks, while the new clip waits on its first frame with his mouth closed.
            if (ms < shot.start) return set && (shot.onward || ms >= shot.start - FADE) ? shot.video : view;
            if (!set) return view;
            shot.on = true;
            shot.home = false;
        }
        if (!shot.home && mix === 1 && view !== listening && !now.phrases[shot.phrase + 1]) { shot.home = true; rejoin(data.head[shot.span[1]]); }
        if (ms < shot.end) { runTo(shot.video, shot.span[1], shot.rate); return shot.video; }
        const more = now.phrases[shot.phrase][1] - shot.end > 300; // the same phrase goes on
        const phrase = more ? shot.phrase : shot.phrase + 1;
        if (!now.phrases[phrase]) { shot.video.pause(); return ms < shot.end + 150 || listening.seeking ? shot.video : listening; }
        const start = more ? shot.end : Math.max(now.phrases[phrase][0], shot.end);
        const showing = shot.video;
        shot = prepare(phrase, start, start - shot.end);
        return showing;
    }
    const headIn = (v) => {
        const list = v === listening ? data.listen : data.head;
        return list[Math.min(list.length - 1, Math.max(0, Math.floor(v.currentTime * data.fps)))];
    };
    function draw(stamp) {
        if (!el.isConnected) { running = false; [listening, ...talking].forEach((v) => v.pause()); return; }
        const dt = Math.min(60, stamp - (was || stamp));
        was = stamp;
        const want = direct(now ? now.clock() : 0);
        if (want !== view) { before = view; view = want; mix = 0; }
        mix = Math.min(1, mix + dt / FADE);
        if (mix === 1 && before) { if (before !== listening && before !== shot?.video) before.pause(); before = null; }
        if (calm.matches) {
            if (still.complete && still.naturalWidth) ctx.drawImage(still, 0, 0, 640, 640);
        } else if (view.readyState < 2) {
            // Not ready for a moment: the last picture stays on the canvas.
        } else if (before && data) {
            // Both pictures are moved so that his head is in one place, sliding from the old spot to the new one.
            const a = headIn(before);
            const b = headIn(view);
            const m = mix * mix * (3 - 2 * mix);
            const x = a[0] + (b[0] - a[0]) * m;
            const y = a[1] + (b[1] - a[1]) * m;
            ctx.drawImage(view, 0, 0, 640, 640); // fills the thin edge left by the move
            ctx.drawImage(before, x - a[0], y - a[1], 640, 640);
            ctx.globalAlpha = m;
            ctx.drawImage(view, x - b[0], y - b[1], 640, 640);
            ctx.globalAlpha = 1;
        } else ctx.drawImage(view, 0, 0, 640, 640);
        requestAnimationFrame(draw);
    }

    function hush() {
        shot = null;
        if (!now) return;
        const { stop } = now;
        now = null;
        stop();
    }
    const finish = (mine) => { if (now === mine) { now = null; shot = null; } };
    return {
        el, hush,
        start() {
            if (!calm.matches) listening.play().catch(() => {});
            if (!running) { running = true; was = 0; requestAnimationFrame(draw); }
        },
        /** Browsers only allow sound after a tap or key press, so this is called from one. */
        unlock() {
            audio ||= new (window.AudioContext || window.webkitAudioContext)();
            if (audio.state === 'suspended') audio.resume().catch(() => {});
        },
        /** Azure voice, with exact times. */
        async play({ audio: base64, visemes }, current) {
            const buffer = await audio.decodeAudioData(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer);
            await Promise.race([ready, new Promise((r) => { setTimeout(r, 6000); })]); // never a voice from a closed mouth, but do not wait forever
            if (!current()) return;
            hush();
            const source = audio.createBufferSource();
            source.buffer = buffer;
            source.connect(audio.destination);
            const begin = audio.currentTime + 0.35; // time to line up the first stretch
            const lag = audio.outputLatency || 0;
            source.start(begin);
            const mine = { phrases: phrasesOf(visemes, buffer.duration * 1000), clock: () => (audio.currentTime - begin - lag) * 1000, stop: () => source.stop() };
            now = mine;
            source.onended = () => finish(mine);
        },
        /** The browser's own voice gives no times, so he talks until it stops. */
        fallback(text, lang) {
            const speech = window.speechSynthesis;
            if (!speech) return;
            hush();
            const u = new SpeechSynthesisUtterance(text);
            u.lang = lang;
            const match = speech.getVoices().find((v) => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)));
            if (!match && lang.startsWith('ur')) return; // an English voice reading Urdu is only noise
            if (match) u.voice = match;
            let begin = Infinity;
            const mine = { phrases: [[0, 600000]], clock: () => performance.now() - begin, stop: () => speech.cancel() };
            u.onstart = () => { begin = performance.now(); now = mine; };
            u.onend = u.onerror = () => finish(mine);
            now = { ...mine, phrases: [] };
            speech.speak(u);
        },
    };
}
