import { app, powerMonitor, safeStorage } from 'electron';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import {
  CONNECT_DEFAULT_PORT,
  type ConnectDevice,
  type ConnectEvent,
  type ConnectPairing,
  type ConnectSnapshot,
  type DeviceForm,
  type SessionMessage,
  type State,
} from '@ciel/shared/connect';
import { randomId } from './crypto';
import { browse, gateways, networkSignature, type Found } from './discovery';
import { greet, HandshakeError, Link, type Own } from './link';

/**
 * Ciel Connect on the desktop: keeps every paired phone on this network
 * connected, and tells the page what they are doing.
 *
 * A pairing is an identity and a key, never an address. The phone's address
 * is looked up again each time — by its id over mDNS, at the last address it
 * had, and at the default gateway (a hotspot or USB tether) — so a phone that
 * got a new IP, a computer that restarted, or both moving to another network
 * together, all reconnect by themselves without asking anybody anything.
 *
 * It looks every [SCAN_MS] while a paired phone is missing, at once when the
 * computer's networks change or it wakes from sleep, and never while Connect
 * is off.
 */

const SCAN_MS = 12_000;
const NETWORK_POLL_MS = 4_000;

interface Sealed {
  sealed: boolean;
  data: string;
}

interface PairedPhone {
  id: string;
  name: string;
  platform: string;
  form: string;
  /** Base64 pairing key. */
  key: string;
  pairedAt: number;
  /** Where it was last reached: tried first, never relied on. */
  host?: string;
  port?: number;
}

interface Stored {
  deviceId?: string;
  name?: string;
  form?: DeviceForm;
  enabled?: boolean;
  phones?: Sealed;
}

interface Live {
  found: Found | null;
  link: Link | null;
  hello: { name: string; platform: string; form: string } | null;
  state: State | null;
  stateAt: number;
  queue: ConnectDevice['queue'];
  addons: ConnectDevice['addons'];
}

type Emit = (event: ConnectEvent) => void;

export class ConnectManager {
  private stored: Stored = {};
  private phones: PairedPhone[] = [];
  private readonly live = new Map<string, Live>();
  private pairing: ConnectPairing | null = null;
  private pairingCancel: (() => void) | null = null;
  private scanning: Promise<void> | null = null;
  private scanTimer: ReturnType<typeof setInterval> | null = null;
  private netTimer: ReturnType<typeof setInterval> | null = null;
  private lastNetwork = '';
  private readonly dialling = new Set<string>();
  private generation = 0;
  private forgetVersion = 0;
  private storageError: string | undefined;
  private savedPhones: PairedPhone[] = [];

  constructor(private readonly emit: Emit) {}

  // ---- Lifecycle ---------------------------------------------------------------------

  start() {
    this.load();
    powerMonitor.on('resume', () => this.scanSoon());
    if (this.enabled) this.run();
  }

  private run() {
    this.lastNetwork = networkSignature();
    this.scanSoon();
    this.scanTimer ??= setInterval(() => this.scanSoon(), SCAN_MS);
    this.netTimer ??= setInterval(() => {
      const now = networkSignature();
      if (now !== this.lastNetwork) {
        this.lastNetwork = now;
        // A new network: every address learnt on the old one is stale.
        for (const [id, entry] of this.live) if (!entry.link) this.live.delete(id);
        this.scanSoon();
      }
    }, NETWORK_POLL_MS);
  }

  private halt() {
    this.generation++;
    if (this.scanTimer) clearInterval(this.scanTimer);
    if (this.netTimer) clearInterval(this.netTimer);
    this.scanTimer = null;
    this.netTimer = null;
    for (const entry of this.live.values()) entry.link?.close('off');
    this.live.clear();
    this.pairingCancel?.();
  }

  get enabled() {
    return this.stored.enabled !== false;
  }

  // ---- What the page asks -------------------------------------------------------------

  snapshot(): ConnectSnapshot {
    const ids = new Set([...this.phones.map((p) => p.id), ...this.live.keys()]);
    const devices: ConnectDevice[] = [...ids].map((id) => {
      const paired = this.phones.find((p) => p.id === id);
      const entry = this.live.get(id);
      return {
        id,
        name: paired?.name ?? entry?.hello?.name ?? entry?.found?.name ?? 'Phone',
        platform: paired?.platform ?? entry?.hello?.platform ?? 'android',
        form: paired?.form ?? entry?.hello?.form ?? 'phone',
        paired: !!paired,
        connected: !!entry?.link,
        state: entry?.state ?? null,
        stateAt: entry?.stateAt ?? 0,
        queue: entry?.queue ?? null,
        addons: entry?.addons ?? null,
      };
    });
    return { enabled: this.enabled, name: this.own().name, form: this.own().form as DeviceForm, devices, pairing: this.pairing, ...(this.storageError ? { storageError: this.storageError } : {}) };
  }

  set(change: { enabled?: boolean; name?: string | null; form?: DeviceForm }) {
    const wasEnabled = this.enabled;
    const update: Partial<Stored> = {};
    if (change.name !== undefined) update.name = change.name?.trim().slice(0, 60) || undefined;
    if (change.form) update.form = change.form;
    if (change.enabled !== undefined) update.enabled = change.enabled;
    if (!this.save(update)) { this.changed(); return; }
    if (change.name !== undefined) {
      for (const entry of this.live.values()) entry.link?.send({ t: 'device', name: this.own().name });
    }
    if (change.enabled !== undefined && change.enabled !== wasEnabled) {
      if (change.enabled) this.run();
      else this.halt();
    }
    this.changed();
  }

  send(id: string, message: SessionMessage): boolean {
    return this.live.get(id)?.link?.send(message) ?? false;
  }

  forget(id: string) {
    this.forgetVersion++;
    this.phones = this.phones.filter((p) => p.id !== id);
    if (!this.savePhones()) { this.changed(); return; }
    this.live.get(id)?.link?.close('forgotten');
    this.live.delete(id);
    this.changed();
  }

  rescan() {
    this.scanSoon();
  }

  /** Starts pairing with a phone found on the network: its listener accepts the code there. */
  async pair(id: string) {
    const entry = this.live.get(id);
    const found = entry?.found;
    if (!found || this.pairing?.status === 'waiting' || this.pairing?.status === 'connecting') return;
    const name = entry.hello?.name ?? found.name ?? 'Phone';
    this.pairing = { deviceId: id, name, code: null, status: 'connecting' };
    this.changed();
    let cancelled = false;
    let socket: Awaited<ReturnType<typeof greet>>['socket'] | null = null;
    const cancel = () => {
      cancelled = true;
      socket?.close('cancelled');
    };
    this.pairingCancel = cancel;
    try {
      const greeting = await greet(found.host, found.port, this.own());
      socket = greeting.socket;
      if (cancelled) { socket.close('cancelled'); return; }
      const link = await Link.pair(
        greeting,
        this.own(),
        (code) => {
          if (cancelled) return;
          this.pairing = { deviceId: id, name, code, status: 'waiting' };
          this.changed();
        },
        (key) => {
          if (cancelled) return;
          this.phones = [
            ...this.phones.filter((p) => p.id !== greeting.hello.id),
            {
              id: greeting.hello.id,
              name: greeting.hello.name,
              platform: greeting.hello.platform,
              form: greeting.hello.form,
              key: key.toString('base64'),
              pairedAt: Date.now(),
              host: found.host,
              port: found.port,
            },
          ];
          if (!this.savePhones()) throw new Error('Could not save the paired device');
        },
        (message) => this.onMessage(greeting.hello.id, message),
      );
      if (cancelled) { link.close('cancelled'); return; }
      this.attach(greeting.hello.id, link, found);
      this.pairing = { deviceId: id, name, code: this.pairing?.code ?? null, status: 'paired' };
    } catch (error) {
      const code = error instanceof HandshakeError ? error.code : 'protocol';
      if (!cancelled) this.pairing = { deviceId: id, name, code: null, status: code === 'declined' ? 'declined' : 'failed', message: String(error instanceof Error ? error.message : error) };
    } finally {
      if (this.pairingCancel === cancel) this.pairingCancel = null;
      this.changed();
    }
  }

  cancelPairing() {
    this.pairingCancel?.();
    this.pairingCancel = null;
    this.pairing = null;
    this.changed();
  }

  // ---- Finding and dialling --------------------------------------------------------------

  private scanSoon() {
    if (!this.enabled || this.scanning) return;
    const generation = this.generation;
    this.scanning = this.scan().finally(() => {
      this.scanning = null;
      if (generation !== this.generation && this.enabled) this.scanSoon();
    });
  }

  private async scan() {
    const generation = this.generation;
    const [mdns, gws] = await Promise.all([browse().catch(() => [] as Found[]), gateways().catch(() => [] as string[])]);
    if (!this.enabled || generation !== this.generation) return;
    const candidates: Found[] = [...mdns];
    // Where each paired phone was last, then the gateways: both are guesses
    // until the phone's hello says who it is.
    for (const phone of this.phones) {
      if (phone.host && !candidates.some((c) => c.id === phone.id)) {
        candidates.push({ id: phone.id, name: phone.name, host: phone.host, port: phone.port ?? CONNECT_DEFAULT_PORT, via: 'remembered' });
      }
    }
    for (const host of gws) {
      if (!candidates.some((c) => c.host === host)) {
        candidates.push({ id: null, name: null, host, port: CONNECT_DEFAULT_PORT, via: 'gateway' });
      }
    }
    const seen = new Set<string>();
    await Promise.all(candidates.map((candidate) => this.consider(candidate, seen, generation)));
    if (!this.enabled || generation !== this.generation) return;
    for (const [id, entry] of this.live) {
      if (!entry.link && !seen.has(id) && !this.phones.some((phone) => phone.id === id) && this.pairing?.deviceId !== id) {
        this.live.delete(id);
      }
    }
    this.changed();
  }

  /** Says hello to one candidate; resumes the session when it is a paired phone, lists it when not. */
  private async consider(candidate: Found, seen: Set<string>, generation = this.generation) {
    const forgetVersion = this.forgetVersion;
    if (candidate.id && this.live.get(candidate.id)?.link) return;
    const key = `${candidate.host}:${candidate.port}`;
    if (this.dialling.has(key)) return;
    this.dialling.add(key);
    let peerId: string | null = null;
    try {
      const greeting = await greet(candidate.host, candidate.port, this.own(), candidate.via === 'mdns' ? 3000 : 1500);
      if (!this.enabled || generation !== this.generation || forgetVersion !== this.forgetVersion) { greeting.socket.close('cancelled'); return; }
      const id = greeting.hello.id;
      peerId = id;
      seen.add(id);
      const found: Found = { ...candidate, id, name: greeting.hello.name };
      const entry = this.entry(id);
      entry.found = found;
      entry.hello = { name: greeting.hello.name, platform: greeting.hello.platform, form: greeting.hello.form };
      if (entry.link) {
        greeting.socket.close('duplicate');
        return;
      }
      const phone = this.phones.find((p) => p.id === id);
      if (!phone) {
        // Not ours (yet): listed, so the page can offer to pair with it.
        greeting.socket.close('later');
        return;
      }
      if (!greeting.hello.known) {
        // The phone forgot this computer: the key here is no use any more.
        greeting.socket.close('unpaired');
        this.phones = this.phones.filter((p) => p.id !== id);
        this.savePhones();
        return;
      }
      const link = await Link.resume(greeting, Buffer.from(phone.key, 'base64'), this.own(), (m) => this.onMessage(id, m));
      if (!this.enabled || generation !== this.generation || forgetVersion !== this.forgetVersion) { link.close('cancelled'); return; }
      this.attach(id, link, found);
    } catch (error) {
      if (error instanceof HandshakeError && error.code === 'unpaired' && peerId) {
        this.phones = this.phones.filter((p) => p.id !== peerId);
        this.savePhones();
      }
    } finally {
      this.dialling.delete(key);
    }
  }

  private attach(id: string, link: Link, found: Found) {
    const entry = this.entry(id);
    entry.link?.close('replaced');
    entry.link = link;
    entry.found = found;
    const phone = this.phones.find((p) => p.id === id);
    if (phone && (phone.host !== found.host || phone.port !== found.port || phone.name !== link.peer.name)) {
      phone.host = found.host;
      phone.port = found.port;
      phone.name = link.peer.name;
      this.savePhones();
    }
    link.onClosed(() => {
      if (entry.link !== link) return;
      entry.link = null;
      entry.state = null;
      entry.queue = null;
      entry.addons = null;
      this.changed();
      // Straight back, in case it was a blip; the timer covers the rest.
      setTimeout(() => this.scanSoon(), 2000);
    });
    link.send({ t: 'addonsRequest' });
    this.changed();
  }

  private entry(id: string): Live {
    let entry = this.live.get(id);
    if (!entry) {
      entry = { found: null, link: null, hello: null, state: null, stateAt: 0, queue: null, addons: null };
      this.live.set(id, entry);
    }
    return entry;
  }

  private onMessage(id: string, message: SessionMessage) {
    const entry = this.entry(id);
    switch (message.t) {
      case 'state':
        entry.state = message;
        entry.stateAt = Date.now();
        break;
      case 'queue':
        entry.queue = message;
        break;
      case 'addons':
        entry.addons = message.addons;
        break;
      case 'device': {
        const phone = this.phones.find((p) => p.id === id);
        if (phone) {
          phone.name = message.name;
          this.savePhones();
        }
        if (entry.hello) entry.hello.name = message.name;
        break;
      }
      case 'ping':
        entry.link?.send({ t: 'pong', at: message.at });
        return;
      case 'addonsRequest':
        // Answered by the page, which owns the addon list.
        break;
      default:
        break;
    }
    this.emit({ kind: 'message', from: id, message });
    if (message.t !== 'state' && message.t !== 'queue') this.changed();
    else this.changedQuietly();
  }

  // ---- Who this computer is ----------------------------------------------------------------

  own(): Own {
    return {
      id: this.stored.deviceId!,
      name: this.stored.name || defaultName(),
      platform: process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux',
      form: this.stored.form ?? 'laptop',
      app: app.getVersion(),
    };
  }

  // ---- Storage ---------------------------------------------------------------------------------

  private file = () => join(app.getPath('userData'), 'ciel-connect.json');

  private load() {
    try {
      const value: unknown = JSON.parse(readFileSync(this.file(), 'utf8'));
      const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
      this.stored = {
        deviceId: typeof record.deviceId === 'string' ? record.deviceId : undefined,
        name: typeof record.name === 'string' ? record.name : undefined,
        form: isDeviceForm(record.form) ? record.form : undefined,
        enabled: typeof record.enabled === 'boolean' ? record.enabled : undefined,
        phones: isSealed(record.phones) ? record.phones : undefined,
      };
    } catch {
      this.stored = {};
    }
    if (!this.stored.deviceId) {
      const deviceId = randomId();
      if (!this.save({ deviceId })) this.stored.deviceId = deviceId;
    }
    const raw = unseal(this.stored.phones);
    try {
      const phones: unknown = raw ? JSON.parse(raw) : [];
      this.phones = Array.isArray(phones) ? phones.filter(isPairedPhone) : [];
    } catch {
      this.phones = [];
    }
    this.savedPhones = this.phones.map((p) => ({ ...p }));
  }

  private save(change: Partial<Stored>): boolean {
    const next = { ...this.stored, ...change };
    for (const key of Object.keys(change) as (keyof Stored)[]) if (change[key] === undefined) delete next[key];
    try {
      const file = this.file();
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
      this.stored = next;
      this.storageError = undefined;
      return true;
    } catch (error) {
      console.warn('Could not save Connect settings', error);
      this.storageError = 'Could not save Connect settings. Check available disk space and try again.';
      return false;
    }
  }

  private savePhones(): boolean {
    try {
      if (this.save({ phones: seal(JSON.stringify(this.phones)) })) {
        this.savedPhones = this.phones.map((p) => ({ ...p }));
        return true;
      }
    } catch (error) {
      console.warn('Could not protect Connect settings', error);
      this.storageError = 'Could not save Connect settings. Try again.';
    }
    this.phones = this.savedPhones.map((p) => ({ ...p }));
    return false;
  }

  // ---- Telling the page -----------------------------------------------------------------------

  private quietTimer: ReturnType<typeof setTimeout> | null = null;

  private changed() {
    if (this.quietTimer) clearTimeout(this.quietTimer);
    this.quietTimer = null;
    this.emit({ kind: 'snapshot', snapshot: this.snapshot() });
  }

  /** State and queue frames come often; the page reads them off the message events, the snapshot can wait. */
  private changedQuietly() {
    this.quietTimer ??= setTimeout(() => this.changed(), 1000);
  }
}

/**
 * The computer's own name, as phones list it: the host name, minus macOS's
 * `.local` and its dashes for spaces. A Windows default (`DESKTOP-7F3K2QJ`)
 * is kept as it is — it is still what that PC is called on the network — and
 * Settings → Devices can rename it.
 */
function defaultName(): string {
  const host = os.hostname().replace(/\.local$/i, '');
  return process.platform === 'darwin' ? host.replace(/-/g, ' ') : host;
}

function isDeviceForm(value: unknown): value is DeviceForm {
  return value === 'phone' || value === 'tablet' || value === 'laptop' || value === 'desktop';
}

function isSealed(value: unknown): value is Sealed {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<Sealed>;
  return typeof record.sealed === 'boolean' && typeof record.data === 'string';
}

function isPairedPhone(value: unknown): value is PairedPhone {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<PairedPhone>;
  return typeof p.id === 'string' && !!p.id && typeof p.name === 'string' &&
    typeof p.platform === 'string' && isDeviceForm(p.form) && typeof p.key === 'string' &&
    Buffer.from(p.key, 'base64').length === 32 && typeof p.pairedAt === 'number' &&
    (p.host === undefined || typeof p.host === 'string') &&
    (p.port === undefined || (Number.isInteger(p.port) && p.port > 0 && p.port <= 65535));
}

function seal(text: string): Sealed {
  if (safeStorage.isEncryptionAvailable()) return { sealed: true, data: safeStorage.encryptString(text).toString('base64') };
  return { sealed: false, data: text };
}

function unseal(value: Sealed | undefined): string | null {
  if (!value) return null;
  try {
    return value.sealed ? safeStorage.decryptString(Buffer.from(value.data, 'base64')) : value.data;
  } catch {
    return null;
  }
}
