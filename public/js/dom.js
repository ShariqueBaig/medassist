/** Build elements. Text is always set as text, so nothing a user or the AI writes can become HTML. */
export function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
        if (v === undefined || v === null || v === false) continue;
        if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (['value', 'checked', 'disabled', 'muted', 'srcObject'].includes(k)) el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
    return el;
}

const PATHS = {
    home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z',
    chat: 'M4 4h16v12H9l-5 4z',
    calendar: 'M5 5h14v16H5zM5 10h14M9 3v4M15 3v4',
    record: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7',
    pill: 'M8.5 20.5a5 5 0 0 1-7-7l0 0 6-6 7 7zM10 5l3-3a5 5 0 0 1 7 7l-3 3',
    mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
    sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6',
    phone: 'M6 3h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a3 3 0 0 1-3 3A16 16 0 0 1 3 6a3 3 0 0 1 3-3z',
    video: 'M3 6h12v12H3zM15 10l6-4v12l-6-4z',
    shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
};
export function icon(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', PATHS[name]);
    svg.append(p);
    return svg;
}

export function toast(message, kind = 'info') {
    const el = h('div', { class: `toast ${kind}` }, message);
    document.getElementById('toasts').append(el);
    setTimeout(() => el.remove(), kind === 'error' ? 8000 : 5000);
}

/** A native modal: focus is trapped and Escape closes it. */
export function modal(title, body, { closeLabel = 'Close' } = {}) {
    const d = h('dialog', { class: 'modal', 'aria-label': title },
        h('div', { class: 'modal-head' }, h('h2', {}, title), h('button', { class: 'btn quiet', type: 'button', onclick: () => d.close() }, closeLabel)), body);
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
    return d;
}

export function confirmBox(message, yes, no) {
    return new Promise((resolve) => {
        const d = h('dialog', { class: 'modal small', 'aria-label': message }, h('p', {}, message),
            h('div', { class: 'row end' },
                h('button', { class: 'btn', type: 'button', onclick: () => d.close('no') }, no),
                h('button', { class: 'btn danger', type: 'button', onclick: () => d.close('yes') }, yes)));
        d.addEventListener('close', () => { d.remove(); resolve(d.returnValue === 'yes'); });
        document.body.append(d);
        d.showModal();
    });
}

/** Stop double clicks and show failures. */
export async function busy(button, fn) {
    if (button.disabled) return;
    button.disabled = true;
    try { return await fn(); } catch (err) { toast(err.message, 'error'); } finally { button.disabled = false; }
}
export const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
export const empty = (text) => h('p', { class: 'empty' }, text);
