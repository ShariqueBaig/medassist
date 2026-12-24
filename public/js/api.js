export class ApiError extends Error {
    constructor(status, body) { super(body.error || 'Something went wrong.'); this.status = status; this.body = body; }
}
let onSignedOut = () => {};
export const whenSignedOut = (fn) => { onSignedOut = fn; };

export async function api(method, path, body) {
    let res;
    try {
        res = await fetch(`/api${path}`, {
            method, credentials: 'same-origin',
            headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
            body: method === 'GET' ? undefined : JSON.stringify(body || {}),
        });
    } catch { throw new ApiError(0, { error: 'No connection. Check your internet and try again.' }); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== '/login' && path !== '/me') onSignedOut();
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
}
export const get = (p) => api('GET', p);
export const post = (p, b) => api('POST', p, b);
export const put = (p, b) => api('PUT', p, b);
