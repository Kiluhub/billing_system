import {
  decodeRouterOsSentence,
  encodeRouterOsLength,
  encodeRouterOsSentence,
} from './routeros-v6-api.adapter';
import {
  buildCapabilitiesForVersion,
  parseMajorVersion,
} from '../interfaces/router-adapter.interface';
import { RouterProtocol } from '@prisma/client';

describe('RouterOS v6 binary API protocol codec', () => {
  it('encodes and decodes short and multi-byte sentences round-trip', () => {
    const words = ['/ip/hotspot/user/add', '=name=user123', '=comment=' + 'a'.repeat(300)];
    const encoded = encodeRouterOsSentence(words);
    const decoded = decodeRouterOsSentence(encoded);

    expect(decoded).not.toBeNull();
    expect(decoded?.words).toEqual(words);
    expect(decoded?.bytesRead).toBe(encoded.length);
  });

  it('returns null when buffer contains an incomplete sentence', () => {
    const encoded = encodeRouterOsSentence(['/system/resource/print']);
    expect(decodeRouterOsSentence(encoded.subarray(0, encoded.length - 1))).toBeNull();
  });

  it('encodes length prefixes correctly across boundaries', () => {
    expect(encodeRouterOsLength(0x05)).toEqual(Buffer.from([0x05]));
    expect(encodeRouterOsLength(0x100)).toHaveLength(2);
    expect(encodeRouterOsLength(0x5000)).toHaveLength(3);
  });

  it('detects version and reports version-specific capabilities', () => {
    expect(parseMajorVersion('7.16.2 (stable)')).toBe(7);
    expect(parseMajorVersion('6.49.15 (long-term)')).toBe(6);
    expect(parseMajorVersion('invalid')).toBeNull();

    const v6Caps = buildCapabilitiesForVersion(6, RouterProtocol.ROUTEROS_REST);
    expect(v6Caps.restApi).toBe(false);
    expect(v6Caps.wireguardSupported).toBe(false);
    expect(v6Caps.notes.length).toBeGreaterThan(0);

    const v7Caps = buildCapabilitiesForVersion(7, RouterProtocol.ROUTEROS_REST);
    expect(v7Caps.restApi).toBe(true);
    expect(v7Caps.wireguardSupported).toBe(true);
  });
});
