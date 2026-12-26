import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const KEY_HEX_LENGTH = 64; // 32 bytes
const VERSION_PREFIX = 'v1';

@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(private readonly configService: ConfigService) {
    const keyHex = this.configService.get<string>('ENCRYPTION_KEY');
    if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex) || keyHex.length !== KEY_HEX_LENGTH) {
      throw new Error(
        'ENCRYPTION_KEY must be set to a valid 64-character hexadecimal string (32 bytes).',
      );
    }
    this.key = Buffer.from(keyHex, 'hex');
  }

  /**
   * Encrypts sensitive plaintext (router credentials, PayHero secrets) using AES-256-GCM.
   * Format: v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>
   */
  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [
      VERSION_PREFIX,
      iv.toString('base64'),
      authTag.toString('base64'),
      encrypted.toString('base64'),
    ].join(':');
  }

  decrypt(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
      throw new InternalServerErrorException('Invalid encrypted payload format');
    }

    const [, ivB64, authTagB64, ciphertextB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(authTagB64, 'base64');
    const ciphertext = Buffer.from(ciphertextB64, 'base64');

    try {
      const decipher = createDecipheriv(ALGORITHM, this.key, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      throw new InternalServerErrorException('Failed to decrypt secret payload');
    }
  }

  /**
   * One-way SHA-256 hash used for storing refresh tokens and idempotency digests.
   */
  sha256(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }
}
