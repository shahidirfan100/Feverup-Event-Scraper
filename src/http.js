import { Impit } from 'impit';

const DEFAULT_CLIENT_VERSION = 'w.2.13';
const MAX_RETRIES = 4;

function sleep(ms) {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

export function createClient(proxyUrl) {
    return new Impit({
        browser: 'chrome',
        proxyUrl,
        timeout: 30_000,
        headers: {
            accept: 'application/json, text/plain, */*',
            'x-platform': 'web',
            'x-client-version': DEFAULT_CLIENT_VERSION,
        },
    });
}

export async function requestJson(client, url, { params, acceptLanguage = 'en-US' } = {}) {
    const target = new URL(url);
    for (const [key, value] of Object.entries(params || {})) {
        if (value != null) target.searchParams.set(key, String(value));
    }

    for (let attempt = 1; ; attempt++) {
        try {
            const res = await client.fetch(target.href, { headers: { 'accept-language': acceptLanguage } });
            const text = await res.text();
            if (res.status >= 200 && res.status < 300) {
                if (!text) return null;
                try {
                    return JSON.parse(text);
                } catch (err) {
                    err.permanent = true;
                    throw err;
                }
            }
            if (res.status !== 429 && res.status < 500) {
                const err = new Error(`HTTP ${res.status} ${target.pathname}: ${text.slice(0, 200)}`);
                err.permanent = true;
                throw err;
            }
            if (attempt >= MAX_RETRIES) throw new Error(`HTTP ${res.status} after ${attempt} attempts`);
            const retryAfter = Number(res.headers.get('retry-after'));
            await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 400 * 2 ** (attempt - 1));
        } catch (err) {
            if (err.permanent) throw err;
            if (attempt >= MAX_RETRIES) throw err;
            await sleep(400 * 2 ** (attempt - 1));
        }
    }
}
