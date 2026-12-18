import { describe, expect, it } from 'vitest';
import { DiscoveryRecords, encodeQuery, guessSubnetGateway, parseResponse, sendPendingQueries } from './discovery';

/** Builds the answer an Android phone's mDNS responder gives to our one-shot query. */
function name(n: string): Buffer {
  return Buffer.concat([...n.split('.').map((p) => Buffer.concat([Buffer.from([Buffer.byteLength(p)]), Buffer.from(p)])), Buffer.from([0])]);
}

function record(owner: string, type: number, data: Buffer): Buffer {
  const head = Buffer.alloc(10);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(0x8001, 2);
  head.writeUInt32BE(120, 4);
  head.writeUInt16BE(data.length, 8);
  return Buffer.concat([name(owner), head, data]);
}

function response(): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x8400, 2);
  header.writeUInt16BE(1, 6); // one answer
  header.writeUInt16BE(3, 10); // three additional
  const instance = 'Pixel 9 Pro._ciel._tcp.local';
  const srv = Buffer.concat([Buffer.from([0, 0, 0, 0, 0xb8, 0x9f]), name('Android-3.local')]);
  const txt = Buffer.concat(['id=abc123', 'v=1'].map((e) => Buffer.concat([Buffer.from([e.length]), Buffer.from(e)])));
  return Buffer.concat([
    header,
    record('_ciel._tcp.local', 12, name(instance)),
    record(instance, 33, srv),
    record(instance, 16, txt),
    record('Android-3.local', 1, Buffer.from([192, 168, 43, 1])),
  ]);
}

describe('mDNS', () => {
  it('guesses a gateway within the actual subnet', () => {
    expect(guessSubnetGateway('172.16.34.5', '255.255.240.0')).toBe('172.16.32.1');
    expect(guessSubnetGateway('192.168.1.130', '255.255.255.128')).toBe('192.168.1.129');
    expect(guessSubnetGateway('10.0.0.2', '255.255.255.254')).toBeNull();
    expect(guessSubnetGateway('10.0.0.2', '255.0.255.0')).toBeNull();
  });
  it('asks for the service by unicast', () => {
    const q = encodeQuery('_ciel._tcp.local');
    expect(q.readUInt16BE(4)).toBe(1);
    expect(q.readUInt16BE(q.length - 2)).toBe(0x8001);
  });

  it('reads a phone out of its answer', () => {
    expect(parseResponse(response(), '10.0.0.9')).toEqual([
      { id: 'abc123', name: 'Pixel 9 Pro', host: '192.168.43.1', port: 0xb89f, via: 'mdns' },
    ]);
  });

  it('ignores queries and junk', () => {
    expect(parseResponse(encodeQuery('_ciel._tcp.local'), '1.2.3.4')).toEqual([]);
    expect(parseResponse(Buffer.from([1, 2, 3]), '1.2.3.4')).toEqual([]);
  });
});

describe('split mDNS responses', () => {
  it('retries missing follow-up records until they arrive', () => {
    const cache = new DiscoveryRecords();
    const header = Buffer.alloc(12);
    header.writeUInt16BE(0x8400, 2);
    header.writeUInt16BE(1, 6);
    const instance = 'Pixel._ciel._tcp.local';
    cache.ingest(Buffer.concat([header, record('_ciel._tcp.local', 12, name(instance))]), '192.168.1.8');
    const sent: string[] = [];
    const send = (query: { name: string; type: number }) => { sent.push(query.name + ':' + query.type); };
    sendPendingQueries(cache, send);
    sendPendingQueries(cache, send);
    expect(sent.filter((q) => q === instance + ':33')).toHaveLength(2);
  });
  it('assembles records arriving in separate packets, in any order', () => {
    const cache = new DiscoveryRecords();
    const instance = 'Pixel._ciel._tcp.local';
    const target = 'phone.local';
    function packet(...records: Buffer[]) {
      const header = Buffer.alloc(12);
      header.writeUInt16BE(0x8400, 2);
      header.writeUInt16BE(records.length, 6);
      return Buffer.concat([header, ...records]);
    }
    cache.ingest(packet(record(target, 1, Buffer.from([192, 168, 1, 8]))), '192.168.1.8');
    cache.ingest(packet(record(instance, 16, Buffer.from([6, ...Buffer.from('id=abc')]))), '192.168.1.8');
    cache.ingest(packet(record('_ciel._tcp.local', 12, name(instance))), '192.168.1.8');
    expect(cache.devices()).toEqual([]);
    expect(cache.queries()).toContainEqual({ name: instance, type: 33 });
    cache.ingest(packet(record(instance, 33, Buffer.concat([Buffer.from([0, 0, 0, 0, 0xb8, 0x9f]), name(target)]))), '192.168.1.8');
    expect(cache.devices()).toEqual([{ id: 'abc', name: 'Pixel', host: '192.168.1.8', port: 0xb89f, via: 'mdns' }]);
    expect(cache.queries()).toEqual([]);
  });
});
