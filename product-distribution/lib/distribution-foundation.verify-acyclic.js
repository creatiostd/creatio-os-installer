// Distribution Dependency Graph — Deterministic Acyclicity Check (CREATOR)
// ==========================================================================
// Independent verification (not Codex) that the registry dependency graph
// contains no hidden cycles. Uses DFS; deterministic; no external I/O beyond
// reading the YAML registry (pure when given parsed edges).

const fs = require('fs');
const path = require('path');

function parseRegistryEdges(registryText) {
  const edges = [];
  const idToNode = {};
  // Minimal YAML parser for bundle entries (not full YAML, sufficient for this registry)
  const bundleBlocks = registryText.split(/(?=\n  - id: )/);
  for (const block of bundleBlocks) {
    const idMatch = block.match(/id: ([\w-]+)/);
    const domainMatch = block.match(/domain: ([\w-]+)/);
    if (!idMatch) continue;
    const bundleId = idMatch[1];
    const domain = domainMatch ? domainMatch[1] : null;
    idToNode[bundleId] = { id: bundleId, domain, out: [] };
  }
  for (const block of bundleBlocks) {
    const idMatch = block.match(/id: ([\w-]+)/);
    if (!idMatch) continue;
    const bundleId = idMatch[1];
    const depBlockMatches = block.matchAll(/bundle_id: ([\w-]+)[\s\S]*?domain: ([\w-]+)[\s\S]*?version_constraint: "([^"]+)"/g);
    for (const m of depBlockMatches) {
      const depId = m[1];
      if (idToNode[bundleId] && depId !== bundleId) {
        idToNode[bundleId].out.push(depId);
      }
    }
  }
  return idToNode;
}

function hasCycle(idToNode) {
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = {};
  for (const id in idToNode) color[id] = WHITE;
  function dfs(node) {
    color[node] = GRAY;
    for (const out of (idToNode[node]?.out || [])) {
      if (!(out in idToNode)) continue; // missing dependency — not a cycle, but noted
      if (color[out] === GRAY) return true; // back edge = cycle
      if (color[out] === WHITE) {
        if (dfs(out)) return true;
      }
    }
    color[node] = BLACK;
    return false;
  }
  for (const id in idToNode) {
    if (color[id] === WHITE) {
      if (dfs(id)) return true;
    }
  }
  return false;
}

const registryPath = path.resolve('resources/creatio-core/registries/distribution-registry.yaml');
const content = fs.readFileSync(registryPath, 'utf8');
const edges = parseRegistryEdges(content);
console.log('CREATOR acyclicity check: graph nodes =', Object.keys(edges).join(', '));
console.log('CREATOR acyclicity result: cycle detected?', hasCycle(edges) ? 'YES (FAIL)' : 'NO (PASS)');
console.log('Dependency out-edges:', Object.entries(edges).map(([k,v]) => k + '->' + v.out.join(',') || 'none').join('; '));
