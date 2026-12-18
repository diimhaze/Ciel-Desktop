import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import os from 'node:os';
import { CONNECT_SERVICE } from '@ciel/shared/connect';

/**
 * Finding phones running Ciel on this computer's networks.
 *
 * **mDNS, one-shot.** A query for `_ciel._tcp.local` goes out from an
 * ephemeral port on every IPv4 interface. RFC 6762 §6.7 has a responder answer
 * such a query by unicast, straight back to that port. That matters on
 * Windows twice over: its own mDNS service already holds port 5353, and its
 * firewall drops unsolicited inbound UDP on a "Public" network, which a phone
 * hotspot or a USB tether usually is. A reply to a packet this computer just
 * sent is not unsolicited.
 *
 * **The gateway.** On a phone's hotspot or USB tether the phone *is* the
 * default gateway, and mDNS over those links is the least dependable of all,
 * so the gateway is always a candidate to dial as well.
 *
 * Nothing here trusts what it finds: a candidate is only an address to dial,
 * and who answers is settled by the handshake's keys.
 */

export interface Found {
  /** The phone's Connect id (its TXT `id`); null from a gateway guess until it says hello. */
  id: string | null;
  name: string | null;
  host: string;
  port: number;
  via: 'mdns' | 'gateway' | 'remembered';
}

const MDNS_GROUP = '224.0.0.251';
const MDNS_PORT = 5353;
const SERVICE = `${CONNECT_SERVICE}.local`;

/** Asks every interface at once; what answers within [waitMs]. */
export async function browse(waitMs = 1500): Promise<Found[]> {
  const found = new Map<string, Found>();
  const query = encodeQuery(SERVICE);
  const sockets = ipv4Interfaces().map(
    (address) =>
      new Promise<void>((resolve) => {
        const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        const records = new DiscoveryRecords();
        let retry: ReturnType<typeof setInterval> | undefined;
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          clearInterval(retry);
          for (const entry of records.devices()) {
            const key = entry.id ?? (entry.host + ':' + entry.port);
            found.set(key, entry);
          }
          try {
            socket.close();
          } catch {
            /* closed already */
          }
          resolve();
        };
        socket.on('error', done);
        socket.on('message', (packet, rinfo) => {
          records.ingest(packet, rinfo.address);
        });
        socket.bind(0, address, () => {
          try {
            socket.setMulticastInterface(address);
            socket.setMulticastTTL(255);
            socket.send(query, MDNS_PORT, MDNS_GROUP);
            retry = setInterval(() => {
              sendPendingQueries(records, (pending) => {
                try { socket.send(encodeQuery(pending.name, pending.type), MDNS_PORT, MDNS_GROUP); } catch { /* socket closed */ }
              });
            }, 300);
            // Twice: the first packet on a link that just came up is often lost.
            setTimeout(() => {
              if (!finished) socket.send(query, MDNS_PORT, MDNS_GROUP);
            }, 300);
          } catch {
            return done();
          }
          setTimeout(done, waitMs);
        });
      }),
  );
  await Promise.all(sockets);
  return [...found.values()];
}

/** This computer's IPv4 addresses, the loopback and link-local ones left out. */
export function ipv4Interfaces(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    .map((i) => i.address);
}

/** A short fingerprint of the networks this computer is on, to notice when it moves. */
export const networkSignature = () => ipv4Interfaces().sort().join(',');

/**
 * The default gateways, read off the routing table — the phone, on a hotspot
 * or tether. Falls back to each subnet's `.1`, which is where Android puts
 * itself on most of them.
 */
export async function gateways(): Promise<string[]> {
  const read = await routeTable().catch(() => '');
  const out = new Set<string>();
  for (const match of read.matchAll(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/g)) {
    const ip = match[1]!;
    if (isGatewayCandidate(ip, read)) out.add(ip);
  }
  for (const info of Object.values(os.networkInterfaces()).flat()) {
    if (!info || info.family !== 'IPv4' || info.internal || info.address.startsWith('169.254.')) continue;
    const guess = guessSubnetGateway(info.address, info.netmask);
    if (guess) out.add(guess);
  }
  // Not this computer itself.
  for (const own of ipv4Interfaces()) out.delete(own);
  return [...out].filter((ip) => !ip.startsWith('0.') && !ip.startsWith('255.') && !ip.startsWith('127.'));
}

/** The first usable address in the interface's subnet, when it has host space. */
export function guessSubnetGateway(address: string, netmask: string): string | null {
  const parse = (s: string) => {
    const parts = s.split('.');
    if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return null;
    return parts.reduce((n, p) => ((n << 8) | Number(p)) >>> 0, 0);
  };
  const ip = parse(address), mask = parse(netmask);
  if (ip === null || mask === null || mask === 0) return null;
  const hostMask = (~mask) >>> 0;
  if ((hostMask & (hostMask + 1)) !== 0 || hostMask < 3) return null;
  const network = (ip & mask) >>> 0;
  const candidate = (network + (ip === network + 1 ? 2 : 1)) >>> 0;
  return [24, 16, 8, 0].map((shift) => (candidate >>> shift) & 255).join('.');
}

function routeTable(): Promise<string> {
  const [cmd, args]: [string, string[]] =
    process.platform === 'win32'
      ? ['route', ['print', '-4', '0.0.0.0']]
      : process.platform === 'darwin'
        ? ['netstat', ['-rn', '-f', 'inet']]
        : ['ip', ['-4', 'route', 'show', 'default']];
  return new Promise((resolve, reject) =>
    execFile(cmd, args, { timeout: 3000, windowsHide: true }, (error, stdout) => (error ? reject(error) : resolve(stdout))),
  );
}

/** Only the gateway column of default-route lines, as each platform prints them. */
function isGatewayCandidate(ip: string, table: string): boolean {
  for (const line of table.split(/\r?\n/)) {
    if (!line.includes(ip)) continue;
    const cols = line.trim().split(/\s+/);
    if (process.platform === 'win32' && cols[0] === '0.0.0.0' && cols[1] === '0.0.0.0' && cols[2] === ip) return true;
    if (process.platform === 'darwin' && cols[0] === 'default' && cols[1] === ip) return true;
    if (process.platform === 'linux' && cols[0] === 'default' && cols[1] === 'via' && cols[2] === ip) return true;
  }
  return false;
}

// ---- DNS, the little of it mDNS needs -----------------------------------------------------

const TYPE_A = 1;
const TYPE_PTR = 12;
const TYPE_TXT = 16;
const TYPE_SRV = 33;
/** The QU bit: "answer me by unicast". */
const UNICAST_RESPONSE = 0x8000;

function encodeName(name: string): Buffer {
  const parts = name.split('.').filter(Boolean);
  return Buffer.concat([...parts.map((p) => Buffer.concat([Buffer.from([Buffer.byteLength(p)]), Buffer.from(p)])), Buffer.from([0])]);
}

export function encodeQuery(name: string, type = TYPE_PTR): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(1, 4); // one question
  const tail = Buffer.alloc(4);
  tail.writeUInt16BE(type, 0);
  tail.writeUInt16BE(UNICAST_RESPONSE | 1, 2);
  return Buffer.concat([header, encodeName(name), tail]);
}

function readName(packet: Buffer, offset: number, depth = 0): [string, number] {
  const labels: string[] = [];
  let at = offset;
  let end = -1;
  while (at < packet.length) {
    const len = packet[at]!;
    if (len === 0) {
      at += 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (depth > 10 || at + 1 >= packet.length) throw new Error('bad name');
      const pointer = ((len & 0x3f) << 8) | packet[at + 1]!;
      if (end < 0) end = at + 2;
      const [rest] = readName(packet, pointer, depth + 1);
      if (rest) labels.push(rest);
      at = -1;
      break;
    }
    if (len > 63 || at + 1 + len > packet.length) throw new Error('bad name');
    labels.push(packet.toString('utf8', at + 1, at + 1 + len));
    at += 1 + len;
  }
  return [labels.join('.'), end >= 0 ? end : at];
}

interface ServiceRecord {
  port: number;
  target: string;
  from: string;
}

/** mDNS responders may split PTR, SRV, TXT and address records across packets. */
export class DiscoveryRecords {
  private instances = new Map<string, string>();
  private services = new Map<string, ServiceRecord>();
  private texts = new Map<string, Record<string, string>>();
  private addresses = new Map<string, string>();

  ingest(packet: Buffer, from: string): void {
    try {
      if (packet.length < 12 || (packet.readUInt16BE(2) & 0x8000) === 0) return;
      const counts = [4, 6, 8, 10].map((offset) => packet.readUInt16BE(offset));
      let at = 12;
      for (let q = 0; q < counts[0]!; q++) at = readName(packet, at)[1] + 4;
      const total = counts[1]! + counts[2]! + counts[3]!;
      for (let r = 0; r < total && at < packet.length; r++) {
        const [name, next] = readName(packet, at);
        if (next + 10 > packet.length) return;
        const type = packet.readUInt16BE(next);
        const klass = packet.readUInt16BE(next + 2) & 0x7fff;
        const ttl = packet.readUInt32BE(next + 4);
        const len = packet.readUInt16BE(next + 8);
        const dataAt = next + 10;
        if (dataAt + len > packet.length) return;
        at = dataAt + len;
        if (klass !== 1 || ttl === 0) continue;
        const key = name.toLowerCase();
        if (type === TYPE_PTR && key === SERVICE.toLowerCase()) {
          const instance = readName(packet, dataAt)[0];
          if (instance.toLowerCase().endsWith('.' + SERVICE.toLowerCase())) this.instances.set(instance.toLowerCase(), instance);
        } else if (type === TYPE_SRV && len >= 7) {
          const port = packet.readUInt16BE(dataAt + 4);
          const target = readName(packet, dataAt + 6)[0].toLowerCase();
          if (port && target) this.services.set(key, { port, target, from });
        } else if (type === TYPE_TXT) {
          this.texts.set(key, parseTxt(packet.subarray(dataAt, at)));
        } else if (type === TYPE_A && len === 4) {
          this.addresses.set(key, [...packet.subarray(dataAt, at)].join('.'));
        }
      }
    } catch {
      // Malformed packets do not prevent subsequent responses from being used.
    }
  }

  devices(): Found[] {
    return [...this.instances].flatMap(([key, instance]) => {
      const srv = this.services.get(key);
      if (!srv) return [];
      return [{
        id: this.texts.get(key)?.id ?? null,
        name: instance.slice(0, instance.length - SERVICE.length - 1),
        host: this.addresses.get(srv.target) ?? srv.from,
        port: srv.port,
        via: 'mdns' as const,
      }];
    });
  }

  queries(): { name: string; type: number }[] {
    const queries: { name: string; type: number }[] = [];
    for (const [key, instance] of this.instances) {
      const srv = this.services.get(key);
      if (!srv) queries.push({ name: instance, type: TYPE_SRV });
      if (!this.texts.has(key)) queries.push({ name: instance, type: TYPE_TXT });
      if (srv && !this.addresses.has(srv.target)) queries.push({ name: srv.target, type: TYPE_A });
    }
    return queries;
  }
}

/** Re-ask only for records that have not arrived during this scan. */
export function sendPendingQueries(records: DiscoveryRecords, send: (query: { name: string; type: number }) => void): void {
  for (const query of records.queries()) send(query);
}

export function parseResponse(packet: Buffer, from: string): Found[] {
  const records = new DiscoveryRecords();
  records.ingest(packet, from);
  return records.devices();
}

function parseTxt(data: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let at = 0;
  while (at < data.length) {
    const len = data[at]!;
    const entry = data.toString('utf8', at + 1, at + 1 + len);
    const eq = entry.indexOf('=');
    if (eq > 0) out[entry.slice(0, eq).toLowerCase()] = entry.slice(eq + 1);
    at += 1 + len;
  }
  return out;
}
