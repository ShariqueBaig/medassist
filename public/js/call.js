import { h, icon, toast } from './dom.js';
import { t, speechLang } from './i18n.js';

/** One live connection per page. Handles calls for both roles; the server decides who may join which call. */
export function createCalls({ me, onTranscript = () => {}, onChange = () => {} }) {
    const socket = window.io({ transports: ['websocket', 'polling'], tryAllTransports: true });
    let call = null; // { id, video, pc, stream, waitingIce, recognition }
    let ringing = null;

    const remote = h('video', { class: 'remote', autoplay: true, playsinline: true });
    const local = h('video', { class: 'local', autoplay: true, playsinline: true, muted: true });
    const status = h('strong', { role: 'status' });
    const muteBtn = h('button', { class: 'btn', type: 'button', onclick: () => {
        const track = call?.stream?.getAudioTracks()[0];
        if (!track) return;
        track.enabled = !track.enabled;
        muteBtn.replaceChildren(t(track.enabled ? 'mute' : 'unmute'));
        if (!track.enabled) stopTranscript();
    } }, t('mute'));
    const transcriptBtn = h('button', { class: 'btn', type: 'button', onclick: () => (call?.recognition ? stopTranscript() : startTranscript()) }, t('transcript_on'));
    const lines = h('div', { class: 'lines', 'aria-live': 'polite' });
    const panel = h('section', { class: 'call-panel', hidden: true, 'aria-label': t('video_call') },
        h('div', { class: 'stage' }, remote, local),
        h('div', { class: 'row between' }, status, h('div', { class: 'row' }, muteBtn, transcriptBtn,
            h('button', { class: 'btn danger', type: 'button', onclick: () => end() }, icon('phone'), t('end_call')))),
        h('p', { class: 'fine' }, t('transcript_note'), ' ', t('speech_note')), lines);
    const ring = h('div', { class: 'ring', role: 'alertdialog', hidden: true });
    document.body.append(ring);

    const ask = (event, data) => new Promise((resolve) => {
        socket.timeout(8000).emit(event, data, (err, res) => resolve(err ? { error: t('lost') } : res));
    });
    const media = (video) => (navigator.mediaDevices?.getUserMedia
        ? navigator.mediaDevices.getUserMedia({ audio: true, video }) : Promise.reject(new Error('unsupported')));

    function open(id, video, stream) {
        const pc = new RTCPeerConnection({ iceServers: me.iceServers });
        call = { id, video, pc, stream, waitingIce: [], recognition: null };
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        pc.ontrack = (e) => { remote.srcObject = e.streams[0]; };
        pc.onicecandidate = (e) => { if (e.candidate) socket.emit('signal', { ice: e.candidate }); };
        pc.onconnectionstatechange = () => {
            if (!call || call.pc !== pc) return;
            if (pc.connectionState === 'connected') status.textContent = t('connected');
            if (pc.connectionState === 'failed') { toast(t('lost'), 'error'); end(); }
        };
        local.srcObject = stream;
        panel.classList.toggle('audio-only', !video);
        lines.replaceChildren();
        muteBtn.replaceChildren(t('mute'));
        panel.hidden = false;
        panel.scrollIntoView({ block: 'start' });
        onChange(true);
    }
    function close(message) {
        if (!call) return;
        stopTranscript();
        call.pc.close();
        call.stream.getTracks().forEach((x) => x.stop());
        remote.srcObject = local.srcObject = null;
        call = null;
        panel.hidden = true;
        if (message) toast(message);
        onChange(false);
    }
    function end() { socket.emit('call:end'); close(t('call_ended')); }
    function stopRinging() { ringing = null; ring.hidden = true; ring.replaceChildren(); }

    async function start(id, video) {
        if (call) return;
        let stream;
        try { stream = await media(video); } catch { toast(t('mic_needed'), 'error'); return; }
        open(id, video, stream);
        status.textContent = t('calling');
        const res = await ask('call:start', { id, video });
        if (res.error) { close(); toast(res.error, 'error'); }
    }
    async function accept() {
        const r = ringing;
        stopRinging();
        if (!r || call) return;
        let stream;
        try { stream = await media(r.video); } catch {
            toast(t('mic_needed'), 'error');
            socket.emit('call:decline', { id: r.id });
            return;
        }
        open(r.id, r.video, stream);
        status.textContent = t('connecting');
        const res = await ask('call:accept', { id: r.id });
        if (res.error) { close(); toast(res.error, 'error'); }
    }

    socket.on('call:incoming', (r) => {
        if (call) return;
        ringing = r;
        ring.replaceChildren(h('strong', {}, t('incoming', { name: r.doctor })), h('span', {}, t(r.video ? 'video_call' : 'audio_call')),
            h('div', { class: 'row' },
                h('button', { class: 'btn success', type: 'button', onclick: accept }, icon(r.video ? 'video' : 'phone'), t('accept')),
                h('button', { class: 'btn danger', type: 'button', onclick: () => { socket.emit('call:decline', { id: r.id }); stopRinging(); } }, t('decline'))));
        ring.hidden = false;
        ring.querySelector('button').focus();
    });
    socket.on('call:answered', stopRinging); // answered in another tab
    socket.on('call:declined', () => close(t('declined')));
    socket.on('call:ended', ({ id }) => { if (ringing?.id === id) stopRinging(); if (call?.id === id) close(t('call_ended')); });
    socket.on('call:ready', async ({ id }) => {
        if (call?.id !== id) return;
        status.textContent = t('connecting');
        const { pc } = call;
        await pc.setLocalDescription(await pc.createOffer());
        socket.emit('signal', { sdp: pc.localDescription });
    });
    socket.on('signal', async (m) => {
        if (!call) return;
        const { pc, waitingIce } = call;
        try {
            if (m.sdp) {
                await pc.setRemoteDescription(m.sdp);
                for (const c of waitingIce.splice(0)) await pc.addIceCandidate(c);
                if (m.sdp.type === 'offer') {
                    await pc.setLocalDescription(await pc.createAnswer());
                    socket.emit('signal', { sdp: pc.localDescription });
                }
            } else if (m.ice) {
                // Network details can arrive before the description they belong to.
                if (pc.remoteDescription) await pc.addIceCandidate(m.ice); else waitingIce.push(m.ice);
            }
        } catch (err) { console.warn('signal ignored', err.message); }
    });
    socket.on('transcript', (line) => {
        lines.append(h('p', { dir: 'auto' }, h('strong', {}, `${t(line.role)}: `), line.text));
        lines.scrollTop = lines.scrollHeight;
        onTranscript(line);
    });
    socket.on('disconnect', () => { stopRinging(); close(t('lost')); });

    function startTranscript() {
        const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Rec || !call) return toast(t('no_speech'), 'error');
        const rec = new Rec();
        rec.lang = speechLang();
        rec.continuous = true;
        rec.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) socket.emit('transcript', { text: e.results[i][0].transcript }); };
        rec.onerror = (e) => { if (['not-allowed', 'service-not-allowed', 'network', 'language-not-supported'].includes(e.error)) { stopTranscript(); toast(t('no_speech'), 'error'); } };
        rec.onend = () => { if (call?.recognition === rec) setTimeout(() => { if (call?.recognition === rec) try { rec.start(); } catch { /* already running */ } }, 300); };
        call.recognition = rec;
        rec.start();
        transcriptBtn.replaceChildren(t('transcript_off'));
    }
    function stopTranscript() {
        const rec = call?.recognition;
        if (rec) { call.recognition = null; rec.stop(); }
        transcriptBtn.replaceChildren(t('transcript_on'));
    }
    return { panel, start, active: () => !!call, stop() { if (call) end(); socket.disconnect(); ring.remove(); } };
}
