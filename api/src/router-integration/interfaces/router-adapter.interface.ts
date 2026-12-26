import { ConnectionType, RouterProtocol } from '@prisma/client';

export interface RouterConnectionTarget {
  routerId: string;
  tenantId: string;
  name: string;
  host: string;
  apiPort: number;
  restPort: number;
  protocol: RouterProtocol;
  useTls: boolean;
  username: string;
  password: string;
  timeoutMs?: number;
}

export interface RouterCapabilities {
  restApi: boolean;
  binaryApi: boolean;
  hotspot: boolean;
  pppoe: boolean;
  activeSessions: boolean;
  disconnectSession: boolean;
  bandwidthProfiles: boolean;
  wireguardSupported: boolean;
  notes: string[];
}

export interface RouterInfo {
  version: string;
  majorVersion: number | null;
  boardName?: string;
  serialNumber?: string;
  identity?: string;
  uptime?: string;
  cpuLoad?: string;
  freeMemory?: string;
  totalMemory?: string;
  architecture?: string;
  capabilities: RouterCapabilities;
}

export interface HotspotUserInput {
  username: string;
  password: string;
  profile?: string;
  limitUptime?: string;
  limitBytesTotal?: string;
  disabled?: boolean;
  comment?: string;
}

export interface PppoeSecretInput {
  username: string;
  password: string;
  profile?: string;
  disabled?: boolean;
  comment?: string;
}

export interface ActiveRouterSession {
  routerSessionId?: string;
  username: string;
  connectionType: ConnectionType;
  ipAddress?: string;
  macAddress?: string;
  uptime?: string;
  bytesIn: bigint;
  bytesOut: bigint;
}

export interface IRouterAdapter {
  readonly protocol: RouterProtocol;
  testConnection(target: RouterConnectionTarget): Promise<RouterInfo>;
  getRouterInfo(target: RouterConnectionTarget): Promise<RouterInfo>;

  createHotspotUser(target: RouterConnectionTarget, input: HotspotUserInput): Promise<void>;
  updateHotspotUser(
    target: RouterConnectionTarget,
    username: string,
    patch: Partial<HotspotUserInput>,
  ): Promise<void>;
  deleteHotspotUser(target: RouterConnectionTarget, username: string): Promise<void>;

  createPppoeSecret(target: RouterConnectionTarget, input: PppoeSecretInput): Promise<void>;
  updatePppoeSecret(
    target: RouterConnectionTarget,
    username: string,
    patch: Partial<PppoeSecretInput>,
  ): Promise<void>;
  deletePppoeSecret(target: RouterConnectionTarget, username: string): Promise<void>;

  setSubscriberEnabled(
    target: RouterConnectionTarget,
    connectionType: ConnectionType,
    username: string,
    enabled: boolean,
  ): Promise<void>;

  getActiveSessions(
    target: RouterConnectionTarget,
    connectionType?: ConnectionType,
  ): Promise<ActiveRouterSession[]>;

  disconnectSession(
    target: RouterConnectionTarget,
    connectionType: ConnectionType,
    username: string,
  ): Promise<number>;
}

export class RouterUnreachableError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'RouterUnreachableError';
  }
}

export class RouterCommandError extends Error {
  constructor(message: string, public readonly statusCode?: number) {
    super(message);
    this.name = 'RouterCommandError';
  }
}

export class RouterUnsupportedFeatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RouterUnsupportedFeatureError';
  }
}

export function parseMajorVersion(version?: string): number | null {
  if (!version) return null;
  const match = /^(\d+)\./.exec(version.trim());
  return match ? Number(match[1]) : null;
}

export function buildCapabilitiesForVersion(
  majorVersion: number | null,
  protocol: RouterProtocol,
): RouterCapabilities {
  const isV7 = majorVersion !== null && majorVersion >= 7;
  const notes: string[] = [];

  if (protocol === RouterProtocol.ROUTEROS_REST && !isV7) {
    notes.push('REST API requires RouterOS v7.1 or newer. Switch to binary API for RouterOS v6.');
  }
  if (!isV7) {
    notes.push('WireGuard tunnel management requires RouterOS v7+. Use IPSec/OpenVPN/L2TP on v6.');
  }

  return {
    restApi: isV7,
    binaryApi: true,
    hotspot: true,
    pppoe: true,
    activeSessions: true,
    disconnectSession: true,
    bandwidthProfiles: true,
    wireguardSupported: isV7,
    notes,
  };
}
