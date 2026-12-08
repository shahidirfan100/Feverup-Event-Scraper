import { Actor, log } from 'apify';
import { load as cheerioLoad } from 'cheerio';

import { createClient, requestJson } from './http.js';

const DEFAULT_START_URL = 'https://feverup.com/en/new-york/theater-comedy-shows';
const API_BASE_URL = 'https://feverup.com/api';
const ASSETS_BASE_URL = 'https://assets-api.feverup.com';
const DETAIL_CONCURRENCY = 8;

function toId(value) {
    if (typeof value === 'number') return value;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function toPositiveInt(value, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 1) return fallback;
    return Math.floor(n);
}

function cleanText(html) {
    if (!html || typeof html !== 'string') return null;
    const $ = cheerioLoad(html);
    $('script, style, noscript, iframe').remove();
    const t = $.root().text().replace(/\s+/g, ' ').trim();
    return t || null;
}

function buildEventUrlFromId(id) {
    if (!id && id !== 0) return null;
    try {
        return new URL(`/m/${id}`, 'https://feverup.com').href;
    } catch {
        return null;
    }
}

function parseCategoryPageUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        const parts = parsed.pathname.split('/').filter(Boolean);
        const language = parts[0] || null;
        const citySlug = parts[1] || null;
        const wpfSlug = parts[2] || null;

        if (!language || !citySlug || !wpfSlug) return null;

        return {
            url: parsed.href,
            language,
            citySlug,
            wpfSlug,
            highlight: parsed.searchParams.get('highlight') || null,
            seasonalHighlightId: parsed.searchParams.get('seasonal') || null,
            wpfVariant: parsed.searchParams.get('wpfVariant') || null,
        };
    } catch {
        return null;
    }
}

function flattenWpfs(wpfs) {
    const out = [];
    const stack = Array.isArray(wpfs) ? [...wpfs] : [];
    while (stack.length) {
        const item = stack.pop();
        if (!item || typeof item !== 'object') continue;
        out.push(item);
        if (Array.isArray(item.children) && item.children.length) stack.push(...item.children);
    }
    return out;
}

function findWpfBySlug(wpfs, language, wpfSlug) {
    return (
        flattenWpfs(wpfs).find((item) => {
            if (!item || typeof item !== 'object') return false;
            if (item.slug === wpfSlug) return true;
            return item.slug_translations?.[language]?.wpf === wpfSlug;
        }) || null
    );
}

function findSortingType(skeletonResponse) {
    const options = skeletonResponse?.sorting_type?.content?.options;
    if (!Array.isArray(options) || !options.length) return 'relevance';
    const selected = options.find((o) => o?.is_default) || options[0];
    return selected?.value || 'relevance';
}

function extractSkeletonPlans(skeletonResponse) {
    const grid = Array.isArray(skeletonResponse?.skeleton)
        ? skeletonResponse.skeleton.find((item) => item?.type === 'plan_grid' && item?.content)
        : null;
    return Array.isArray(grid?.content?.plans) ? grid.content.plans : [];
}

function planToListing(plan, citySlug, categorySlug, sourceUrl) {
    const priceInfo = plan?.price_info || null;
    const ratingInfo = plan?.rating || null;
    const locationInfo = plan?.location || null;
    const extraInfo = plan?.extra || null;
    const idNum = toId(plan?.id);

    return {
        id: idNum,
        title: plan?.name ?? null,
        venue: locationInfo?.name ?? null,
        venue_type: locationInfo?.type ?? null,
        has_multiple_venues:
            typeof locationInfo?.has_multiple_venues === 'boolean' ? locationInfo.has_multiple_venues : null,
        city_slug: citySlug,
        category_slug: categorySlug,
        first_active_session_date: plan?.first_active_session_date ?? null,
        last_active_session_date: plan?.last_active_session_date ?? null,
        price_amount: priceInfo && !priceInfo.hide && priceInfo.amount != null ? priceInfo.amount : null,
        price_currency: priceInfo?.currency ?? null,
        price_type: priceInfo?.type ?? null,
        price_strikethrough_amount: priceInfo?.strikethrough ?? null,
        rating_average: ratingInfo && !ratingInfo.hide && ratingInfo.average != null ? ratingInfo.average : null,
        rating_count: ratingInfo && !ratingInfo.hide && ratingInfo.num_ratings != null ? ratingInfo.num_ratings : null,
        cover_image: plan?.cover_image ?? null,
        translation_languages: Array.isArray(plan?.translation_languages) ? plan.translation_languages : null,
        is_timeless: typeof extraInfo?.timeless === 'boolean' ? extraInfo.timeless : null,
        urgency: typeof extraInfo?.urgency === 'boolean' ? extraInfo.urgency : null,
        url: buildEventUrlFromId(idNum),
        source_url: sourceUrl,
    };
}

function detailToOutput(detail, fallbackDetailUrl) {
    const firstPlace = Array.isArray(detail?.places) ? detail.places[0] : null;
    const detailUrl = buildEventUrlFromId(detail?.id) || fallbackDetailUrl || null;

    return {
        detail_title: detail?.name ?? null,
        description_text: cleanText(detail?.description),
        detail_venue: firstPlace?.name ?? null,
        address: firstPlace?.address ?? null,
        latitude: firstPlace?.latitude ?? null,
        longitude: firstPlace?.longitude ?? null,
        start_date: detail?.first_active_session_date ?? detail?.first_session_date ?? null,
        end_date: detail?.last_active_session_date ?? detail?.last_session_date ?? null,
        offer_price: detail?.price_info?.amount ?? null,
        offer_currency: detail?.price_info?.currency ?? null,
        offer_url: detailUrl,
        aggregate_rating_value: detail?.rating?.average ?? null,
        aggregate_rating_count: detail?.rating?.num_ratings ?? null,
        og_image: Array.isArray(detail?.gallery) && detail.gallery.length ? detail.gallery[0] : null,
        detail_url: detailUrl,
    };
}

async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        for (let i = next++; i < items.length; i = next++) {
            out[i] = await fn(items[i]);
        }
    });
    await Promise.all(workers);
    return out;
}

async function collectCandidates({ client, parsed, cityCode, wpfId, resultsWanted, maxPages }) {
    const skeleton = await requestJson(client, `${API_BASE_URL}/4.4/category/skeleton/`, {
        params: {
            wpf_id: wpfId,
            city_code: cityCode,
            plan_grid_max_elements: '48',
            highlight_plan_id: parsed.highlight,
            seasonal_highlights_wpf_id: parsed.seasonalHighlightId,
            wpfVariant: parsed.wpfVariant,
        },
    });

    const plans = [];
    const seen = new Set();
    const addPlans = (list) => {
        let added = 0;
        for (const plan of list) {
            const id = toId(plan?.id);
            if (id == null || seen.has(id)) continue;
            seen.add(id);
            plans.push(plan);
            added++;
        }
        return added;
    };

    addPlans(extractSkeletonPlans(skeleton));
    if (plans.length < resultsWanted) {
        let trackerId = skeleton?.recommendation_tracker_id || null;
        const sortingType = findSortingType(skeleton);
        let page = 2;
        let fetched = 1;

        while (plans.length < resultsWanted && fetched < maxPages && trackerId) {
            const pageData = await requestJson(client, `${API_BASE_URL}/4.4/category/plan_grid/`, {
                params: {
                    wpf_id: wpfId,
                    city_code: cityCode,
                    page,
                    items_per_page: 20,
                    sorting_type: sortingType,
                    recommendation_tracker_id: trackerId,
                },
            });
            trackerId = pageData?.recommendation_tracker_id || trackerId;
            const batch = Array.isArray(pageData?.results) ? pageData.results : [];
            const added = addPlans(batch);
            fetched++;

            const nextPage = Number.isFinite(+pageData?.next_page) ? +pageData.next_page : null;
            if (!added || !nextPage) break;
            page = nextPage;
        }
    }

    return plans;
}

async function main() {
    const input = (await Actor.getInput()) || {};
    const {
        startUrl,
        results_wanted: resultsWantedRaw = 20,
        max_pages: maxPagesRaw = 10,
        collectDetails = true,
        proxyConfiguration,
    } = input;

    const resultsWanted = toPositiveInt(resultsWantedRaw, 20);
    const maxPages = toPositiveInt(maxPagesRaw, 10);
    const startedAt = Date.now();

    const parsed = parseCategoryPageUrl(startUrl || DEFAULT_START_URL);
    if (!parsed) {
        throw new Error(`Invalid category URL: ${startUrl}. Expected /language/city/category.`);
    }

    let proxyUrl;
    if (proxyConfiguration) {
        const proxyConf = await Actor.createProxyConfiguration({ ...proxyConfiguration });
        proxyUrl = proxyConf ? await proxyConf.newUrl() : undefined;
    }

    const client = createClient(proxyUrl);

    const [cityInfo, wpfs] = await Promise.all([
        requestJson(client, `${ASSETS_BASE_URL}/cities/${parsed.language}/${parsed.citySlug}/city-info.json`),
        requestJson(client, `${ASSETS_BASE_URL}/cities/${parsed.language}/${parsed.citySlug}/wpfs.json`),
    ]);

    const cityCode = cityInfo?.code;
    if (!cityCode) throw new Error(`City code not found for ${parsed.citySlug}`);

    const wpfList = Array.isArray(wpfs) ? wpfs : wpfs?.wpfs || wpfs?.hierarchical || [];
    const wpf = findWpfBySlug(wpfList, parsed.language, parsed.wpfSlug);
    if (!wpf?.id) throw new Error(`Category "${parsed.wpfSlug}" not found for ${parsed.citySlug}`);

    const plans = await collectCandidates({
        client,
        parsed,
        cityCode,
        wpfId: wpf.id,
        resultsWanted,
        maxPages,
    });

    const seen = new Set();
    const listings = [];
    for (const plan of plans) {
        const listing = planToListing(plan, parsed.citySlug, parsed.wpfSlug, parsed.url);
        if (listing.id == null || seen.has(listing.id)) continue;
        seen.add(listing.id);
        listings.push(listing);
        if (listings.length >= resultsWanted) break;
    }

    const details = collectDetails
        ? await mapLimit(listings, DETAIL_CONCURRENCY, async (listing) => {
              try {
                  const detail = await requestJson(client, `${API_BASE_URL}/4.4/plans/${listing.id}/`, {
                      params: { source: 'fever' },
                  });
                  return detailToOutput(detail, listing.url);
              } catch (err) {
                  log.warning(`Detail fetch failed for ${listing.id}: ${err.message}`);
                  return {};
              }
          })
        : listings.map(() => ({}));

    const items = listings.map((listing, i) => ({
        ...listing,
        ...details[i],
        scraped_at: new Date().toISOString(),
    }));

    if (items.length) await Actor.pushData(items);

    log.info(`Saved ${items.length} events in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
}

let exitCode = 0;
try {
    await Actor.init();
    await main();
} catch (err) {
    log.exception(err, 'Actor run failed');
    exitCode = 1;
} finally {
    await Actor.exit({ exitCode });
}
if (exitCode) process.exit(exitCode);
