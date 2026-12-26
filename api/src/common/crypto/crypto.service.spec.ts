import { ConfigService } from '@nestjs/config';
import { InternalServerErrorException } from '@nestjs/common';
import { CryptoService } from './crypto.service';

describe('CryptoService', () => {
  const validKey = 'a'.repeat(64);

  const createService = (key: string | undefined) => {
    const config = {
      get: jest.fn((name: string) => (name === 'ENCRYPTION_KEY' ? key : undefined)),
    } as unknown as ConfigService;
    return new CryptoService(config);
  };

  it('rejects missing or invalid ENCRYPTION_KEY', () => {
    expect(() => createService(undefined)).toThrow();
    expect(() => createService('too-short')).toThrow();
    expect(() => createService('z'.repeat(64))).toThrow();
  });

  it('encrypts and decrypts secrets round-trip with random IVs', () => {
    const service = createService(validKey);
    const secret = 'mikrotik-router-password!#2026';

    const cipher1 = service.encrypt(secret);
    const cipher2 = service.encrypt(secret);

    expect(cipher1).not.toBe(secret);
    expect(cipher1).not.toBe(cipher2);
    expect(cipher1.startsWith('v1:')).toBe(true);
    expect(service.decrypt(cipher1)).toBe(secret);
    expect(service.decrypt(cipher2)).toBe(secret);
  });

  it('detects tampered ciphertext', () => {
    const service = createService(validKey);
    const encrypted = service.encrypt('super-secret');
    const parts = encrypted.split(':');
    parts[3] = Buffer.from('tampered-data').toString('base64');

    expect(() => service.decrypt(parts.join(':'))).toThrow(InternalServerErrorException);
  });

  it('hashes values deterministically with sha256', () => {
    const service = createService(validKey);
    expect(service.sha256('token-1')).toBe(service.sha256('token-1'));
    expect(service.sha256('token-1')).not.toBe(service.sha256('token-2'));
    expect(service.sha256('token-1')).toHaveLength(64);
  });
});
