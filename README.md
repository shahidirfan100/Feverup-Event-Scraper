## What does Feverup Event Scraper do?

Collects event listings from any Feverup category page and turns them into a clean dataset. Give it a category URL such as a city theater page, and it returns event titles, venues, dates, prices, ratings, images and direct event links. Enable detail collection to add the full plain-text description and venue address.

## Why use Feverup Event Scraper?

- Works from a single category URL, no manual browsing.
- Returns structured fields ready for Sheets, Airtable, BI tools or automations.
- Optional detail enrichment adds descriptions and venue coordinates.
- Detail requests run in parallel, so runs finish quickly.
- Respects result and page limits so you control cost and volume.

## What data can you extract?

| Field                        | Type    | Description                                       |
| ---------------------------- | ------- | ------------------------------------------------- |
| `id`                         | Number  | Event identifier.                                 |
| `title`                      | String  | Event title.                                      |
| `venue`                      | String  | Main venue name.                                  |
| `venue_type`                 | String  | Venue type reported by the source.                |
| `has_multiple_venues`        | Boolean | Whether the event runs at more than one venue.    |
| `city_slug`                  | String  | City slug taken from the category URL.            |
| `category_slug`              | String  | Category slug taken from the category URL.        |
| `first_active_session_date`  | String  | Earliest available session date.                  |
| `last_active_session_date`   | String  | Latest available session date.                    |
| `price_amount`               | Number  | Displayed price value.                            |
| `price_currency`             | String  | Displayed currency code.                          |
| `price_type`                 | String  | Price format, for example `from` or `single`.     |
| `price_strikethrough_amount` | Number  | Original price when a discount is shown.          |
| `rating_average`             | Number  | Average rating.                                   |
| `rating_count`               | Number  | Number of ratings.                                |
| `cover_image`                | String  | Cover image URL.                                  |
| `translation_languages`      | Array   | Languages the listing is available in.            |
| `is_timeless`                | Boolean | Whether the event has no fixed date.              |
| `urgency`                    | Boolean | Whether the listing is marked urgent.             |
| `url`                        | String  | Direct event URL.                                 |
| `source_url`                 | String  | Category URL used for the run.                    |
| `detail_title`               | String  | Title from the detail page.                       |
| `description_text`           | String  | Plain-text event description with markup removed. |
| `detail_venue`               | String  | Venue name from the detail page.                  |
| `address`                    | String  | Venue address.                                    |
| `latitude`                   | Number  | Venue latitude.                                   |
| `longitude`                  | Number  | Venue longitude.                                  |
| `start_date`                 | String  | First session date from the detail page.          |
| `end_date`                   | String  | Last session date from the detail page.           |
| `offer_price`                | Number  | Price from the detail page.                       |
| `offer_currency`             | String  | Currency from the detail page.                    |
| `offer_url`                  | String  | Booking URL from the detail page.                 |
| `aggregate_rating_value`     | Number  | Rating value from the detail page.                |
| `aggregate_rating_count`     | Number  | Rating count from the detail page.                |
| `og_image`                   | String  | Primary gallery image.                            |
| `detail_url`                 | String  | Event detail URL.                                 |
| `scraped_at`                 | String  | ISO timestamp when the item was collected.        |

Detail fields are present only when `collectDetails` is enabled.

## How to use Feverup Event Scraper

| Parameter            | Type    | Required | Default                                                | Description                                                 |
| -------------------- | ------- | -------- | ------------------------------------------------------ | ----------------------------------------------------------- |
| `startUrl`           | String  | No       | `https://feverup.com/en/new-york/theater-comedy-shows` | Feverup category URL in the form `/language/city/category`. |
| `results_wanted`     | Integer | No       | `20`                                                   | Maximum number of events to save.                           |
| `max_pages`          | Integer | No       | `10`                                                   | Maximum number of result pages to scan.                     |
| `collectDetails`     | Boolean | No       | `true`                                                 | Add description, address and coordinates for each event.    |
| `proxyConfiguration` | Object  | No       | Apify Proxy                                            | Proxy settings used for the run.                            |

### Collect the default category

```json
{
    "startUrl": "https://feverup.com/en/new-york/theater-comedy-shows",
    "results_wanted": 20
}
```

### Get a fast list without detail enrichment

```json
{
    "startUrl": "https://feverup.com/en/new-york/theater-comedy-shows",
    "results_wanted": 50,
    "collectDetails": false
}
```

### Collect a larger set with full details

```json
{
    "startUrl": "https://feverup.com/en/london/concerts-festivals",
    "results_wanted": 120,
    "max_pages": 10,
    "collectDetails": true,
    "proxyConfiguration": {
        "useApifyProxy": true,
        "apifyProxyGroups": ["RESIDENTIAL"]
    }
}
```

### Run a different city and category

```json
{
    "startUrl": "https://feverup.com/es/madrid/teatro-comedia-espectaculos",
    "results_wanted": 40,
    "collectDetails": true
}
```

## Sample output

```json
{
    "id": 335256,
    "title": "The Great Gatsby",
    "venue": "Broadway Theatre",
    "venue_type": "venue",
    "has_multiple_venues": false,
    "city_slug": "new-york",
    "category_slug": "theater-comedy-shows",
    "first_active_session_date": "2026-12-09T19:00:00-05:00",
    "last_active_session_date": "2027-04-30T19:00:00-04:00",
    "price_amount": 67.5,
    "price_currency": "USD",
    "price_type": "from",
    "price_strikethrough_amount": null,
    "rating_average": 4.41,
    "rating_count": 17,
    "cover_image": "https://applications-media.feverup.com/image/upload/f_auto,w_720,h_720/fever2/plan/photo/04678666-0696-11f0-9a3b-1a982b82eb77",
    "translation_languages": ["de", "en", "es", "fr", "it"],
    "is_timeless": false,
    "urgency": false,
    "url": "https://feverup.com/m/335256",
    "source_url": "https://feverup.com/en/new-york/theater-comedy-shows",
    "detail_title": "The Great Gatsby",
    "description_text": "📱 Smartphone tickets ⚡ Instant access to your tickets Dive into the glitz and glamour of the 1920s with a stunning new musical adaptation of F. Scott Fitzgerald's The Great Gatsby...",
    "detail_venue": "Broadway Theatre",
    "address": "1681 Broadway, New York, 10019",
    "latitude": 40.7632484,
    "longitude": -73.9831387,
    "start_date": "2026-12-09T19:00:00-05:00",
    "end_date": "2027-04-30T19:00:00-04:00",
    "offer_price": 67.5,
    "offer_currency": "USD",
    "offer_url": "https://feverup.com/m/335256",
    "aggregate_rating_value": 4.41,
    "aggregate_rating_count": 17,
    "og_image": "https://applications-media.feverup.com/image/upload/f_auto,w_720,h_720/fever2/plan/photo/04678666-0696-11f0-9a3b-1a982b82eb77",
    "detail_url": "https://feverup.com/m/335256",
    "scraped_at": "2026-12-08T08:21:08.712Z"
}
```

## Tips for best results

- Use a category URL that opens in a browser, in the form `/language/city/category`.
- Keep `collectDetails` off for large lists when you only need titles, dates and prices.
- Raise `results_wanted` and `max_pages` together when a category has many events.
- Enable Apify Proxy for frequent or large runs.
- Re-run on a schedule to track new events and price changes.

## Integrations

- Google Sheets for shared event trackers.
- Airtable for searchable event databases.
- Looker Studio and Power BI for pricing and rating reports.
- Make and Zapier to trigger workflows after each run.
- Webhooks to send fresh data to your own systems.

## FAQ

### Can I scrape more than one category per run?

One category URL per run through `startUrl`. Start separate runs for other cities or categories.

### How many events can I collect?

Feverup returns a limited set per category. Set `results_wanted` to your target and the actor saves what the category provides.

### Do I need proxy settings?

Not for small runs. Use Apify Proxy for larger or repeated runs.

### Why are some detail fields empty?

Detail fields are added only when `collectDetails` is enabled. A single failed detail request is skipped and the event is still saved.

## Support

Report issues or request a category through the actor's issue tab on Apify.

## Legal notice

This actor reads publicly available event data. You are responsible for how you use the collected data and for respecting Feverup's terms of service.
