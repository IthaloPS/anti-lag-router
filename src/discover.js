import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { matchOutbound, packetFields } from './discovery.js';
import { sampleMacSockets } from './mac-sockets.js';
import { games } from './games.js';

const socketSampler = `
$ErrorActionPreference = 'Stop'
while ($true) {
  $addresses = @(Get-NetIPAddress | Select-Object -ExpandProperty IPAddress)
  $tcp = @(Get-NetTCPConnection | Select-Object LocalAddress,LocalPort,RemoteAddress,RemotePort,OwningProcess)
  $udp = @(Get-NetUDPEndpoint | Select-Object LocalAddress,LocalPort,OwningProcess)
  @{addresses=$addresses;tcp=$tcp;udp=$udp} | ConvertTo-Json -Compress -Depth 3
  Start-Sleep -Milliseconds 500
}
`;

function positive(value) {
  return /^\d+$/.test(value ?? '') && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

function completion(child, name) {
  return new Promise((resolve, reject) => {
    child.once('error', (error) => reject(new Error(`${name}: ${error.message}`)));
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`${name} encerrou com código ${code}`)));
  });
}

async function main() {
  const { values } = parseArgs({ options: {
    pid: { type: 'string' },
    game: { type: 'string' },
    interface: { type: 'string' },
    seconds: { type: 'string', default: '120' },
    tshark: { type: 'string' },
    help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('npm run discover -- --pid PID --interface NUM [--game arena|albion] [--seconds 120] [--tshark CAMINHO]');
    return;
  }
  if (values.game !== undefined && !Object.hasOwn(games, values.game)) throw new Error('Informe --game arena ou albion.');
  const mac = process.platform === 'darwin';
  if (!mac && process.platform !== 'win32') throw new Error('A descoberta está disponível no Windows e no macOS.');
  if (![values.pid, values.interface, values.seconds].every(positive) || Number(values.seconds) > 3600) {
    throw new Error('Informe --pid e --interface numéricos e --seconds entre 1 e 3600.');
  }
  const installed = mac ? '/Applications/Wireshark.app/Contents/MacOS/tshark'
    : join(process.env.ProgramFiles || 'C:\\Program Files', 'Wireshark', 'tshark.exe');
  const tshark = values.tshark ?? (existsSync(installed) ? installed : mac ? 'tshark' : 'tshark.exe');
  const abort = new AbortController();
  const sampler = mac ? null : spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', socketSampler], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let snapshot;
  let updatedAt;
  let ready;
  const initialized = new Promise((resolve) => { ready = resolve; });
  const update = (value) => {
    snapshot = value;
    updatedAt = Date.now();
    ready();
  };
  const samplerDone = mac ? sampleMacSockets(update, abort.signal) : completion(sampler, 'PowerShell');
  if (sampler) {
    createInterface({ input: sampler.stdout, crlfDelay: Infinity }).on('line', (line) => {
      try {
        update(JSON.parse(line));
      } catch {
        snapshot = undefined;
      }
    });
  }
  let capture;
  let startupTimer;
  try {
    await Promise.race([
      initialized, samplerDone,
      new Promise((_, reject) => {
        startupTimer = setTimeout(() => reject(new Error('Tempo esgotado ao consultar os sockets.')), 15000);
      }),
    ]);
    clearTimeout(startupTimer);
    const endpoints = new Map();
    capture = spawn(tshark, [
      '-i', values.interface, '-p', '-n', '-l', '-s', '128',
      '-f', '(ip or ip6) and (tcp or udp)', '-a', `duration:${values.seconds}`,
      '-T', 'fields', '-E', 'occurrence=f',
      ...packetFields.flatMap((field) => ['-e', field]),
    ], { stdio: ['ignore', 'pipe', 'inherit'] });
    const captureDone = completion(capture, 'TShark');
    const packets = createInterface({ input: capture.stdout, crlfDelay: Infinity });
    packets.on('line', (line) => {
      if (!snapshot || Date.now() - updatedAt > 3000) return;
      const endpoint = matchOutbound(line, snapshot, Number(values.pid));
      if (!endpoint) return;
      const key = JSON.stringify(endpoint);
      if (!endpoints.has(key)) endpoints.set(key, { ...endpoint, packets: 0 });
      endpoints.get(key).packets += 1;
    });
    await Promise.race([captureDone, samplerDone.then(() => {
      throw new Error('O coletor de sockets encerrou antes da captura.');
    })]);
    console.log(JSON.stringify({
      game: values.game,
      pid: Number(values.pid),
      endpoints: [...endpoints.values()].sort((a, b) => b.packets - a.packets),
    }, null, 2));
  } finally {
    clearTimeout(startupTimer);
    capture?.kill();
    sampler?.kill();
    abort.abort();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
