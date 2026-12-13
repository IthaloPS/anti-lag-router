#!/usr/bin/env node
import { loadConfig } from './config.js';
import { measureEndpoints } from './probe.js';
import { rankMeasurements } from './ranking.js';
import { defaultGame, games } from './games.js';

function parseArgs(argv) {
  const args = { config: 'config/routes.example.json', json: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--config') args.config = argv[++index];
    else if (argv[index] === '--game') {
      args.game = argv[++index];
      if (!Object.hasOwn(games, args.game)) throw new Error('Informe --game arena ou albion.');
    }
    else if (argv[index] === '--json') args.json = true;
    else if (argv[index] === '--help' || argv[index] === '-h') args.help = true;
    else throw new Error(`argumento desconhecido: ${argv[index]}`);
  }
  return args;
}

function printHelp() {
  console.log('Uso: npm start -- [--config caminho.json] [--game arena|albion] [--json]');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return printHelp();

  const config = await loadConfig(args.config);
  const selected = args.game ?? defaultGame(config);
  const game = args.game ? games[selected].name : config.game;
  const endpoints = config.endpoints.filter((endpoint) =>
    (endpoint.game ?? defaultGame(config)) === selected && (!endpoint.protocol || endpoint.protocol === 'tcp'));
  if (!endpoints.length) throw new Error('Nenhum endpoint TCP configurado para este jogo.');
  const measurements = await measureEndpoints(endpoints, config);
  const ranking = rankMeasurements(measurements, config.weights);

  if (args.json) {
    console.log(JSON.stringify({ game, ranking }, null, 2));
    return;
  }

  console.log(`\n${game ?? 'Jogo'} — ranking de endpoints\n`);
  console.table(ranking.map((route, index) => ({
    posição: index + 1,
    endpoint: route.name,
    região: route.region ?? '-',
    'latência (ms)': route.latencyMs ?? '-',
    'jitter (ms)': route.jitterMs ?? '-',
    'perda (%)': route.lossPct,
    score: Number.isFinite(route.score) ? route.score : 'indisponível',
  })));
  const best = ranking.find((route) => route.reachable);
  console.log(best ? `Melhor destino observado: ${best.name}` : 'Nenhum destino respondeu.');
}

main().catch((error) => {
  console.error(`Erro: ${error.message}`);
  process.exitCode = 1;
});
