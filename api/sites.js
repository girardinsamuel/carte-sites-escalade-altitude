// Sites added by hand from the « Saisie » view (Vercel serverless function).
//
//   GET    /api/sites              → { sites: CustomSite[] }
//   POST   /api/sites              { author, site: { name, kind, elevation, lat, lon, massif?, commune?, dep? } }
//                                  → { site: CustomSite }
//   DELETE /api/sites?id=-12       { author } → { ok: true }   (soft delete)
//
// Sites are exposed with a negative id so that their entries (api/entries.js)
// never collide with camptocamp ids. Creation and deletion are logged in
// site_entries_history (field "site").

import { BadRequest, ensureSchema, getPool, sendError, validAuthor } from "./_db.js";

const KINDS = ["climbing", "rock", "via_ferrata", "mountain"];
const MAX_LEN = 120;

const toSite = (r) => ({
  id: -Number(r.id),
  name: r.name,
  kind: r.kind,
  elevation: r.elevation,
  lat: r.lat,
  lon: r.lon,
  massif: r.massif,
  commune: r.commune,
  dep: r.dep,
  createdBy: r.created_by,
  createdAt: r.created_at,
});

const optText = (v, max = MAX_LEN) => {
  if (v == null) return null;
  if (typeof v !== "string") throw new BadRequest("Valeur invalide");
  return v.trim().slice(0, max) || null;
};

export function validateSite(s) {
  const name = optText(s?.name);
  if (!name) throw new BadRequest("Nom du site requis");
  const kind = KINDS.includes(s?.kind) ? s.kind : "climbing";
  const elevation = Math.round(Number(s?.elevation));
  if (!Number.isFinite(elevation) || elevation < 0 || elevation > 5000)
    throw new BadRequest("Altitude invalide (0 à 5 000 m)");
  const lat = Number(s?.lat);
  const lon = Number(s?.lon);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180)
    throw new BadRequest("Position invalide");
  return {
    name,
    kind,
    elevation,
    lat,
    lon,
    massif: optText(s?.massif),
    commune: optText(s?.commune),
    dep: optText(s?.dep, 3),
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const db = getPool();
    await ensureSchema(db);
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    if (req.method === "GET") {
      const { rows } = await db.query(
        "SELECT * FROM custom_sites WHERE deleted_at IS NULL ORDER BY id",
      );
      return res.status(200).json({ sites: rows.map(toSite) });
    }

    if (req.method === "POST") {
      const author = validAuthor(body);
      const s = validateSite(body?.site);
      const { rows } = await db.query(
        `INSERT INTO custom_sites (name, kind, elevation, lat, lon, massif, commune, dep, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [s.name, s.kind, s.elevation, s.lat, s.lon, s.massif, s.commune, s.dep, author],
      );
      const site = toSite(rows[0]);
      await db.query(
        `INSERT INTO site_entries_history (site_id, field, old_value, new_value, author)
         VALUES ($1, 'site', NULL, $2, $3)`,
        [site.id, `ajout : ${s.name} (${s.elevation} m)`, author],
      );
      return res.status(200).json({ site });
    }

    if (req.method === "DELETE") {
      const author = validAuthor(body);
      const id = Number(new URL(req.url, "http://localhost").searchParams.get("id"));
      if (!Number.isSafeInteger(id) || id >= 0) throw new BadRequest("Site inconnu");
      const { rows } = await db.query(
        `UPDATE custom_sites SET deleted_at = now()
         WHERE id = $1 AND deleted_at IS NULL RETURNING name`,
        [-id],
      );
      if (!rows.length) throw new BadRequest("Site introuvable ou déjà supprimé");
      await db.query(
        `INSERT INTO site_entries_history (site_id, field, old_value, new_value, author)
         VALUES ($1, 'site', $2, NULL, $3)`,
        [id, `suppression : ${rows[0].name}`, author],
      );
      return res.status(200).json({ ok: true });
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Méthode non autorisée" });
  } catch (e) {
    return sendError(res, e);
  }
}
