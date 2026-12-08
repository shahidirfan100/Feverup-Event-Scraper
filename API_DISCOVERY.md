# Feverup API Discovery

Rebuilt from live requests on 2026-12-08. The previous discovery file was not present; this file is the contract the actor is debugged against.

## Target

- Site: `https://feverup.com`
- Category example: `https://feverup.com/en/new-york/theater-comedy-shows`
- Data source: Feverup public web API plus static city assets. No login, no API key.

## Selected API (primary)

Four JSON endpoints, all public GET:

1. `https://assets-api.feverup.com/cities/{language}/{citySlug}/city-info.json`
2. `https://assets-api.feverup.com/cities/{language}/{citySlug}/wpfs.json`
3. `https://feverup.com/api/4.4/category/skeleton/`
4. `https://feverup.com/api/4.4/category/plan_grid/`
5. `https://feverup.com/api/4.4/plans/{planId}/`

`city-info.json` gives the city code and locale. `wpfs.json` maps the URL category slug to the internal category id. The skeleton returns the first plan grid; plan_grid returns further pages; plans returns detail.

## Request contract

Common headers:

```
accept: application/json, text/plain, */*
accept-language: <locale, e.g. en-US>
x-platform: web
x-client-version: w.2.13
```

Browser TLS profile: `chrome` (impit). No cookies, no auth token.

City assets:

```
GET https://assets-api.feverup.com/cities/en/new-york/city-info.json
GET https://assets-api.feverup.com/cities/en/new-york/wpfs.json
```

Skeleton:

```
GET https://feverup.com/api/4.4/category/skeleton/
  wpf_id=<category id>
  city_code=<city code, e.g. NYC>
  plan_grid_max_elements=48
  highlight_plan_id=<optional>
  seasonal_highlights_wpf_id=<optional>
  wpfVariant=<optional>
```

Plan grid page:

```
GET https://feverup.com/api/4.4/category/plan_grid/
  wpf_id=<category id>
  city_code=<city code>
  page=<2..n>
  items_per_page=20
  sorting_type=<from skeleton sorting_type, default relevance>
  recommendation_tracker_id=<from skeleton or previous page>
```

Plan detail:

```
GET https://feverup.com/api/4.4/plans/{planId}/
  source=fever
```

## Response shape

`city-info.json`: `id`, `code`, `slug`, `name`, `locale`, `country`, `region`, latitude/longitude fields.

`wpfs.json`: `{ "wpfs": [ { "id", "title", "slug", "children": [] } ] }`. Children nest; walk the tree. The URL slug matches either `slug` or `slug_translations[language].wpf`.

Skeleton: `{ recommendation_tracker_id, sorting_type: { content: { options: [...] } }, skeleton: [ { type: "plan_grid", content: { plans: [...] } } ] }`.

Each plan: `id`, `name`, `location { name, type, has_multiple_venues }`, `first_active_session_date`, `last_active_session_date`, `price_info { amount, currency, type, strikethrough, hide }`, `rating { average, num_ratings, hide }`, `cover_image`, `translation_languages`, `extra { timeless, urgency }`.

Plan grid page: `{ total_count, recommendation_tracker_id, next_page, previous_page, results: [ plan ] }`.

Plan detail: `id`, `name`, `description` (HTML), `places [ { name, address, latitude, longitude } ]`, `first_active_session_date`, `last_active_session_date`, `price_info`, `rating`, `gallery`.

Redacted sample (plan grid item):

```json
{
    "id": 335256,
    "name": "The Great Gatsby",
    "location": { "name": "Broadway Theatre", "type": "venue", "has_multiple_venues": false },
    "price_info": { "amount": 67.5, "currency": "USD", "type": "from" },
    "rating": { "average": 4.41, "num_ratings": 17 }
}
```

## Pagination

- Skeleton caps at `plan_grid_max_elements` (48 used).
- Further pages use `page` + `items_per_page` + `recommendation_tracker_id`.
- Stop when `next_page` is null or the unique plan count reaches `results_wanted`.
- The New York theater category reports `total_count: 43`; page 2 repeats the same 20 plans, so deduplicate by `id`.

## Field mapping to dataset

| Dataset field                                                                | Source                                   |
| ---------------------------------------------------------------------------- | ---------------------------------------- |
| `id`                                                                         | plan `id`                                |
| `title`                                                                      | plan `name`                              |
| `venue`, `venue_type`, `has_multiple_venues`                                 | plan `location.*`                        |
| `city_slug`, `category_slug`                                                 | parsed from `startUrl`                   |
| `first_active_session_date`, `last_active_session_date`                      | plan fields                              |
| `price_amount`, `price_currency`, `price_type`, `price_strikethrough_amount` | plan `price_info.*`                      |
| `rating_average`, `rating_count`                                             | plan `rating.*`                          |
| `cover_image`                                                                | plan `cover_image`                       |
| `translation_languages`                                                      | plan field                               |
| `is_timeless`, `urgency`                                                     | plan `extra.*`                           |
| `url`                                                                        | `https://feverup.com/m/{id}`             |
| `source_url`                                                                 | `startUrl`                               |
| `description_text`                                                           | plan detail `description`, HTML stripped |
| `detail_venue`, `address`, `latitude`, `longitude`                           | detail `places[0].*`                     |
| `start_date`, `end_date`                                                     | detail session dates                     |
| `offer_price`, `offer_currency`                                              | detail `price_info`                      |
| `aggregate_rating_value`, `aggregate_rating_count`                           | detail `rating`                          |
| `og_image`                                                                   | detail `gallery[0]`                      |
| `detail_url`, `offer_url`                                                    | detail id                                |
| `scraped_at`                                                                 | run time                                 |

## Rejected candidates

- HTML category page: 719 KB Angular page; the useful data is behind the same JSON API. Slower and more brittle.
- `got-scraping`: replaced by `impit`. One client with a connection pool, browser TLS profile and per-run proxy.
- Raw plan detail `description`: HTML with `div`, `strong`, `em` tags. Not written to the dataset; only the cleaned text is kept.

## Browser profile matrix

| #   | Profile                                      | Headers                               | Result                                                          |
| --- | -------------------------------------------- | ------------------------------------- | --------------------------------------------------------------- |
| 1   | impit `chrome`                               | impit defaults + lookup headers above | 200 on all endpoints, 43/43 details. Winner, tested 2026-12-08. |
| 2   | impit `firefox`                              | same                                  | 200 on city-info. Equivalent fallback.                          |
| 3   | Node `fetch`                                 | same                                  | `ECONNRESET` on assets host. Rejected.                          |
| 4   | impit `chrome` + `accept-encoding: identity` | same                                  | `ECONNRESET`. Rejected.                                         |

## Failure log

Append only: date, symptom, cause, fix.

- 2026-12-08: actor did not run after install. Cause: dependencies were not installed and the Dockerfile used a bare Alpine image. Fix: standard `apify/actor-node:22` image; `npm install` in Docker.
- 2026-12-08: assets host returned `ECONNRESET` for `city-info.json`. Cause: transient connection reset at the edge, not a bad URL. Fix: bounded retry on network errors and 5xx/429 (up to 4 attempts); confirmed 200 on retry.
- 2026-12-08: detail enrichment was slow, one request per event. Cause: sequential detail fetches. Fix: bounded concurrency of 8; 43 details in about 2.3 s.
- 2026-12-08: dataset `description` held raw HTML tags. Cause: raw detail HTML was written. Fix: drop the raw field; keep `description_text`.
- 2026-12-08: README rendered as one code block. Cause: unclosed code fence at end of file. Fix: README rewritten.
- 2026-12-08: Apify Docker build failed at `npm install` with `ERESOLVE`. Cause: eslint 10 was installed but `@apify/eslint-config` requires eslint `^9.19.0`. Fix: pinned eslint 9. Build `1.0.2` succeeded and cloud run `7lXTFBeN3Dr3lINav` saved 20 events in 3.4 s.
