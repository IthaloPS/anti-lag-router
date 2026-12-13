import test from 'node:test';
import assert from 'node:assert/strict';
import { matchOutbound } from '../src/discovery.js';
import { parseMacSockets } from '../src/mac-sockets.js';

test('macOS preserva o destino de um socket UDP conectado', () => {
  const snapshot = parseMacSockets(
    'p42\nf3\ntIPv6\nPUDP\nn[2001:db8::1]:51000->[2001:db8::2]:7000\n',
    ['2001:db8::1'],
  );
  const fields = ['', '', '2001:db8::1', '2001:db8::2', '', '', '51000', '7000'];
  assert.deepEqual(matchOutbound(fields.join('\t'), snapshot, 42), {
    host: '2001:db8::2', port: 7000, protocol: 'udp',
  });
  fields[7] = '7001';
  assert.equal(matchOutbound(fields.join('\t'), snapshot, 42), undefined);
});

test('atribui UDP ao jogo e descarta portas compartilhadas', () => {
  const socket = { LocalAddress: '0.0.0.0', LocalPort: 51000, OwningProcess: 42 };
  const snapshot = { addresses: ['192.168.1.2'], udp: [socket] };
  const line = ['192.168.1.2', '203.0.113.7', '', '', '', '', '51000', '7000'].join('\t');
  assert.deepEqual(matchOutbound(line, snapshot, 42), { host: '203.0.113.7', port: 7000, protocol: 'udp' });
  snapshot.udp.push({ ...socket, OwningProcess: 43 });
  assert.equal(matchOutbound(line, snapshot, 42), undefined);
});

test('atribui TCP IPv6 pelo par local e remoto completo', () => {
  const socket = {
    LocalAddress: '2001:db8::1', LocalPort: 51000,
    RemoteAddress: '2001:db8::2', RemotePort: 443, OwningProcess: 42,
  };
  const snapshot = { addresses: [socket.LocalAddress], tcp: [socket] };
  const line = ['', '', '2001:db8::1', '2001:db8:0::2', '51000', '443', '', ''].join('\t');
  assert.deepEqual(matchOutbound(line, snapshot, 42), { host: '2001:db8::2', port: 443, protocol: 'tcp' });
  assert.equal(matchOutbound(line.replace('443', '444'), snapshot, 42), undefined);
});
