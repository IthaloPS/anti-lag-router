import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadConfig } from './config.js';
import { measureEndpoints } from './probe.js';
import { rankMeasurements } from './ranking.js';

const { values } = parseArgs({ options: {
  config: { type: 'string', default: 'config/routes.example.json' },
  port: { type: 'string', default: '8787' },
} });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta inválida.');
const authority = `127.0.0.1:${port}`;
const config = await loadConfig(values.config);
const regions = new Map();
for (const endpoint of config.endpoints) {
  if (endpoint.protocol && endpoint.protocol !== 'tcp') continue;
  const region = String(endpoint.region ?? 'Sem região');
  if (!regions.has(region)) regions.set(region, []);
  regions.get(region).push(endpoint);
}
const assets = new Map(await Promise.all([
  ['/', 'index.html', 'text/html'],
  ['/panel.js', 'panel.js', 'text/javascript'],
  ['/panel.css', 'panel.css', 'text/css'],
].map(async ([path, file, type]) => [
  path, { body: await readFile(new URL(`./panel/${file}`, import.meta.url)), type },
])));

let measuring = false;
createServer(async (request, response) => {
  const json = (status, value) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(value));
  };
  if (request.headers.host !== authority) return json(403, { error: 'Acesse pelo endereço local do painel.' });
  const url = new URL(request.url, `http://${authority}`);
  const asset = assets.get(url.pathname);
  if (request.method === 'GET' && asset) {
    response.writeHead(200, {
      'Content-Type': `${asset.type}; charset=utf-8`,
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      'Cache-Control': 'no-store',
    });
    return response.end(asset.body);
  }
  if (request.method === 'GET' && url.pathname === '/api/regions') {
    return json(200, { regions: [...regions.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR')) });
  }
  if (request.method !== 'POST' || url.pathname !== '/api/measure') return json(404, { error: 'Página não encontrada.' });
  if (request.headers.origin !== `http://${authority}`) return json(403, { error: 'Origem inválida.' });
  const endpoints = regions.get(url.searchParams.get('region'));
  if (!endpoints) return json(400, { error: 'Região inválida.' });
  if (measuring) return json(409, { error: 'Já existe uma medição em andamento.' });
  measuring = true;
  try {
    const measurements = await measureEndpoints(endpoints, config);
    return json(200, { ranking: rankMeasurements(measurements, config.weights) });
  } catch (error) {
    console.error(error.message);
    return json(500, { error: 'Falha ao medir os endpoints.' });
  } finally {
    measuring = false;
  }
}).listen(port, '127.0.0.1', () => console.log(`Painel disponível em http://${authority}`));
