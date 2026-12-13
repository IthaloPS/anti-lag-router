import test from 'node:test';
import assert from 'node:assert/strict';
import { rankMeasurements, summarizeSamples } from '../src/ranking.js';

test('resume latência, jitter e perda', () => {
  assert.deepEqual(summarizeSamples([
    { ok: true, latencyMs: 10 },
    { ok: true, latencyMs: 20 },
    { ok: false },
  ]), {
    latencyMs: 15,
    jitterMs: 5,
    lossPct: 33.33,
    reachable: true,
  });
});

test('prioriza endpoint estável e alcançável', () => {
  const ranking = rankMeasurements([
    { endpoint: { name: 'instável' }, samples: [{ ok: true, latencyMs: 5 }, { ok: false }] },
    { endpoint: { name: 'estável' }, samples: [{ ok: true, latencyMs: 20 }, { ok: true, latencyMs: 20 }] },
    { endpoint: { name: 'offline' }, samples: [{ ok: false }, { ok: false }] },
  ], { latency: 1, jitter: 1.5, loss: 4 });

  assert.deepEqual(ranking.map((route) => route.name), ['estável', 'instável', 'offline']);
});
