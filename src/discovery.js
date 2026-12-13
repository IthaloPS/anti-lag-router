import { isIP } from 'node:net';

export const packetFields = [
  'ip.src', 'ip.dst', 'ipv6.src', 'ipv6.dst',
  'tcp.srcport', 'tcp.dstport', 'udp.srcport', 'udp.dstport',
];

function normalize(address) {
  const ip = address?.split('%')[0];
  if (isIP(ip) === 6) return new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  return ip;
}

export function matchOutbound(line, snapshot, pid) {
  const [src4, dst4, src6, dst6, tcpSrc, tcpDst, udpSrc, udpDst] = line.split('\t');
  const source = normalize(src4 || src6);
  const host = normalize(dst4 || dst6);
  const family = isIP(source);
  if (!family || isIP(host) !== family || !snapshot.addresses.some((ip) => normalize(ip) === source)) return;

  const protocol = tcpSrc ? 'tcp' : 'udp';
  const localPort = Number(tcpSrc || udpSrc);
  const port = Number(tcpSrc ? tcpDst : udpDst);
  if (!localPort || !port) return;

  const sockets = protocol === 'tcp' ? snapshot.tcp : snapshot.udp;
  const owners = sockets.filter((socket) => {
    const local = normalize(socket.LocalAddress);
    if (socket.LocalPort !== localPort) return false;
    if (protocol === 'tcp') {
      return local === source && normalize(socket.RemoteAddress) === host && socket.RemotePort === port;
    }
    const boundLocally = local === source || local === (family === 4 ? '0.0.0.0' : '::');
    return boundLocally && (!socket.RemotePort
      || (socket.RemotePort === port && normalize(socket.RemoteAddress) === host));
  });
  if (owners.length && owners.every((socket) => socket.OwningProcess === pid)) {
    return { host, port, protocol };
  }
}
