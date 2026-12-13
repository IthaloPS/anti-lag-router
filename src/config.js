import { readFile } from 'node:fs/promises';
import { games } from './games.js';

const DEFAULTS = Object.freeze({
  samples: 5,
  timeoutMs: 1500,
  concurrency: 8,
  weights: { latency: 1, jitter: 1.5, loss: 4 },
});

function positiveInteger(value, field) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${field} deve ser um inteiro positivo`);
  }
  return value;
}

export async function loadConfig(path) {
  const raw = JSON.parse(await readFile(path, 'utf8'));
  const config = {
    ...DEFAULTS,
    ...raw,
    weights: { ...DEFAULTS.weights, ...raw.weights },
  };

  positiveInteger(config.samples, 'samples');
  positiveInteger(config.timeoutMs, 'timeoutMs');
  positiveInteger(config.concurrency, 'concurrency');
  if (!Array.isArray(config.endpoints) || config.endpoints.length === 0) {
    throw new Error('endpoints deve conter ao menos um destino');
  }

  config.endpoints.forEach((endpoint, index) => {
    if (endpoint.game !== undefined && !Object.hasOwn(games, endpoint.game)) {
      throw new Error(`endpoints[${index}].game deve ser arena ou albion`);
    }
    if (!endpoint.name || !endpoint.host) {
      throw new Error(`endpoints[${index}] precisa de name e host`);
    }
    positiveInteger(endpoint.port, `endpoints[${index}].port`);
    if (endpoint.port > 65535) {
      throw new Error(`endpoints[${index}].port deve ser menor ou igual a 65535`);
    }
  });

  for (const [name, value] of Object.entries(config.weights)) {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`weights.${name} deve ser um número não negativo`);
    }
  }
  return config;
}
