# btc-pathfinder

Public tool to discover the shortest transaction path between two Bitcoin addresses using Blockchair data, a Cloudflare Worker, and KV caching. The project includes a premium, light-mode frontend and a serverless Worker that performs a bounded breadth-first search (BFS) across address neighbors.

## How it works

1. **Frontend (Cloudflare Pages)**: Users enter a start and target address. The UI streams progress updates and displays the discovered path.
2. **Worker (Cloudflare Workers)**: Receives `from`/`to` query parameters at `/api/path`, validates addresses, and runs a bounded BFS (depth 4, max 1,500 expansions per layer).
3. **Neighbor discovery**: For each address, the Worker loads cached neighbors from KV or fetches them from Blockchair transaction data, then writes them back to KV for reuse.
4. **Response**: Returns JSON containing `progress` logs and the shortest `path` array (or `null` if none found within bounds).

## BFS overview

- Starts at the origin address and explores neighbors breadth-first up to four layers deep.
- Each layer caps at 1,500 expansions to keep requests predictable.
- Neighbors are collected from transaction inputs/outputs, skipping self-loops.
- Progress messages track layer expansion, neighbor counts, cache hits, and early exits when the target is reached.

## Cloudflare Worker + KV

- `KV_GRAPH` stores serialized neighbor lists with a 6-hour TTL to reduce Blockchair API calls.
- The Worker endpoint is exposed at `/api/path` and responds with streaming-friendly progress arrays and a final path.

## Deploy

### Cloudflare Pages (frontend)
1. Upload the `frontend` directory as your Pages project root.
2. Enable the production branch that contains this repository.

### Cloudflare Worker (backend)
1. Ensure you have the Wrangler CLI installed and authenticated: `npm create cloudflare@latest` or `npm i -g wrangler`.
2. Create a KV namespace: `wrangler kv:namespace create KV_GRAPH` and note the ID.
3. Update `wrangler.toml` with your zone and the generated namespace ID.
4. Deploy the worker: `wrangler deploy`.

### Local preview

```bash
wrangler dev
```

This starts the Worker at a local preview URL (Pages content can be served separately via any static server).

### Free-tier notes

- Blockchair API usage is subject to rate limits; the Worker caches aggressively to stay within free quotas.
- KV free tier should suffice for lightweight usage; adjust TTLs or depth limits if your workload grows.

## API

```
GET /api/path?from=<start>&to=<target>
```

Response:

```json
{
  "progress": ["Starting BFS from ...", "Expanding layer 1..."],
  "path": ["<start>", "<hop>", "<target>"]
}
```

If no path is found within the bounds, `path` is `null`.

## Frontend usage

- Open `frontend/index.html` (via Pages or a static server).
- Enter both addresses and click **CONNECT**.
- Watch live progress logs; when a path is discovered, each hop is listed with soft highlighting.
