export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (!url.pathname.startsWith('/api/path')) {
      return new Response('Not Found', { status: 404, headers: corsHeaders() });
    }

    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');

    if (!from || !to || !isValidAddress(from) || !isValidAddress(to)) {
      return json({ progress: ['Invalid address parameters.'], path: null }, 400);
    }

    const progress = [`Starting BFS from ${from} to ${to}`];

    try {
      const path = await boundedBfs(from, to, env, progress);
      progress.push(path ? 'Path discovery complete.' : 'No path within search bounds.');
      return json({ progress, path });
    } catch (error) {
      progress.push(`Error: ${error.message}`);
      return json({ progress, path: null }, 500);
    }
  },
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
  });
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function isValidAddress(address) {
  const bech32 = /^bc1[ac-hj-np-z02-9]{11,71}$/;
  const base58 = /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/;
  return bech32.test(address) || base58.test(address);
}

async function fetchNeighbors(address, env, progress) {
  const cached = await env.KV_GRAPH.get(address, { type: 'json' });
  if (cached) {
    progress.push(`Loaded ${cached.length} cached neighbors for ${address}`);
    return cached;
  }

  progress.push(`Fetching neighbors for ${address} from Blockchair`);
  const endpoint = `https://api.blockchair.com/bitcoin/dashboards/address/${address}`;
  const response = await fetch(endpoint);
  if (!response.ok) {
    throw new Error(`Blockchair request failed (${response.status})`);
  }
  const payload = await response.json();
  const data = payload?.data?.[address];
  const txs = data?.transactions || [];
  const neighbors = new Set();

  for (const txid of txs) {
    const txEndpoint = `https://api.blockchair.com/bitcoin/raw/transaction/${txid}`;
    const txResp = await fetch(txEndpoint);
    if (!txResp.ok) continue;
    const txData = await txResp.json();
    const outputs = txData?.data?.[txid]?.decoded_raw_transaction?.vout || [];
    const inputs = txData?.data?.[txid]?.decoded_raw_transaction?.vin || [];

    for (const out of outputs) {
      const addr = out?.scriptpubkey_address;
      if (addr && addr !== address) neighbors.add(addr);
    }
    for (const input of inputs) {
      const addr = input?.prevout?.scriptpubkey_address;
      if (addr && addr !== address) neighbors.add(addr);
    }
  }

  const neighborList = Array.from(neighbors);
  await env.KV_GRAPH.put(address, JSON.stringify(neighborList), { expirationTtl: 60 * 60 * 6 });
  progress.push(`Cached ${neighborList.length} neighbors for ${address}`);
  return neighborList;
}

async function boundedBfs(start, target, env, progress) {
  if (start === target) return [start];

  const maxDepth = 4;
  const maxExpansionsPerLayer = 1500;
  const queue = [[start]];
  const visited = new Set([start]);

  for (let depth = 0; depth < maxDepth; depth++) {
    const layerSize = queue.length;
    progress.push(`Expanding layer ${depth + 1} with ${layerSize} path(s) in queue`);
    let expansions = 0;

    for (let i = 0; i < layerSize; i++) {
      const path = queue.shift();
      const current = path[path.length - 1];

      const neighbors = await fetchNeighbors(current, env, progress);
      progress.push(`Found ${neighbors.length} neighbors for ${current}`);

      for (const neighbor of neighbors) {
        if (visited.has(neighbor)) continue;
        expansions++;
        const newPath = [...path, neighbor];
        if (neighbor === target) {
          progress.push(`Reached target ${target}`);
          return newPath;
        }
        visited.add(neighbor);
        queue.push(newPath);
        progress.push(`Checking address ${neighbor}`);
        if (expansions >= maxExpansionsPerLayer) {
          progress.push(`Reached expansion cap (${maxExpansionsPerLayer}) for layer ${depth + 1}`);
          break;
        }
      }
      if (expansions >= maxExpansionsPerLayer) break;
    }
  }

  return null;
}
