import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  checkAviationColorCodes,
  getElevatedVolcanoes,
  getRecentVolcanoNotices,
  getVolcanoStatus,
  InputError,
  listMonitoredVolcanoes,
  REPO,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'usgs-volcano-aviation-hazards',
  metaDescription:
    'Live USGS Volcano Hazards Program HANS API MCP server for elevated volcanoes, monitored US volcanoes, volcano status, recent notices, and aviation color codes.',
  intro:
    'Live USGS HANS volcano alerts, monitored US volcano catalogs, individual volcano telemetry, recent observatory notices, and aviation color code summaries read directly from volcanoes.usgs.gov.',
};

export const TOOL_INFO = [
  {
    name: 'get_elevated_volcanoes',
    blurb: 'List all currently elevated US volcanoes with alert level, aviation color code, coordinates, and CAP severity.',
  },
  {
    name: 'list_monitored_volcanoes',
    blurb: 'Filter monitored USGS volcanoes by observatory, aviation color code, alert level, or volcano name.',
  },
  {
    name: 'get_volcano_status',
    blurb: 'Inspect current alert level, aviation color code, elevation, coordinates, and latest notice for one volcano.',
  },
  {
    name: 'get_recent_volcano_notices',
    blurb: 'Retrieve the most recent USGS HANS volcano notices sorted newest first, optionally filtered by observatory.',
  },
  {
    name: 'check_aviation_color_codes',
    blurb: 'Summarize RED, ORANGE, YELLOW, and GREEN aviation color code counts and active ash hazard volcanoes.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream USGS Volcano HANS API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'get_elevated_volcanoes',
    {
      title: 'Get elevated US volcanoes',
      description: 'Fetch all currently elevated US volcanoes from USGS HANS with aviation color code, alert level, and CAP metadata.',
      inputSchema: {
        observatory: z.string().optional().describe('Optional observatory abbreviation filter (e.g. "avo", "hvo", "cvo", "yvo").'),
      },
      annotations: { title: 'Get elevated US volcanoes', ...RO },
    },
    wrap((a: any) => getElevatedVolcanoes(fetchText, a))
  );

  server.registerTool(
    'list_monitored_volcanoes',
    {
      title: 'List monitored USGS volcanoes',
      description: 'List monitored US volcanoes with optional filters for observatory, aviation color code, alert level, or name query.',
      inputSchema: {
        observatory: z.string().optional().describe('Observatory code (e.g. "avo", "hvo", "cvo", "calvo", "yvo").'),
        color_code: z.enum(['GREEN', 'YELLOW', 'ORANGE', 'RED', 'UNASSIGNED']).optional().describe('Aviation color code filter.'),
        alert_level: z.enum(['NORMAL', 'ADVISORY', 'WATCH', 'WARNING', 'UNASSIGNED']).optional().describe('Volcano alert level filter.'),
        query: z.string().optional().describe('Substring match on volcano name or Smithsonian vnum.'),
        limit: z.number().int().min(1).max(200).optional().describe('Max results to return (1 to 200). Default 50.'),
      },
      annotations: { title: 'List monitored USGS volcanoes', ...RO },
    },
    wrap((a: any) => listMonitoredVolcanoes(fetchText, a))
  );

  server.registerTool(
    'get_volcano_status',
    {
      title: 'Get volcano status',
      description: 'Retrieve live alert level, aviation color code, coordinates, elevation, and latest notice for a specific US volcano.',
      inputSchema: {
        vnum: z.string().optional().describe('Smithsonian volcano number (e.g. "332010" for Kilauea).'),
        volcano_name: z.string().optional().describe('Volcano name to search (e.g. "Kilauea", "Great Sitkin", "Mount St. Helens").'),
      },
      annotations: { title: 'Get volcano status', ...RO },
    },
    wrap((a: any) => getVolcanoStatus(fetchText, a))
  );

  server.registerTool(
    'get_recent_volcano_notices',
    {
      title: 'Get recent USGS volcano notices',
      description: 'List the most recently issued USGS HANS volcano notices sorted newest first.',
      inputSchema: {
        observatory: z.string().optional().describe('Optional observatory code filter (e.g. "avo", "hvo").'),
        alert_level: z.enum(['NORMAL', 'ADVISORY', 'WATCH', 'WARNING', 'UNASSIGNED']).optional().describe('Optional alert level filter.'),
        limit: z.number().int().min(1).max(100).optional().describe('Number of notices to return (1 to 100). Default 20.'),
      },
      annotations: { title: 'Get recent USGS volcano notices', ...RO },
    },
    wrap((a: any) => getRecentVolcanoNotices(fetchText, a))
  );

  server.registerTool(
    'check_aviation_color_codes',
    {
      title: 'Check volcano aviation color codes',
      description: 'Summarize active USGS aviation color code counts (RED, ORANGE, YELLOW, GREEN) and list all non-GREEN flight-route hazards.',
      inputSchema: {},
      annotations: { title: 'Check volcano aviation color codes', ...RO },
    },
    wrap(() => checkAviationColorCodes(fetchText))
  );

  return server;
}
