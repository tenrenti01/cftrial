/**
 * PGD Cascade API — Cloudflare Worker
 * Reads regions and district engineering offices from the D1 database
 * and saves submissions back into it.
 *
 * Needs one binding (Worker → Settings → Bindings):
 *   D1 database  →  variable name: DB  →  database: pgd-db
 *
 * Endpoints
 *   GET  /api/regions              → all regions + how many offices each has
 *   GET  /api/deos?region=NCR      → offices inside one region
 *   POST /api/submit               → { "region": "NCR", "deoId": 4 }  → saves it
 *   GET  /api/submissions          → latest 10 submissions
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (!env.DB) {
      return json({ error: "Database not connected. Add a D1 binding named DB in Settings → Bindings." }, 500);
    }

    try {
      // Health check
      if (path === "/" || path === "/api") {
        const stats = await env.DB.prepare(
          "SELECT (SELECT COUNT(*) FROM regions) AS regions, (SELECT COUNT(*) FROM deos) AS offices, (SELECT COUNT(*) FROM submissions) AS submissions"
        ).first();
        return json({ ok: true, service: "PGD Cascade API", database: "Cloudflare D1", ...stats });
      }

      // Step 1 of the cascade: list of regions
      if (path === "/api/regions" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          `SELECT r.abbr, r.name, r.island_group, COUNT(d.id) AS office_count
             FROM regions r LEFT JOIN deos d ON d.region_abbr = r.abbr
            GROUP BY r.abbr ORDER BY r.sort_order`
        ).all();
        return json({ regions: results });
      }

      // Step 2 of the cascade: offices of the chosen region only
      if (path === "/api/deos" && request.method === "GET") {
        const region = (url.searchParams.get("region") || "").trim();
        if (!region) return json({ error: "Missing ?region=" }, 400);
        const { results } = await env.DB.prepare(
          "SELECT id, name, office_type, address FROM deos WHERE region_abbr = ? ORDER BY id"
        ).bind(region).all();
        return json({ region, deos: results });
      }

      // Step 3: save the choice
      if (path === "/api/submit" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        const region = String(body?.region || "").trim();
        const deoId = Number(body?.deoId);
        if (!region || !Number.isInteger(deoId)) {
          return json({ error: "Please choose a region and an office." }, 400);
        }
        // Double-check on the server that the office really belongs to that region
        const match = await env.DB.prepare(
          `SELECT d.id, d.name, r.abbr, r.name AS region_name
             FROM deos d JOIN regions r ON r.abbr = d.region_abbr
            WHERE d.id = ? AND r.abbr = ?`
        ).bind(deoId, region).first();
        if (!match) return json({ error: "That office is not under that region." }, 400);

        const saved = await env.DB.prepare(
          `INSERT INTO submissions (region_abbr, region_name, deo_id, deo_name)
           VALUES (?, ?, ?, ?) RETURNING id, submitted_at`
        ).bind(match.abbr, match.region_name, match.id, match.name).first();

        return json({
          ok: true,
          submission: {
            id: saved.id,
            submitted_at: saved.submitted_at,
            region: match.region_name,
            region_abbr: match.abbr,
            deo: match.name,
          },
        }, 201);
      }

      // Bonus: see the latest saved submissions
      if (path === "/api/submissions" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT id, region_abbr, region_name, deo_name, submitted_at FROM submissions ORDER BY id DESC LIMIT 10"
        ).all();
        return json({ submissions: results });
      }

      return json({ error: "Not found" }, 404);
    } catch (err) {
      return json({ error: "Server error: " + err.message }, 500);
    }
  },
};
