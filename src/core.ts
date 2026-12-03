import type { FetchText } from './types.js';

export const REPO = 'usgs-volcano-aviation-hazards-mcp';
export const BASE_URL = 'https://volcanoes.usgs.gov/hans-public/api/volcano';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=worker.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

function clampInt(val: number | undefined, def: number, min: number, max: number): number {
  const n = val ?? def;
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}

async function fetchJson(fetchText: FetchText, path: string, cacheTtl = 300): Promise<any> {
  const raw = await fetchText(`${BASE_URL}/${path}`, { cacheTtl });
  return JSON.parse(raw);
}

export async function getElevatedVolcanoes(fetchText: FetchText, args: { observatory?: string } = {}) {
  const [elevated, cap] = await Promise.all([
    fetchJson(fetchText, 'getElevatedVolcanoes', 180),
    fetchJson(fetchText, 'getCapElevated', 180).catch(() => []),
  ]);

  const capByVnum = new Map<string, any>();
  if (Array.isArray(cap)) {
    for (const c of cap) {
      if (c?.vnum) capByVnum.set(String(c.vnum), c);
    }
  }

  const obsFilter = args.observatory?.trim().toLowerCase();
  const rows = (Array.isArray(elevated) ? elevated : [])
    .filter((v: any) => !obsFilter || String(v.obs_abbr ?? '').toLowerCase() === obsFilter)
    .map((v: any) => {
      const c = capByVnum.get(String(v.vnum));
      return {
        volcano_name: v.volcano_name,
        vnum: v.vnum,
        alert_level: v.alert_level,
        color_code: v.color_code,
        observatory: v.obs_abbr?.toUpperCase() ?? null,
        observatory_name: v.obs_fullname ?? null,
        sent_utc: v.sent_utc ?? null,
        notice_identifier: v.notice_identifier ?? null,
        notice_url: v.notice_url ?? null,
        latitude: c?.latitude ?? null,
        longitude: c?.longitude ?? null,
        elevation_meters: c?.elevation_meters ?? null,
        cap_severity: c?.cap_severity ?? null,
        cap_urgency: c?.cap_urgency ?? null,
      };
    });

  return {
    summary: `Found ${rows.length} elevated USGS volcano${rows.length === 1 ? '' : 'es'}${obsFilter ? ` for observatory ${obsFilter.toUpperCase()}` : ''}.`,
    count: rows.length,
    volcanoes: rows,
  };
}

export async function listMonitoredVolcanoes(
  fetchText: FetchText,
  args: { observatory?: string; color_code?: string; alert_level?: string; query?: string; limit?: number } = {}
) {
  const data = await fetchJson(fetchText, 'getMonitoredVolcanoes', 300);
  const obsFilter = args.observatory?.trim().toLowerCase();
  const colorFilter = args.color_code?.trim().toUpperCase();
  const alertFilter = args.alert_level?.trim().toUpperCase();
  const q = args.query?.trim().toLowerCase();
  const limit = clampInt(args.limit, 50, 1, 200);

  const filtered = (Array.isArray(data) ? data : []).filter((v: any) => {
    if (!v?.vnum) return false;
    if (obsFilter && String(v.obs_abbr ?? '').toLowerCase() !== obsFilter) return false;
    if (colorFilter && String(v.color_code ?? '').toUpperCase() !== colorFilter) return false;
    if (alertFilter && String(v.alert_level ?? '').toUpperCase() !== alertFilter) return false;
    if (q && !String(v.volcano_name ?? '').toLowerCase().includes(q) && !String(v.vnum).includes(q)) return false;
    return true;
  });

  const rows = filtered.slice(0, limit).map((v: any) => ({
    volcano_name: v.volcano_name,
    vnum: v.vnum,
    alert_level: v.alert_level,
    color_code: v.color_code,
    observatory: v.obs_abbr?.toUpperCase() ?? null,
    observatory_name: v.obs_fullname ?? null,
    sent_utc: v.sent_utc ?? null,
    notice_url: v.notice_url ?? null,
  }));

  return {
    summary: `Matched ${filtered.length} monitored USGS volcanoes (returning ${rows.length}).`,
    total_matched: filtered.length,
    returned: rows.length,
    volcanoes: rows,
  };
}

export async function getVolcanoStatus(fetchText: FetchText, args: { vnum?: string; volcano_name?: string }) {
  const vnumInput = args.vnum?.trim();
  const nameInput = args.volcano_name?.trim().toLowerCase();
  if (!vnumInput && !nameInput) {
    throw new InputError('provide either vnum (e.g. "332010") or volcano_name (e.g. "Kilauea")');
  }

  const monitored = await fetchJson(fetchText, 'getMonitoredVolcanoes', 300);
  const list: any[] = Array.isArray(monitored) ? monitored : [];
  let match = vnumInput
    ? list.find((v) => String(v?.vnum) === vnumInput)
    : list.find((v) => String(v?.volcano_name ?? '').toLowerCase() === nameInput) ??
      list.find((v) => String(v?.volcano_name ?? '').toLowerCase().includes(nameInput!));

  const resolvedVnum = vnumInput || match?.vnum;
  if (!resolvedVnum) {
    throw new InputError(`no monitored volcano matched "${args.volcano_name}"`);
  }

  const detail = await fetchJson(fetchText, `getVolcano/${encodeURIComponent(String(resolvedVnum))}`, 600).catch(() => null);
  const name = detail?.volcano_name ?? match?.volcano_name ?? resolvedVnum;
  const alert = match?.alert_level ?? 'UNKNOWN';
  const color = match?.color_code ?? 'UNKNOWN';

  return {
    summary: `${name} (vnum ${resolvedVnum}) status is ${alert} / aviation color ${color} (${detail?.obs_fullname ?? match?.obs_fullname ?? 'USGS'}).`,
    volcano_name: name,
    vnum: String(resolvedVnum),
    alert_level: alert,
    color_code: color,
    observatory: (detail?.obs_abbr ?? match?.obs_abbr ?? '').toUpperCase() || null,
    observatory_name: detail?.obs_fullname ?? match?.obs_fullname ?? null,
    region: detail?.region ?? null,
    latitude: detail?.latitude ?? null,
    longitude: detail?.longitude ?? null,
    elevation_meters: detail?.elevation_meters ?? null,
    last_notice_utc: match?.sent_utc ?? null,
    notice_identifier: match?.notice_identifier ?? null,
    notice_url: match?.notice_url ?? null,
  };
}

export async function getRecentVolcanoNotices(
  fetchText: FetchText,
  args: { observatory?: string; alert_level?: string; limit?: number } = {}
) {
  const data = await fetchJson(fetchText, 'getMonitoredVolcanoes', 180);
  const obsFilter = args.observatory?.trim().toLowerCase();
  const alertFilter = args.alert_level?.trim().toUpperCase();
  const limit = clampInt(args.limit, 20, 1, 100);

  const filtered = (Array.isArray(data) ? data : [])
    .filter((v: any) => {
      if (!v?.sent_unixtime) return false;
      if (obsFilter && String(v.obs_abbr ?? '').toLowerCase() !== obsFilter) return false;
      if (alertFilter && String(v.alert_level ?? '').toUpperCase() !== alertFilter) return false;
      return true;
    })
    .sort((a: any, b: any) => Number(b.sent_unixtime) - Number(a.sent_unixtime));

  const notices = filtered.slice(0, limit).map((v: any) => ({
    volcano_name: v.volcano_name,
    vnum: v.vnum,
    observatory: v.obs_abbr?.toUpperCase() ?? null,
    alert_level: v.alert_level,
    color_code: v.color_code,
    notice_type: v.notice_type_cd ?? null,
    sent_utc: v.sent_utc ?? null,
    notice_identifier: v.notice_identifier ?? null,
    notice_url: v.notice_url ?? null,
  }));

  return {
    summary: `Retrieved ${notices.length} most recent USGS HANS volcano notices${obsFilter ? ` from ${obsFilter.toUpperCase()}` : ''}.`,
    count: notices.length,
    notices,
  };
}

export async function checkAviationColorCodes(fetchText: FetchText) {
  const [monitored, cap] = await Promise.all([
    fetchJson(fetchText, 'getMonitoredVolcanoes', 180),
    fetchJson(fetchText, 'getCapElevated', 180).catch(() => []),
  ]);

  const capByVnum = new Map<string, any>();
  if (Array.isArray(cap)) {
    for (const c of cap) {
      if (c?.vnum) capByVnum.set(String(c.vnum), c);
    }
  }

  const counts: Record<string, number> = { RED: 0, ORANGE: 0, YELLOW: 0, GREEN: 0, UNASSIGNED: 0 };
  const activeHazards: Array<Record<string, unknown>> = [];

  for (const v of Array.isArray(monitored) ? monitored : []) {
    if (!v?.vnum) continue;
    const code = String(v.color_code ?? 'UNASSIGNED').toUpperCase();
    counts[code] = (counts[code] ?? 0) + 1;
    if (code === 'RED' || code === 'ORANGE' || code === 'YELLOW') {
      const c = capByVnum.get(String(v.vnum));
      activeHazards.push({
        volcano_name: v.volcano_name,
        vnum: v.vnum,
        color_code: code,
        alert_level: v.alert_level,
        observatory: v.obs_abbr?.toUpperCase() ?? null,
        latitude: c?.latitude ?? null,
        longitude: c?.longitude ?? null,
        elevation_meters: c?.elevation_meters ?? null,
        sent_utc: v.sent_utc ?? null,
        notice_url: v.notice_url ?? null,
      });
    }
  }

  const severityOrder: Record<string, number> = { RED: 3, ORANGE: 2, YELLOW: 1 };
  activeHazards.sort((a, b) => (severityOrder[String(b.color_code)] ?? 0) - (severityOrder[String(a.color_code)] ?? 0));

  const overallAdvisory =
    counts.RED > 0 ? 'CRITICAL_ASH_WARNING' : counts.ORANGE > 0 ? 'ELEVATED_WATCH' : counts.YELLOW > 0 ? 'ADVISORY' : 'NORMAL';

  return {
    summary: `USGS aviation color summary (${overallAdvisory}): ${counts.RED} RED, ${counts.ORANGE} ORANGE, ${counts.YELLOW} YELLOW, ${counts.GREEN} GREEN.`,
    overall_advisory: overallAdvisory,
    counts,
    active_non_green_volcanoes: activeHazards,
  };
}
