import { Injectable } from '@nestjs/common';
import { ConnectionType, RouterProtocol } from '@prisma/client';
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

@Injectable()
export class RouterOsV7RestAdapter implements IRouterAdapter {
  readonly protocol = RouterProtocol.ROUTEROS_REST;

  private buildBaseUrl(target: RouterConnectionTarget): string {
    const scheme = target.useTls ? 'https' : 'http';
    const port = target.restPort || (target.useTls ? 443 : 80);
    return `${scheme}://${target.host}:${port}/rest`;
  }

  private async request<T>(
    target: RouterConnectionTarget,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.buildBaseUrl(target)}${path}`;
    const auth = Buffer.from(`${target.username}:${target.password}`, 'utf8').toString('base64');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), target.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method,
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const rawText = await response.text();
      if (!response.ok) {
        let message = `RouterOS REST API error (${response.status})`;
        try {
          const parsed = JSON.parse(rawText) as { detail?: string; message?: string };
          message = parsed.detail || parsed.message || message;
        } catch {
          if (rawText) message = `${message}: ${rawText.slice(0, 200)}`;
        }
        throw new RouterCommandError(message, response.status);
      }

      if (!rawText) return undefined as T;
      return JSON.parse(rawText) as T;
    } catch (error) {
      if (error instanceof RouterCommandError) throw error;
      const err = error as Error;
      if (err.name === 'AbortError') {
        throw new RouterUnreachableError(
          `Connection to router "${target.name}" (${target.host}) timed out`,
          error,
        );
      }
      throw new RouterUnreachableError(
        `Unable to reach router "${target.name}" (${target.host}): ${err.message}`,
        error,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async testConnection(target: RouterConnectionTarget): Promise<RouterInfo> {
    return this.getRouterInfo(target);
  }

  async getRouterInfo(target: RouterConnectionTarget): Promise<RouterInfo> {
    const [resource, identity] = await Promise.all([
      this.request<Record<string, string>>(target, 'GET', '/system/resource'),
      this.request<{ name?: string }>(target, 'GET', '/system/identity').catch(() => ({
        name: undefined,
      })),
    ]);

    const version = resource?.version || 'unknown';
    const majorVersion = parseMajorVersion(version);

    return {
      version,
      majorVersion,
      boardName: resource?.['board-name'],
      architecture: resource?.['architecture-name'],
      identity: identity?.name,
      uptime: resource?.uptime,
      cpuLoad: resource?.['cpu-load'],
      freeMemory: resource?.['free-memory'],
      totalMemory: resource?.['total-memory'],
      capabilities: buildCapabilitiesForVersion(majorVersion, this.protocol),
    };
  }

  private async findByName(
    target: RouterConnectionTarget,
    collectionPath: string,
    name: string,
  ): Promise<Record<string, string> | null> {
    const rows = await this.request<Array<Record<string, string>>>(
      target,
      'GET',
      `${collectionPath}?name=${encodeURIComponent(name)}`,
    );
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  }

  async createHotspotUser(target: RouterConnectionTarget, input: HotspotUserInput): Promise<void> {
    await this.request(target, 'PUT', '/ip/hotspot/user', {
      name: input.username,
      password: input.password,
      ...(input.profile ? { profile: input.profile } : {}),
      ...(input.limitUptime ? { 'limit-uptime': input.limitUptime } : {}),
      ...(input.limitBytesTotal ? { 'limit-bytes-total': input.limitBytesTotal } : {}),
      ...(input.disabled !== undefined ? { disabled: input.disabled ? 'true' : 'false' } : {}),
      ...(input.comment ? { comment: input.comment } : {}),
    });
  }

  async updateHotspotUser(
    target: RouterConnectionTarget,
    username: string,
    patch: Partial<HotspotUserInput>,
  ): Promise<void> {
    const existing = await this.findByName(target, '/ip/hotspot/user', username);
    if (!existing?.['.id']) {
      throw new RouterCommandError(`Hotspot user "${username}" not found on router`, 404);
    }

    await this.request(target, 'PATCH', `/ip/hotspot/user/${encodeURIComponent(existing['.id'])}`, {
      ...(patch.password !== undefined ? { password: patch.password } : {}),
      ...(patch.profile !== undefined ? { profile: patch.profile } : {}),
      ...(patch.limitUptime !== undefined ? { 'limit-uptime': patch.limitUptime } : {}),
      ...(patch.limitBytesTotal !== undefined
        ? { 'limit-bytes-total': patch.limitBytesTotal }
        : {}),
      ...(patch.disabled !== undefined ? { disabled: patch.disabled ? 'true' : 'false' } : {}),
      ...(patch.comment !== undefined ? { comment: patch.comment } : {}),
    });
  }

  async deleteHotspotUser(target: RouterConnectionTarget, username: string): Promise<void> {
    const existing = await this.findByName(target, '/ip/hotspot/user', username);
    if (!existing?.['.id']) return;
    await this.request(target, 'DELETE', `/ip/hotspot/user/${encodeURIComponent(existing['.id'])}`);
  }

  async createPppoeSecret(target: RouterConnectionTarget, input: PppoeSecretInput): Promise<void> {
    await this.request(target, 'PUT', '/ppp/secret', {
      name: input.username,
      password: input.password,
      service: 'pppoe',
      ...(input.profile ? { profile: input.profile } : {}),
      ...(input.disabled !== undefined ? { disabled: input.disabled ? 'true' : 'false' } : {}),
      ...(input.comment ? { comment: input.comment } : {}),
    });
  }

  async updatePppoeSecret(
    target: RouterConnectionTarget,
    username: string,
    patch: Partial<PppoeSecretInput>,
  ): Promise<void> {
    const existing = await this.findByName(target, '/ppp/secret', username);
    if (!existing?.['.id']) {
      throw new RouterCommandError(`PPPoE secret "${username}" not found on router`, 404);
    }

    await this.request(target, 'PATCH', `/ppp/secret/${encodeURIComponent(existing['.id'])}`, {
      ...(patch.password !== undefined ? { password: patch.password } : {}),
      ...(patch.profile !== undefined ? { profile: patch.profile } : {}),
      ...(patch.disabled !== undefined ? { disabled: patch.disabled ? 'true' : 'false' } : {}),
      ...(patch.comment !== undefined ? { comment: patch.comment } : {}),
    });
  }

  async deletePppoeSecret(target: RouterConnectionTarget, username: string): Promise<void> {
    const existing = await this.findByName(target, '/ppp/secret', username);
    if (!existing?.['.id']) return;
    await this.request(target, 'DELETE', `/ppp/secret/${encodeURIComponent(existing['.id'])}`);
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
    const sessions: ActiveRouterSession[] = [];

    if (!connectionType || connectionType === ConnectionType.HOTSPOT) {
      const hotspot = await this.request<Array<Record<string, string>>>(
        target,
        'GET',
        '/ip/hotspot/active',
      );
      for (const row of hotspot || []) {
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
      const ppp = await this.request<Array<Record<string, string>>>(target, 'GET', '/ppp/active');
      for (const row of ppp || []) {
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
  }

  async disconnectSession(
    target: RouterConnectionTarget,
    connectionType: ConnectionType,
    username: string,
  ): Promise<number> {
    const basePath =
      connectionType === ConnectionType.PPPOE ? '/ppp/active' : '/ip/hotspot/active';
    const matchKey = connectionType === ConnectionType.PPPOE ? 'name' : 'user';
    const rows = await this.request<Array<Record<string, string>>>(
      target,
      'GET',
      `${basePath}?${matchKey}=${encodeURIComponent(username)}`,
    );

    let removed = 0;
    for (const row of rows || []) {
      if (!row['.id']) continue;
      await this.request(target, 'DELETE', `${basePath}/${encodeURIComponent(row['.id'])}`);
      removed += 1;
    }
    return removed;
  }
}
