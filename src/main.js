import { Actor, log } from 'apify';
import { load as cheerioLoad } from 'cheerio';
import { gotScraping } from 'got-scraping';

await Actor.init();

const DEFAULT_START_URL = 'https://feverup.com/en/new-york/theater-comedy-shows';
const DEFAULT_CLIENT_VERSION = 'w.2.13';
const API_BASE_URL = 'https://feverup.com/api';
const ASSETS_BASE_URL = 'https://assets-api.feverup.com';

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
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

function parseCityAndCategory(url) {
    const parsed = parseCategoryPageUrl(url);
    return {
        city_slug: parsed?.citySlug || null,
        category_slug: parsed?.wpfSlug || null,
    };
}

function flattenWpfs(wpfs) {
    const out = [];
    const stack = Array.isArray(wpfs) ? [...wpfs] : [];

    while (stack.length) {
        const item = stack.pop();
        if (!item || typeof item !== 'object') continue;
        out.push(item);
        if (Array.isArray(item.children) && item.children.length) {
            stack.push(...item.children);
        }
    }

    return out;
}

function findWpfBySlug(wpfs, language, wpfSlug) {
    const all = flattenWpfs(wpfs);
    return all.find((item) => {
        if (!item || typeof item !== 'object') return false;
        if (item.slug === wpfSlug) return true;
        const translated = item.slug_translations?.[language]?.wpf;
        return translated === wpfSlug;
    }) || null;
}

function findSortingType(skeletonResponse) {
    const options = skeletonResponse?.sorting_type?.content?.options;
    if (!Array.isArray(options) || !options.length) return 'relevance';
    const selected = options.find((o) => o?.is_default) || options[0];
    return selected?.value || 'relevance';
}

function extractSkeletonPlanGrid(skeletonResponse) {
    if (!Array.isArray(skeletonResponse?.skeleton)) return null;
    return skeletonResponse.skeleton.find((item) => item?.type === 'plan_grid' && item?.content) || null;
}

function extractPlansFromSkeleton(skeletonResponse) {
    const planGrid = extractSkeletonPlanGrid(skeletonResponse);
    return Array.isArray(planGrid?.content?.plans) ? planGrid.content.plans : [];
}

function planToListing(plan, sourceUrl) {
    const { city_slug, category_slug } = parseCityAndCategory(sourceUrl);
    const priceInfo = plan?.price_info || null;
    const ratingInfo = plan?.rating || null;
    const locationInfo = plan?.location || null;
    const extraInfo = plan?.extra || null;

    const idNum = typeof plan?.id === 'number' ? plan.id : (Number.isFinite(+plan?.id) ? +plan.id : null);
    const url = buildEventUrlFromId(idNum);

    return {
        id: idNum,
        title: plan?.name ?? null,
        venue: locationInfo?.name ?? null,
        venue_type: locationInfo?.type ?? null,
        has_multiple_venues: typeof locationInfo?.has_multiple_venues === 'boolean' ? locationInfo.has_multiple_venues : null,
        city_slug,
        category_slug,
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
        url,
        source_url: sourceUrl,
    };
}

function detailToOutput(detail, fallbackDetailUrl) {
    const places = Array.isArray(detail?.places) ? detail.places : [];
    const firstPlace = places[0] || null;
    const detailUrl = buildEventUrlFromId(detail?.id) || fallbackDetailUrl || null;

    return {
        detail_title: detail?.name ?? null,
        description: detail?.description ?? null,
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

function buildApiHeaders(locale) {
    return {
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': locale || 'en-US',
        'X-Platform': 'web',
        'X-Client-Version': DEFAULT_CLIENT_VERSION,
    };
}

async function requestJson({
    url,
    searchParams,
    headers,
    proxyConfiguration,
    method = 'GET',
    json,
    maxRetries = 3,
}) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        let proxyUrl;
        if (proxyConfiguration) proxyUrl = await proxyConfiguration.newUrl();

        try {
            const response = await gotScraping({
                url,
                method,
                searchParams,
                json,
                headers,
                responseType: 'json',
                throwHttpErrors: false,
                retry: { limit: 0 },
                proxyUrl,
                timeout: { request: 60_000 },
            });

            const status = response?.statusCode || 0;
            if (status >= 200 && status < 300) return response.body;

            const body = response?.body;
            const message = typeof body === 'object' && body
                ? (body.message || JSON.stringify(body).slice(0, 240))
                : String(body || '').slice(0, 240);
            throw new Error(`HTTP ${status} ${message}`.trim());
        } catch (err) {
            if (attempt === maxRetries) throw err;
            await sleep(300 * attempt);
        }
    }
    throw new Error('Unreachable retry state');
}

async function fetchCityInfo({ language, citySlug, headers, proxyConfiguration }) {
    const url = `${ASSETS_BASE_URL}/cities/${language}/${citySlug}/city-info.json`;
    return requestJson({ url, headers, proxyConfiguration });
}

async function fetchWpfs({ language, citySlug, headers, proxyConfiguration }) {
    const url = `${ASSETS_BASE_URL}/cities/${language}/${citySlug}/wpfs.json`;
    const data = await requestJson({ url, headers, proxyConfiguration });
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.wpfs)) return data.wpfs;
    if (Array.isArray(data?.hierarchical)) return data.hierarchical;
    return [];
}

async function fetchCategorySkeleton({
    cityCode,
    wpfId,
    highlight,
    seasonalHighlightId,
    wpfVariant,
    headers,
    proxyConfiguration,
}) {
    const searchParams = {
        wpf_id: String(wpfId),
        city_code: cityCode,
        plan_grid_max_elements: '48',
    };
    if (highlight) searchParams.highlight_plan_id = highlight;
    if (seasonalHighlightId) searchParams.seasonal_highlights_wpf_id = seasonalHighlightId;
    if (wpfVariant) searchParams.wpfVariant = wpfVariant;

    return requestJson({
        url: `${API_BASE_URL}/4.4/category/skeleton/`,
        searchParams,
        headers,
        proxyConfiguration,
    });
}

async function fetchCategoryPlanGridPage({
    cityCode,
    wpfId,
    page,
    recommendationTrackerId,
    sortingType,
    headers,
    proxyConfiguration,
}) {
    return requestJson({
        url: `${API_BASE_URL}/4.4/category/plan_grid/`,
        searchParams: {
            wpf_id: String(wpfId),
            city_code: cityCode,
            page: String(page),
            items_per_page: '20',
            sorting_type: sortingType,
            recommendation_tracker_id: recommendationTrackerId,
        },
        headers,
        proxyConfiguration,
    });
}

async function fetchPlanDetail({ planId, headers, proxyConfiguration }) {
    return requestJson({
        url: `${API_BASE_URL}/4.4/plans/${planId}/`,
        searchParams: { source: 'fever' },
        headers,
        proxyConfiguration,
    });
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

    const initial = [startUrl || DEFAULT_START_URL];

    const proxyConf = proxyConfiguration ? await Actor.createProxyConfiguration({ ...proxyConfiguration }) : undefined;

    const seenIds = new Set();
    let saved = 0;

    for (const sourceUrl of initial) {
        if (saved >= resultsWanted) break;

        const parsed = parseCategoryPageUrl(sourceUrl);
        if (!parsed) {
            log.warning(`Skipping invalid category URL: ${sourceUrl}`);
            continue;
        }

        try {
            const bootstrapHeaders = buildApiHeaders('en-US');
            const cityInfo = await fetchCityInfo({
                language: parsed.language,
                citySlug: parsed.citySlug,
                headers: bootstrapHeaders,
                proxyConfiguration: proxyConf,
            });

            const locale = cityInfo?.locale || 'en-US';
            const cityCode = cityInfo?.code;
            if (!cityCode) {
                log.warning(`Skipping ${sourceUrl}: city code not found`);
                continue;
            }

            const headers = buildApiHeaders(locale);
            const wpfs = await fetchWpfs({
                language: parsed.language,
                citySlug: parsed.citySlug,
                headers,
                proxyConfiguration: proxyConf,
            });

            const wpf = findWpfBySlug(wpfs, parsed.language, parsed.wpfSlug);
            if (!wpf?.id) {
                log.warning(`Skipping ${sourceUrl}: category slug "${parsed.wpfSlug}" not found in city wpfs`);
                continue;
            }

            const skeleton = await fetchCategorySkeleton({
                cityCode,
                wpfId: wpf.id,
                highlight: parsed.highlight,
                seasonalHighlightId: parsed.seasonalHighlightId,
                wpfVariant: parsed.wpfVariant,
                headers,
                proxyConfiguration: proxyConf,
            });

            const sortingType = findSortingType(skeleton);
            const planGrid = extractSkeletonPlanGrid(skeleton);
            const hasMultiplePages = Boolean(planGrid?.content?.has_multiple_pages);
            let recommendationTrackerId = skeleton?.recommendation_tracker_id || null;

            const processPlans = async (plans) => {
                for (const plan of plans) {
                    if (saved >= resultsWanted) break;

                    const id = typeof plan?.id === 'number' ? plan.id : (Number.isFinite(+plan?.id) ? +plan.id : null);
                    if (id == null || seenIds.has(id)) continue;
                    seenIds.add(id);

                    const listing = planToListing(plan, parsed.url);
                    let detail = null;

                    if (collectDetails && listing.id != null) {
                        try {
                            const detailResponse = await fetchPlanDetail({
                                planId: listing.id,
                                headers,
                                proxyConfiguration: proxyConf,
                            });
                            detail = detailToOutput(detailResponse, listing.url);
                        } catch (err) {
                            log.warning(`Detail fetch failed for ${listing.id}: ${err.message}`);
                        }
                    }

                    await Actor.pushData({
                        ...listing,
                        ...(detail || {}),
                        scraped_at: new Date().toISOString(),
                    });
                    saved++;
                }
            };

            await processPlans(extractPlansFromSkeleton(skeleton));

            if (saved >= resultsWanted) break;

            if (hasMultiplePages && recommendationTrackerId) {
                let page = 2;
                while (saved < resultsWanted && page <= maxPages) {
                    const pageData = await fetchCategoryPlanGridPage({
                        cityCode,
                        wpfId: wpf.id,
                        page,
                        recommendationTrackerId,
                        sortingType,
                        headers,
                        proxyConfiguration: proxyConf,
                    });

                    recommendationTrackerId = pageData?.recommendation_tracker_id || recommendationTrackerId;
                    await processPlans(Array.isArray(pageData?.results) ? pageData.results : []);

                    const nextPage = Number.isFinite(+pageData?.next_page) ? +pageData.next_page : null;
                    if (!nextPage) break;
                    page = nextPage;
                }
            }
        } catch (err) {
            log.error(`Failed source URL ${sourceUrl}: ${err.message}`);
        }
    }

    log.info(`Finished. Saved ${saved} items`);
}

try {
    await main();
} finally {
    await Actor.exit();
}
