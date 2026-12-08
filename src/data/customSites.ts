/** Sites added by hand in the « Saisie » view (API api/sites.js). */

import type { Sector, SiteKind } from "./types";

export interface NewSite {
  name: string;
  kind: SiteKind;
  elevation: number;
  lat: number;
  lon: number;
  massif?: string;
  commune?: string;
  dep?: string;
}

interface CustomSite extends NewSite {
  id: number;
  createdBy: string;
  createdAt: string;
}

const toSector = (s: CustomSite): Sector => ({
  id: s.id,
  kind: s.kind,
  name: s.name,
  elevation: s.elevation,
  lat: s.lat,
  lon: s.lon,
  url: "",
  massif: s.massif ?? undefined,
  commune: s.commune ?? undefined,
  dep: s.dep ?? undefined,
  addedBy: s.createdBy,
});

async function call<T>(init?: RequestInit, query = ""): Promise<T> {
  const res = await fetch(`/api/sites${query}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export async function fetchCustomSites(): Promise<Sector[]> {
  const { sites } = await call<{ sites: CustomSite[] }>();
  return sites.map(toSector);
}

export async function createSite(author: string, site: NewSite): Promise<Sector> {
  const res = await call<{ site: CustomSite }>({
    method: "POST",
    body: JSON.stringify({ author, site }),
  });
  return toSector(res.site);
}

export async function deleteSite(author: string, id: number): Promise<void> {
  await call({ method: "DELETE", body: JSON.stringify({ author }) }, `?id=${id}`);
}

/** Commune and department of a point in France (geo.api.gouv.fr), if any. */
export async function reverseCommune(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<{ commune: string; dep: string } | null> {
  const res = await fetch(
    `https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lon}&fields=nom,codeDepartement&format=json`,
    { signal },
  );
  if (!res.ok) return null;
  const list = (await res.json()) as { nom?: string; codeDepartement?: string }[];
  return list[0]?.nom ? { commune: list[0].nom, dep: list[0].codeDepartement ?? "" } : null;
}
