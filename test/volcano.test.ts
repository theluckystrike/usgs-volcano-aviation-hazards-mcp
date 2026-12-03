import { describe, expect, it } from 'vitest';
import {
  checkAviationColorCodes,
  getElevatedVolcanoes,
  getRecentVolcanoNotices,
  getVolcanoStatus,
  InputError,
  listMonitoredVolcanoes,
} from '../src/core.js';
import worker, { normalizeProtocolVersion } from '../src/worker.js';
import type { FetchText } from '../src/types.js';

const mockElevated = [
  {
    obs_fullname: 'Alaska Volcano Observatory',
    obs_abbr: 'avo',
    volcano_name: 'Great Sitkin',
    vnum: '311120',
    notice_type_cd: 'WU',
    notice_identifier: 'DOI-USGS-AVO-2026-11-27',
    sent_utc: '2026-11-27 19:02:58',
    sent_unixtime: 1795806178,
    color_code: 'ORANGE',
    alert_level: 'WATCH',
    notice_url: 'https://volcanoes.usgs.gov/hans-public/notice/1',
  },
];

const mockCap = [
  {
    vnum: '311120',
    latitude: 52.0765,
    longitude: -176.1109,
    elevation_meters: 1740,
    cap_severity: 'Minor',
    cap_urgency: 'Expected',
  },
];

const mockMonitored = [
  ...mockElevated,
  {
    obs_fullname: 'Hawaiian Volcano Observatory',
    obs_abbr: 'hvo',
    volcano_name: 'Kilauea',
    vnum: '332010',
    notice_type_cd: 'DU',
    notice_identifier: 'DOI-USGS-HVO-2026-12-02',
    sent_utc: '2026-12-02 20:29:27',
    sent_unixtime: 1796243367,
    color_code: 'YELLOW',
    alert_level: 'ADVISORY',
    notice_url: 'https://volcanoes.usgs.gov/hans-public/notice/2',
  },
  {
    obs_fullname: 'Alaska Volcano Observatory',
    obs_abbr: 'avo',
    volcano_name: 'Akutan',
    vnum: '311320',
    notice_type_cd: 'IS',
    notice_identifier: 'DOI-USGS-AVO-2019-09-04',
    sent_utc: '2019-09-06 18:29:39',
    sent_unixtime: 1567794579,
    color_code: 'GREEN',
    alert_level: 'NORMAL',
    notice_url: 'https://volcanoes.usgs.gov/hans-public/notice/3',
  },
];

const mockDetail = {
  volcano_name: 'Kilauea',
  vnum: '332010',
  obs_abbr: 'hvo',
  obs_fullname: 'Hawaiian Volcano Observatory',
  region: 'Hawaii',
  latitude: 19.421,
  longitude: -155.287,
  elevation_meters: 1247,
};

const mockFetch: FetchText = async (url) => {
  if (url.includes('getElevatedVolcanoes')) return JSON.stringify(mockElevated);
  if (url.includes('getCapElevated')) return JSON.stringify(mockCap);
  if (url.includes('getMonitoredVolcanoes')) return JSON.stringify(mockMonitored);
  if (url.includes('getVolcano/332010')) return JSON.stringify(mockDetail);
  throw new Error('Unexpected URL');
};

describe('usgs-volcano-aviation-hazards-mcp core and worker', () => {
  it('returns elevated volcanoes enriched with CAP coordinates', async () => {
    const res = await getElevatedVolcanoes(mockFetch);
    expect(res.count).toBe(1);
    expect(res.volcanoes[0].latitude).toBe(52.0765);
    expect(res.volcanoes[0].color_code).toBe('ORANGE');
  });

  it('filters monitored volcanoes by observatory and color code', async () => {
    const res = await listMonitoredVolcanoes(mockFetch, { observatory: 'avo', color_code: 'GREEN' });
    expect(res.total_matched).toBe(1);
    expect(res.volcanoes[0].volcano_name).toBe('Akutan');
  });

  it('gets volcano status by volcano_name or vnum', async () => {
    const res = await getVolcanoStatus(mockFetch, { volcano_name: 'kilauea' });
    expect(res.vnum).toBe('332010');
    expect(res.elevation_meters).toBe(1247);
    expect(res.color_code).toBe('YELLOW');
  });

  it('throws InputError when neither vnum nor volcano_name is given', async () => {
    await expect(getVolcanoStatus(mockFetch, {})).rejects.toBeInstanceOf(InputError);
  });

  it('returns recent notices sorted newest first', async () => {
    const res = await getRecentVolcanoNotices(mockFetch, { limit: 2 });
    expect(res.count).toBe(2);
    expect(res.notices[0].volcano_name).toBe('Kilauea');
    expect(res.notices[1].volcano_name).toBe('Great Sitkin');
  });

  it('summarizes aviation color codes and sorts active hazards by severity', async () => {
    const res = await checkAviationColorCodes(mockFetch);
    expect(res.overall_advisory).toBe('ELEVATED_WATCH');
    expect(res.counts.ORANGE).toBe(1);
    expect(res.counts.YELLOW).toBe(1);
    expect(res.counts.GREEN).toBe(1);
    expect(res.active_non_green_volcanoes[0].color_code).toBe('ORANGE');
  });

  it('normalizes future MCP protocol version 2026-07-28 down to SDK latest', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    expect(normalizeProtocolVersion(req).headers.get('mcp-protocol-version')).not.toBe('2026-07-28');
  });

  it('serves /health with ok:true', async () => {
    const res = await worker.fetch(new Request('https://example.com/health'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.ok).toBe(true);
    expect(body.name).toBe('usgs-volcano-aviation-hazards-mcp');
  });

  it('returns 405 on GET /mcp and 204 on OPTIONS /mcp', async () => {
    expect((await worker.fetch(new Request('https://example.com/mcp', { method: 'GET' }))).status).toBe(405);
    expect((await worker.fetch(new Request('https://example.com/mcp', { method: 'OPTIONS' }))).status).toBe(204);
  });

  it('handles MCP initialize and tools/list over Streamable HTTP', async () => {
    const initRes = await worker.fetch(
      new Request('https://example.com/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2026-07-28', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
        }),
      })
    );
    expect(initRes.status).toBe(200);
    const listRes = await worker.fetch(
      new Request('https://example.com/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
      })
    );
    expect(listRes.status).toBe(200);
    const json = (await listRes.json()) as any;
    expect(json.result.tools).toHaveLength(5);
    expect(json.result.tools.every((t: any) => t.annotations?.readOnlyHint === true)).toBe(true);
  });
});
