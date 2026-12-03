# USGS volcano aviation hazards MCP

Live US volcano alert levels, aviation color codes, monitored observatory catalogs, and recent HANS notices from `volcanoes.usgs.gov` over Model Context Protocol (MCP). Airline dispatchers, volcanic ash advisory analysts, and emergency planners can query official USGS hazard status with zero API keys and zero sign-up. It works right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://usgs-volcano-aviation-hazards-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `get_elevated_volcanoes` | List currently elevated US volcanoes with alert level, aviation color, and CAP metadata |
| `list_monitored_volcanoes` | Filter monitored USGS volcanoes by observatory, color code, alert level, or name |
| `get_volcano_status` | Look up live alert level, aviation color, elevation, and latest notice for one volcano |
| `get_recent_volcano_notices` | Retrieve the newest USGS HANS volcano notices sorted chronologically |
| `check_aviation_color_codes` | Summarize RED, ORANGE, YELLOW, and GREEN counts and active flight-route hazards |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "usgs-volcano-aviation-hazards": {
      "url": "https://usgs-volcano-aviation-hazards-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run this server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream call to `volcanoes.usgs.gov` uses a clear `User-Agent` header (`mcpstamp-usgsvolcano/1.0 (hello@mcpstamp.com)`). Cloudflare edge caching applies strictly to HTTP 2xx answers, so transient upstream errors don't get stuck in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` cleanly down to `2025-11-25`.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.usgs-volcano-aviation-hazards-mcp) with hosted commercial servers and priority endpoints.
