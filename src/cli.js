#!/usr/bin/env node
import { loadConfig } from './config.js';
import { measureEndpoints } from './probe.js';
import { rankMeasurements } from './ranking.js';

function parseArgs(argv) {
  const args = { config: 'config/routes.example.json', json: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--config') args.config = argv[++index];
    else if (argv[index] === '--json') args.json = true;
    else if (argv[index] === '--help' || argv[index] === '-h') args.help = true;
    else throw new Error(`argumento desconhecido: ${argv[index]}`);
  }
  return args;
}

function printHelp() {
  console.log('Uso: npm start -- [--config caminho.json] [--json]');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return printHelp();

  const config = await loadConfig(args.config);
  const measurements = await measureEndpoints(config.endpoints, config);
  const ranking = rankMeasurements(measurements, config.weights);

  if (args.json) {
    console.log(JSON.stringify({ game: config.game, ranking }, null, 2));
    return;
  }

  console.log(`\n${config.game ?? 'Jogo'} — ranking de endpoints\n`);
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
