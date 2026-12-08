import assert from 'node:assert/strict';

import { createClient } from './src/http.js';

const client = createClient();

async function get(url, params = {}) {
    const target = new URL(url);
    for (const [k, v] of Object.entries(params)) target.searchParams.set(k, String(v));
    let lastError;
    for (let attempt = 1; attempt <= 4; attempt++) {
        try {
            const res = await client.fetch(target.href);
            assert.equal(res.status, 200, `${url} returned ${res.status}`);
            return res.json();
        } catch (err) {
            lastError = err;
            if (err.code === 'ERR_ASSERTION' || attempt === 4) throw err;
            await new Promise((resolve) => {
                setTimeout(resolve, 400 * attempt);
            });
        }
    }
    throw lastError;
}

const city = await get('https://assets-api.feverup.com/cities/en/new-york/city-info.json');
assert.ok(city.code, 'city-info is missing code');

const wpfs = await get('https://assets-api.feverup.com/cities/en/new-york/wpfs.json');
const wpf = (wpfs.wpfs || []).find((w) => w.slug === 'theater-comedy-shows');
assert.ok(wpf?.id, 'category slug not found in wpfs');

const skeleton = await get('https://feverup.com/api/4.4/category/skeleton/', {
    wpf_id: wpf.id,
    city_code: city.code,
    plan_grid_max_elements: 48,
});
const { skeleton: blocks } = skeleton;
const { plans } = blocks.find((s) => s.type === 'plan_grid').content;
assert.ok(plans.length > 0, 'skeleton returned no plans');
assert.ok(plans[0].id && plans[0].name && plans[0].location, 'listing plan is missing id/name/location');

const detail = await get(`https://feverup.com/api/4.4/plans/${plans[0].id}/`, { source: 'fever' });
assert.ok(Array.isArray(detail.places), 'plan detail is missing places');
assert.equal(typeof detail.description, 'string', 'plan detail is missing description');

// eslint-disable-next-line no-console
console.log(`OK city=${city.code} category=${wpf.id} plans=${plans.length} detail=${detail.id}`);
