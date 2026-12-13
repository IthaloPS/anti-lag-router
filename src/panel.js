import { createServer } from 'node:http';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { measureEndpoints } from './probe.js';
import { rankMeasurements } from './ranking.js';
import { defaultGame, games } from './games.js';

const { values } = parseArgs({ options: {
  config: { type: 'string', default: 'config/routes.example.json' },
  port: { type: 'string', default: '8787' },
  open: { type: 'boolean' },
} });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Porta inválida.');
let authority;
const exec = promisify(execFile);
const mac = process.platform === 'darwin';
const windows = process.platform === 'win32';
const installed = windows ? join(process.env.ProgramFiles || 'C:\\Program Files', 'Wireshark', 'tshark.exe')
  : '/Applications/Wireshark.app/Contents/MacOS/tshark';
const tshark = existsSync(installed) ? installed : windows ? 'tshark.exe' : 'tshark';

async function listProcesses() {
  if (windows) {
    const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-Process | Sort-Object ProcessName | ForEach-Object { "{0} {1}" -f $_.Id, $_.ProcessName }'],
    { timeout: 10000, windowsHide: true });
    return stdout;
  }
  return (await exec('/bin/ps', ['-axo', 'pid=,comm='])).stdout;
}
const config = await loadConfig(values.config);
const byGame = new Map(Object.entries(games).map(([id, game]) => [
  id, new Map(game.regions.map((region) => [region, []])),
]));
function addEndpoint(endpoint) {
  if (endpoint.protocol && endpoint.protocol !== 'tcp') return;
  const regions = byGame.get(endpoint.game ?? defaultGame(config));
  const region = String(endpoint.region ?? 'Sem região');
  if (!regions.has(region)) regions.set(region, []);
  regions.get(region).push(endpoint);
}
config.endpoints.forEach(addEndpoint);
const assets = new Map(await Promise.all([
  ['/', 'index.html', 'text/html'],
  ['/panel.js', 'panel.js', 'text/javascript'],
  ['/panel.css', 'panel.css', 'text/css'],
].map(async ([path, file, type]) => [
  path, { body: await readFile(new URL(`./panel/${file}`, import.meta.url)), type },
])));

let measuring = false;
let capturing = false;
let saving = false;
const server = createServer(async (request, response) => {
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
    const game = url.searchParams.get('game') ?? defaultGame(config);
    const regions = byGame.get(game);
    if (!regions) return json(400, { error: 'Jogo inválido.' });
    return json(200, { regions: [...regions.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      measurable: [...regions].filter(([, endpoints]) => endpoints.length).map(([region]) => region) });
  }
  if (request.method === 'GET' && url.pathname === '/api/games') {
    return json(200, { games: Object.entries(games).map(([id, { name }]) => ({ id, name })),
      defaultGame: defaultGame(config) });
  }
  if ((mac || windows) && request.method === 'GET' && url.pathname === '/api/capture-options') {
    try {
      const [processes, interfaces] = await Promise.all([
        listProcesses(),
        exec(tshark, ['-D'], { timeout: 10000, windowsHide: true }),
      ]);
      return json(200, {
        processes: processes.trim().split(/\r?\n/).map((line) => /^\s*(\d+)\s+(.+)$/.exec(line))
          .filter(Boolean).map(([, id, name]) => ({ id, name: name.split('/').at(-1) })),
        interfaces: interfaces.stdout.trim().split(/\r?\n/).map((line) => /^(\d+)\.\s+(.+)$/.exec(line))
          .filter(Boolean).map(([, id, name]) => ({ id, name })),
      });
    } catch {
      return json(503, { error: `Confira a instalação do Wireshark e as permissões de captura (${windows ? 'Npcap' : 'ChmodBPF'}).` });
    }
  }
  if (request.method !== 'POST') return json(404, { error: 'Página não encontrada.' });
  if (request.headers.origin !== `http://${authority}`) return json(403, { error: 'Origem inválida.' });
  const game = url.searchParams.get('game') ?? defaultGame(config);
  if (!byGame.has(game)) return json(400, { error: 'Jogo inválido.' });
  if ((mac || windows) && url.pathname === '/api/discover') {
    const pid = url.searchParams.get('pid');
    const iface = url.searchParams.get('interface');
    const seconds = url.searchParams.get('seconds');
    if (![pid, iface, seconds].every((value) => /^\d{1,10}$/.test(value ?? '')) || Number(seconds) < 1 || Number(seconds) > 300) {
      return json(400, { error: 'Selecione processo, interface e duração entre 1 e 300 segundos.' });
    }
    if (capturing) return json(409, { error: 'Já existe uma captura em andamento.' });
    capturing = true;
    try {
      const script = new URL('./discover.js', import.meta.url);
      const { stdout } = await exec(process.execPath, [
        fileURLToPath(script), '--game', game, '--pid', pid, '--interface', iface, '--seconds', seconds,
      ], { maxBuffer: 4 * 1024 * 1024, windowsHide: true });
      return json(200, JSON.parse(stdout));
    } catch (error) {
      return json(500, { error: error.stderr?.trim() || 'Falha ao executar a captura.' });
    } finally {
      capturing = false;
    }
  }
  if (url.pathname === '/api/endpoint') {
    if (!values.open && values.config === 'config/routes.example.json') {
      return json(400, { error: 'Abra o aplicativo ou inicie o painel com uma configuração local editável.' });
    }
    const host = url.searchParams.get('host');
    const port = Number(url.searchParams.get('port'));
    const region = url.searchParams.get('region')?.trim();
    if (!isIP(host ?? '') || !Number.isInteger(port) || port < 1 || port > 65535 || !region || region.length > 80) {
      return json(400, { error: 'Informe IP, porta TCP e região válidos.' });
    }
    if (saving) return json(409, { error: 'Já existe um endpoint sendo salvo.' });
    if (config.endpoints.some((entry) => (entry.game ?? defaultGame(config)) === game
      && entry.host === host && entry.port === port && entry.region === region
      && (!entry.protocol || entry.protocol === 'tcp'))) return json(200, { region });
    const endpoint = { name: isIP(host) === 6 ? `[${host}]:${port}` : `${host}:${port}`, host, port, region, game, protocol: 'tcp' };
    saving = true;
    try {
      const endpoints = [...config.endpoints, endpoint];
      const temporary = `${values.config}.${process.pid}.tmp`;
      await writeFile(temporary, JSON.stringify({ ...config, endpoints }, null, 2) + '\n', { mode: 0o600 });
      await rename(temporary, values.config);
      config.endpoints.push(endpoint);
      addEndpoint(endpoint);
      return json(200, { region });
    } catch {
      return json(500, { error: 'Não foi possível salvar a configuração.' });
    } finally {
      saving = false;
    }
  }
  if (url.pathname !== '/api/measure') return json(404, { error: 'Página não encontrada.' });
  const regions = byGame.get(url.searchParams.get('game') ?? defaultGame(config));
  const endpoints = regions?.get(url.searchParams.get('region'));
  if (!endpoints?.length) return json(400, { error: 'Jogo ou região sem endpoints TCP configurados.' });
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
});
server.listen(port, '127.0.0.1', () => {
  authority = `127.0.0.1:${server.address().port}`;
  const url = `http://${authority}`;
  console.log(`Painel disponível em ${url}`);
  if (values.open && mac) execFile('/usr/bin/open', [url]);
  if (values.open && windows) execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true });
});
