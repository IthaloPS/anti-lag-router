import { networkInterfaces } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout } from 'node:timers/promises';

const exec = promisify(execFile);

function endpoint(value, family) {
  const match = /^(.*):(\d+)$/.exec(value ?? '');
  if (!match) return [];
  const ip = match[1].replace(/^\[|\]$/g, '');
  return [ip === '*' ? (family === 'IPv6' ? '::' : '0.0.0.0') : ip, Number(match[2])];
}

export function parseMacSockets(output, addresses) {
  const snapshot = { addresses, tcp: [], udp: [] };
  let pid;
  let file = {};
  for (const line of output.split('\n')) {
    const field = line[0];
    const value = line.slice(1);
    if (field === 'p') pid = Number(value);
    if (field === 'f') file = {};
    if (field === 't') file.family = value;
    if (field === 'P') file.protocol = value.toLowerCase();
    if (field !== 'n' || !pid || !['tcp', 'udp'].includes(file.protocol)) continue;
    const [local, remote] = value.split('->');
    const [LocalAddress, LocalPort] = endpoint(local, file.family);
    const [RemoteAddress, RemotePort] = endpoint(remote, file.family);
    if (LocalPort) snapshot[file.protocol].push({
      LocalAddress, LocalPort, RemoteAddress, RemotePort, OwningProcess: pid,
    });
  }
  return snapshot;
}

export async function sampleMacSockets(onSnapshot, signal) {
  while (!signal.aborted) {
    const { stdout } = await exec('/usr/sbin/lsof', ['-nP', '-i', '-F', 'pftPn'], {
      signal, maxBuffer: 8 * 1024 * 1024,
    }).catch((error) => {
      if (error.code === 1 && !error.stdout && !error.stderr) return { stdout: '' };
      throw error;
    });
    const addresses = Object.values(networkInterfaces()).flat().map(({ address }) => address);
    onSnapshot(parseMacSockets(stdout, addresses));
    await setTimeout(500, undefined, { signal });
  }
}
