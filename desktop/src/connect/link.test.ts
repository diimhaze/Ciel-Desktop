import { afterEach, describe, expect, it, vi } from 'vitest';
import { Channel, agree, generateKeyPair, nonce, pairingCode, pairingKey, sessionKeys, transcript } from './crypto';
import { greet, Link, type Own } from './link';
import type { SessionMessage } from '@ciel/shared/connect';

const own: Own = { id: 'desktop-1', name: 'Desktop', platform: 'windows', form: 'laptop', app: '2.0.1' };

/** A listener using the Android handshake ordering and reversed channel keys. */
class PhoneSocket extends EventTarget {
  static key: Buffer | null = null;
  static code: string | null = null;
  static received: SessionMessage[] = [];
  binaryType = 'arraybuffer';
  private serverNonce = nonce();
  private clientNonce = Buffer.alloc(0);
  private clientId = '';
  private channel: Channel | null = null;

  constructor(_url: string) {
    super();
    queueMicrotask(() => this.dispatchEvent(new Event('open')));
  }

  private deliver(data: string | Buffer) {
    queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', {
      data: typeof data === 'string' ? data : Uint8Array.from(data).buffer,
    })));
  }

  send(data: string | Uint8Array) {
    if (typeof data === 'string') {
      const message = JSON.parse(data) as { t: string; id: string; nonce: string; pub: string };
      if (message.t === 'hello') {
        this.clientId = message.id;
        this.clientNonce = Buffer.from(message.nonce, 'base64');
        this.deliver(JSON.stringify({
          t: 'hello', v: 1, id: 'phone-1', name: 'Phone', platform: 'android', form: 'phone',
          app: '2.0.0', nonce: this.serverNonce.toString('base64'), known: !!PhoneSocket.key,
        }));
      } else if (message.t === 'pair') {
        const mine = generateKeyPair();
        const theirs = Buffer.from(message.pub, 'base64');
        const shared = agree(mine.ecdh, theirs);
        const script = transcript(this.clientId, 'phone-1', this.clientNonce, this.serverNonce, theirs, mine.pub);
        PhoneSocket.code = pairingCode(shared, script);
        PhoneSocket.key = pairingKey(shared, script);
        const [c2s, s2c] = sessionKeys(PhoneSocket.key, this.clientNonce, this.serverNonce);
        this.channel = new Channel(s2c, c2s);
        this.deliver(JSON.stringify({ t: 'pair', pub: mine.pub.toString('base64') }));
        this.deliver(this.channel.seal(Buffer.from(JSON.stringify({ t: 'ready' }))));
      }
      return;
    }
    if (!this.channel && PhoneSocket.key) {
      const [c2s, s2c] = sessionKeys(PhoneSocket.key, this.clientNonce, this.serverNonce);
      this.channel = new Channel(s2c, c2s);
      const ready = this.channel.open(Buffer.from(data));
      if (!ready) {
        this.deliver(JSON.stringify({ t: 'error', code: 'unpaired' }));
        return;
      }
      this.deliver(this.channel.seal(Buffer.from(JSON.stringify({ t: 'ready' }))));
      return;
    }
    const plain = this.channel?.open(Buffer.from(data));
    if (!plain) return;
    const message = JSON.parse(plain.toString()) as SessionMessage;
    PhoneSocket.received.push(message);
    if (message.t === 'control') {
      this.deliver(this.channel!.seal(Buffer.from(JSON.stringify({ t: 'pong', at: 42 }))));
    }
  }

  close() {
    this.dispatchEvent(new Event('close'));
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  PhoneSocket.key = null;
  PhoneSocket.code = null;
  PhoneSocket.received = [];
});

describe('Connect with an Android-style listener', () => {
  it('rejects an opening socket immediately when it closes before opening', async () => {
    class ClosedSocket extends EventTarget {
      constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('close'))); }
      close() {}
    }
    vi.stubGlobal('WebSocket', ClosedSocket);
    await expect(greet('127.0.0.1', 47231, own, 100)).rejects.toMatchObject({ code: 'closed' });
  });
  it('closes the socket when an authenticated ready frame contains invalid JSON', async () => {
    const key = Buffer.alloc(32, 1);
    const clientNonce = nonce();
    const serverNonce = nonce();
    const [c2s, s2c] = sessionKeys(key, clientNonce, serverNonce);
    const peer = new Channel(s2c, c2s);
    const close = vi.fn();
    const greeting = {
      hello: { known: true }, clientNonce, serverNonce,
      socket: { close, ws: { send: vi.fn() }, next: async () => ({ bytes: peer.seal(Buffer.from('{')) }) },
    };
    await expect(Link.resume(greeting as never, key, own, () => {})).rejects.toMatchObject({ code: 'protocol' });
    expect(close).toHaveBeenCalled();
  });
  it('rejects malformed hello fields before using the nonce', async () => {
    class InvalidSocket extends EventTarget {
      constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))); }
      send() {
        queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', {
          data: JSON.stringify({ t: 'hello', v: 1, id: 'phone', name: 'Phone', nonce: '!!!' }),
        })));
      }
      close() {}
    }
    vi.stubGlobal('WebSocket', InvalidSocket);
    await expect(greet('127.0.0.1', 47231, own)).rejects.toMatchObject({ code: 'protocol' });
  });
  it('pairs, exchanges sealed messages and resumes with the saved key', async () => {
    vi.stubGlobal('WebSocket', PhoneSocket);
    let code = '';
    let key: Buffer = Buffer.alloc(0);
    const messages: SessionMessage[] = [];
    const greeting = await greet('192.168.1.2', 47231, own);
    const link = await Link.pair(greeting, own, (c) => { code = c; }, (k) => { key = k; }, (m) => messages.push(m));
    expect(code).toMatch(/^\d{6}$/);
    expect(code).toBe(PhoneSocket.code);
    expect(key.equals(PhoneSocket.key!)).toBe(true);
    expect(link.send({ t: 'control', action: 'pause' })).toBe(true);
    await Promise.resolve();
    expect(PhoneSocket.received).toContainEqual({ t: 'control', action: 'pause' });
    expect(messages).toContainEqual({ t: 'pong', at: 42 });
    link.close();
    const resumed = await Link.resume(await greet('192.168.1.2', 47231, own), key, own, () => {});
    expect(resumed.send({ t: 'control', action: 'play' })).toBe(true);
    resumed.close();
  });

  it('rejects a stale pairing key', async () => {
    vi.stubGlobal('WebSocket', PhoneSocket);
    PhoneSocket.key = Buffer.alloc(32, 1);
    const greeting = await greet('192.168.1.2', 47231, own);
    await expect(Link.resume(greeting, Buffer.alloc(32, 2), own, () => {})).rejects.toMatchObject({ code: 'unpaired' });
  });
});
