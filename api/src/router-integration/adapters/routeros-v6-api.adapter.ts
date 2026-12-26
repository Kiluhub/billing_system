import { Injectable } from '@nestjs/common';
import { ConnectionType, RouterProtocol } from '@prisma/client';
import { createHash } from 'crypto';
import * as net from 'net';
import * as tls from 'tls';
import {
  ActiveRouterSession,
  buildCapabilitiesForVersion,
  HotspotUserInput,
  IRouterAdapter,
  parseMajorVersion,
  PppoeSecretInput,
  RouterCommandError,
  RouterConnectionTarget,
  RouterInfo,
  RouterUnreachableError,
} from '../interfaces/router-adapter.interface';

const DEFAULT_TIMEOUT_MS = 8000;

/** Encodes a RouterOS binary API word length prefix. */
export function encodeRouterOsLength(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  if (len < 0x4000) {
    const v = len | 0x8000;
    return Buffer.from([(v >> 8) & 0xff, v & 0xff]);
  }
  if (len < 0x200000) {
    const v = len | 0xc00000;
    return Buffer.from([(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]);
  }
  const v = len | 0xe0000000;
  return Buffer.from([(v >> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]);
}

export function encodeRouterOsSentence(words: string[]): Buffer {
  const parts: Buffer[] = [];
  for (const word of words) {
    const data = Buffer.from(word, 'utf8');
    parts.push(encodeRouterOsLength(data.length), data);
  }
  parts.push(Buffer.from([0])); // sentence terminator
  return Buffer.concat(parts);
}

/** Parses one RouterOS sentence from a buffer; returns null if incomplete. */
export function decodeRouterOsSentence(
  buffer: Buffer,
): { words: string[]; bytesRead: number } | null {
  const words: string[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    const first = buffer[offset];
    if (first === 0) {
      return { words, bytesRead: offset + 1 };
    }

    let length = 0;
    let headerSize = 0;

    if ((first & 0x80) === 0x00) {
      length = first;
      headerSize = 1;
    } else if ((first & 0xc0) === 0x80) {
      if (offset + 2 > buffer.length) return null;
      length = ((first & 0x3f) << 8) | buffer[offset + 1];
      headerSize = 2;
    } else if ((first & 0xe0) === 0xc0) {
      if (offset + 3 > buffer.length) return null;
      length = ((first & 0x1f) << 16) | (buffer[offset + 1] << 8) | buffer[offset + 2];
      headerSize = 3;
    } else {
      if (offset + 4 > buffer.length) return null;
      length =
        ((first & 0x0f) << 24) |
        (buffer[offset + 1] << 16) |
        (buffer[offset + 2] << 8) |
        buffer[offset + 3];
      headerSize = 4;
    }

    offset += headerSize;
    if (offset + length > buffer.length) return null;
    words.push(buffer.subarray(offset, offset + length).toString('utf8'));
    offset += length;
  }

  return null;
}

function parseAttributes(words: string[]): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const word of words) {
    if (!word.startsWith('=')) continue;
    const eqIdx = word.indexOf('=', 1);
    if (eqIdx === -1) continue;
    attrs[word.slice(1, eqIdx)] = word.slice(eqIdx + 1);
  }
  return attrs;
}

@Injectable()
export class RouterOsV6ApiAdapter implements IRouterAdapter {
  readonly protocol = RouterProtocol.ROUTEROS_API;

  private async withSession<T>(
    target: RouterConnectionTarget,
    fn: (send: (words: string[]) => Promise<Array<Record<string, string>>>) => Promise<T>,
  ): Promise<T> {
    const useTls = target.protocol === RouterProtocol.ROUTEROS_API_SSL || target.useTls;
    const port = target.apiPort || (useTls ? 8729 : 8728);
    const timeoutMs = target.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const socket: net.Socket = await new Promise((resolve, reject) => {
      const onError = (err: Error) => {
        reject(
          new RouterUnreachableError(
            `Unable to connect to RouterOS API on "${target.name}" (${target.host}:${port}): ${err.message}`,
            err,
          ),
        );
      };

      const s = useTls
        ? tls.connect({ host: target.host, port, timeout: timeoutMs }, () => {
            s.removeListener('error', onError);
            resolve(s);
          })
        : net.createConnection({ host: target.host, port, timeout: timeoutMs }, () => {
            s.removeListener('error', onError);
            resolve(s);
          });

      s.setTimeout(timeoutMs, () => {
        s.destroy(new Error('Socket timeout'));
      });
      s.once('error', onError);
    });

    let buffer: Buffer = Buffer.alloc(0);

    const readSentence = (): Promise<string[]> =>
      new Promise((resolve, reject) => {
        const tryParse = () => {
          const parsed = decodeRouterOsSentence(buffer);
          if (parsed) {
            buffer = buffer.subarray(parsed.bytesRead);
            cleanup();
            resolve(parsed.words);
            return true;
          }
          return false;
        };

        const onData = (chunk: Buffer) => {
          buffer = Buffer.concat([buffer, chunk]);
          tryParse();
        };
        const onErr = (err: Error) => {
          cleanup();
          reject(new RouterUnreachableError(`RouterOS API socket error: ${err.message}`, err));
        };
        const onClose = () => {
          cleanup();
          reject(new RouterUnreachableError('RouterOS API connection closed unexpectedly'));
        };
        const cleanup = () => {
          socket.off('data', onData);
          socket.off('error', onErr);
          socket.off('close', onClose);
        };

        if (tryParse()) return;
        socket.on('data', onData);
        socket.once('error', onErr);
        socket.once('close', onClose);
      });

    const send = async (words: string[]): Promise<Array<Record<string, string>>> => {
      socket.write(encodeRouterOsSentence(words));
      const rows: Array<Record<string, string>> = [];
      let lastTrap: string | null = null;

      while (true) {
        const sentence = await readSentence();
        const reply = sentence[0];
        if (reply === '!re') {
          rows.push(parseAttributes(sentence.slice(1)));
        } else if (reply === '!trap' || reply === '!fatal') {
          const attrs = parseAttributes(sentence.slice(1));
          lastTrap = attrs.message || 'RouterOS command rejected';
          if (reply === '!fatal') {
            throw new RouterCommandError(lastTrap);
          }
        } else if (reply === '!done') {
          const doneAttrs = parseAttributes(sentence.slice(1));
          if (lastTrap) {
            throw new RouterCommandError(lastTrap);
          }
          if (Object.keys(doneAttrs).length > 0) {
            rows.push(doneAttrs);
          }
          return rows;
        }
      }
    };

    try {
      // Modern RouterOS v6.43+ login
      const loginReply = await send([
        '/login',
        `=name=${target.username}`,
        `=password=${target.password}`,
      ]);

      // Legacy pre-6.43 challenge-response login fallback if router returned `ret`
      const challenge = loginReply[0]?.ret;
      if (challenge) {
        const md5 = createHash('md5');
        md5.update(Buffer.from([0]));
        md5.update(Buffer.from(target.password, 'utf8'));
        md5.update(Buffer.from(challenge, 'hex'));
        const response = `00${md5.digest('hex')}`;
        await send(['/login', `=name=${target.username}`, `=response=${response}`]);
      }

      return await fn(send);
    } finally {
      socket.end();
      socket.destroy();
    }
  }

  async testConnection(target: RouterConnectionTarget): Promise<RouterInfo> {
    return this.getRouterInfo(target);
  }

  async getRouterInfo(target: RouterConnectionTarget): Promise<RouterInfo> {
    return this.withSession(target, async (send) => {
      const resourceRows = await send(['/system/resource/print']);
      const identityRows = await send(['/system/identity/print']).catch(() => []);
      const resource = resourceRows[0] || {};
      const identity = identityRows[0] || {};
      const version = resource.version || 'unknown';
      const majorVersion = parseMajorVersion(version);

      return {
        version,
        majorVersion,
        boardName: resource['board-name'],
        architecture: resource['architecture-name'],
        identity: identity.name,
        uptime: resource.uptime,
        cpuLoad: resource['cpu-load'],
        freeMemory: resource['free-memory'],
        totalMemory: resource['total-memory'],
        capabilities: buildCapabilitiesForVersion(majorVersion, target.protocol),
      };
    });
  }

  async createHotspotUser(target: RouterConnectionTarget, input: HotspotUserInput): Promise<void> {
    await this.withSession(target, async (send) => {
      const words = [
        '/ip/hotspot/user/add',
        `=name=${input.username}`,
        `=password=${input.password}`,
      ];
      if (input.profile) words.push(`=profile=${input.profile}`);
      if (input.limitUptime) words.push(`=limit-uptime=${input.limitUptime}`);
      if (input.limitBytesTotal) words.push(`=limit-bytes-total=${input.limitBytesTotal}`);
      if (input.disabled !== undefined) words.push(`=disabled=${input.disabled ? 'yes' : 'no'}`);
      if (input.comment) words.push(`=comment=${input.comment}`);
      await send(words);
    });
  }

  async updateHotspotUser(
    target: RouterConnectionTarget,
    username: string,
    patch: Partial<HotspotUserInput>,
  ): Promise<void> {
    await this.withSession(target, async (send) => {
      const rows = await send(['/ip/hotspot/user/print', `?name=${username}`]);
      const id = rows[0]?.['.id'];
      if (!id) throw new RouterCommandError(`Hotspot user "${username}" not found on router`, 404);

      const words = ['/ip/hotspot/user/set', `=.id=${id}`];
      if (patch.password !== undefined) words.push(`=password=${patch.password}`);
      if (patch.profile !== undefined) words.push(`=profile=${patch.profile}`);
      if (patch.limitUptime !== undefined) words.push(`=limit-uptime=${patch.limitUptime}`);
      if (patch.limitBytesTotal !== undefined)
        words.push(`=limit-bytes-total=${patch.limitBytesTotal}`);
      if (patch.disabled !== undefined) words.push(`=disabled=${patch.disabled ? 'yes' : 'no'}`);
      if (patch.comment !== undefined) words.push(`=comment=${patch.comment}`);
      await send(words);
    });
  }

  async deleteHotspotUser(target: RouterConnectionTarget, username: string): Promise<void> {
    await this.withSession(target, async (send) => {
      const rows = await send(['/ip/hotspot/user/print', `?name=${username}`]);
      const id = rows[0]?.['.id'];
      if (!id) return;
      await send(['/ip/hotspot/user/remove', `=.id=${id}`]);
    });
  }

  async createPppoeSecret(target: RouterConnectionTarget, input: PppoeSecretInput): Promise<void> {
    await this.withSession(target, async (send) => {
      const words = [
        '/ppp/secret/add',
        `=name=${input.username}`,
        `=password=${input.password}`,
        '=service=pppoe',
      ];
      if (input.profile) words.push(`=profile=${input.profile}`);
      if (input.disabled !== undefined) words.push(`=disabled=${input.disabled ? 'yes' : 'no'}`);
      if (input.comment) words.push(`=comment=${input.comment}`);
      await send(words);
    });
  }

  async updatePppoeSecret(
    target: RouterConnectionTarget,
    username: string,
    patch: Partial<PppoeSecretInput>,
  ): Promise<void> {
    await this.withSession(target, async (send) => {
      const rows = await send(['/ppp/secret/print', `?name=${username}`]);
      const id = rows[0]?.['.id'];
      if (!id) throw new RouterCommandError(`PPPoE secret "${username}" not found on router`, 404);

      const words = ['/ppp/secret/set', `=.id=${id}`];
      if (patch.password !== undefined) words.push(`=password=${patch.password}`);
      if (patch.profile !== undefined) words.push(`=profile=${patch.profile}`);
      if (patch.disabled !== undefined) words.push(`=disabled=${patch.disabled ? 'yes' : 'no'}`);
      if (patch.comment !== undefined) words.push(`=comment=${patch.comment}`);
      await send(words);
    });
  }

  async deletePppoeSecret(target: RouterConnectionTarget, username: string): Promise<void> {
    await this.withSession(target, async (send) => {
      const rows = await send(['/ppp/secret/print', `?name=${username}`]);
      const id = rows[0]?.['.id'];
      if (!id) return;
      await send(['/ppp/secret/remove', `=.id=${id}`]);
    });
  }

  async setSubscriberEnabled(
    target: RouterConnectionTarget,
    connectionType: ConnectionType,
    username: string,
    enabled: boolean,
  ): Promise<void> {
    if (connectionType === ConnectionType.PPPOE) {
      await this.updatePppoeSecret(target, username, { disabled: !enabled });
    } else {
      await this.updateHotspotUser(target, username, { disabled: !enabled });
    }
    if (!enabled) {
      await this.disconnectSession(target, connectionType, username).catch(() => 0);
    }
  }

  async getActiveSessions(
    target: RouterConnectionTarget,
    connectionType?: ConnectionType,
  ): Promise<ActiveRouterSession[]> {
    return this.withSession(target, async (send) => {
      const sessions: ActiveRouterSession[] = [];

      if (!connectionType || connectionType === ConnectionType.HOTSPOT) {
        const rows = await send(['/ip/hotspot/active/print']);
        for (const row of rows) {
          if (!row['.id']) continue;
          sessions.push({
            routerSessionId: row['.id'],
            username: row.user || row.name || '',
            connectionType: ConnectionType.HOTSPOT,
            ipAddress: row.address,
            macAddress: row['mac-address'],
            uptime: row.uptime,
            bytesIn: BigInt(row['bytes-in'] || '0'),
            bytesOut: BigInt(row['bytes-out'] || '0'),
          });
        }
      }

      if (!connectionType || connectionType === ConnectionType.PPPOE) {
        const rows = await send(['/ppp/active/print']);
        for (const row of rows) {
          if (!row['.id']) continue;
          sessions.push({
            routerSessionId: row['.id'],
            username: row.name || '',
            connectionType: ConnectionType.PPPOE,
            ipAddress: row.address,
            macAddress: row['caller-id'],
            uptime: row.uptime,
            bytesIn: BigInt(0),
            bytesOut: BigInt(0),
          });
        }
      }

      return sessions;
    });
  }

  async disconnectSession(
    target: RouterConnectionTarget,
    connectionType: ConnectionType,
    username: string,
  ): Promise<number> {
    return this.withSession(target, async (send) => {
      const base =
        connectionType === ConnectionType.PPPOE ? '/ppp/active' : '/ip/hotspot/active';
      const key = connectionType === ConnectionType.PPPOE ? 'name' : 'user';
      const rows = await send([`${base}/print`, `?${key}=${username}`]);
      let removed = 0;
      for (const row of rows) {
        if (!row['.id']) continue;
        await send([`${base}/remove`, `=.id=${row['.id']}`]);
        removed += 1;
      }
      return removed;
    });
  }
}
