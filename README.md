# cftrial — Region → DEO cascaded filter

A small test project: pick a **Region**, then pick a **District Engineering Office** from that region only, then **Submit**.

| Part | Where it runs | File |
|---|---|---|
| Web page (what users see) | Vercel | `index.html` |
| Backend / API (the middleman) | Cloudflare Worker `pgd-api` | `worker.js` |
| Database | Cloudflare D1 `pgd-db` | `pgd-database.sql` |

Data source: Google Sheet **Philippine Geographic Database** (tabs *Regions and Abbreviation* and *DPWH DEOs*): 17 regions, 215 offices.

## API

Base: `https://pgd-api.tenrenti01.workers.dev`

| Method | Path | What it does |
|---|---|---|
| GET | `/api/regions` | All regions + number of offices in each |
| GET | `/api/deos?region=NCR` | Offices under one region |
| POST | `/api/submit` | Body `{ "region": "NCR", "deoId": 4 }` → saves to `submissions` |
| GET | `/api/submissions` | Latest 10 saved submissions |

## How to update

- **Page:** edit `index.html` here → Vercel redeploys by itself.
- **Backend:** copy `worker.js` into Cloudflare → Workers & Pages → `pgd-api` → Edit code → Deploy.
- **Office list:** run `pgd-database.sql` in Cloudflare → D1 → `pgd-db` → Console. It rebuilds regions and offices and keeps old submissions.
