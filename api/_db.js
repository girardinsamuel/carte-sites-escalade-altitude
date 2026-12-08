// Shared Postgres access for the api/ functions (files starting with "_" are
// not exposed as functions by Vercel).

import pg from "pg";

let pool;
let ready;

export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL manquante");
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    // Neon requires TLS; the local development database does not.
    ssl: /localhost|127\.0\.0\.1|host=\/|@\/|%2F/.test(process.env.DATABASE_URL)
      ? false
      : { rejectUnauthorized: false },
  });
  return pool;
}

/** Creates the tables on first call (all functions share the same schema). */
export async function ensureSchema(db) {
  ready ??= db.query(`
    CREATE TABLE IF NOT EXISTS site_entries (
      site_id       BIGINT PRIMARY KEY,
      routes        TEXT,
      rating        TEXT,
      classement    TEXT,
      gestion       TEXT,
      equipeurs     TEXT,
      frequentation TEXT,
      interet       TEXT,
      updated_by    TEXT NOT NULL,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS site_entries_history (
      id         BIGSERIAL PRIMARY KEY,
      site_id    BIGINT NOT NULL,
      field      TEXT NOT NULL,
      old_value  TEXT,
      new_value  TEXT,
      author     TEXT NOT NULL,
      changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS site_entries_history_site ON site_entries_history (site_id);
    -- Sites added by hand (absent from camptocamp). Exposed with a negative id
    -- (-id) so they never collide with camptocamp ids in site_entries.
    CREATE TABLE IF NOT EXISTS custom_sites (
      id         BIGSERIAL PRIMARY KEY,
      name       TEXT NOT NULL,
      kind       TEXT NOT NULL,
      elevation  INTEGER NOT NULL,
      lat        DOUBLE PRECISION NOT NULL,
      lon        DOUBLE PRECISION NOT NULL,
      massif     TEXT,
      commune    TEXT,
      dep        TEXT,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      deleted_at TIMESTAMPTZ
    );
  `);
  try {
    await ready;
  } catch (e) {
    ready = undefined; // retry on next call
    throw e;
  }
}

export class BadRequest extends Error {}

/** Validates the author's first name (required on every write). */
export function validAuthor(body) {
  const author = typeof body?.author === "string" ? body.author.trim() : "";
  if (!author || author.length > 40) throw new BadRequest("Prénom requis (40 caractères max)");
  return author;
}

/** Common error handling of the functions. */
export function sendError(res, e) {
  if (e instanceof BadRequest || e instanceof SyntaxError)
    return res.status(400).json({ error: e.message });
  console.error(e);
  return res.status(500).json({ error: "Erreur serveur" });
}
