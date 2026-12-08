import assert from 'node:assert/strict';
import test from 'node:test';

import { requestJson } from './src/http.js';

function fakeClient(statuses) {
    let calls = 0;
    return {
        get calls() {
            return calls;
        },
        async fetch() {
            const status = statuses[Math.min(calls, statuses.length - 1)];
            calls++;
            return {
                status,
                headers: { get: () => null },
                text: async () => (status === 200 ? '{"ok":true}' : 'error'),
            };
        },
    };
}

test('retries 5xx and returns the successful body', async () => {
    const client = fakeClient([503, 500, 200]);
    const data = await requestJson(client, 'https://example.test/data');
    assert.deepEqual(data, { ok: true });
    assert.equal(client.calls, 3);
});

test('fails fast on a permanent 400', async () => {
    const client = fakeClient([400]);
    await assert.rejects(() => requestJson(client, 'https://example.test/data'), /HTTP 400/);
    assert.equal(client.calls, 1);
});
