import { Injectable } from '@nestjs/common';
import { Router, RouterProtocol } from '@prisma/client';
import { CryptoService } from '../../common/crypto/crypto.service';
import { RouterOsV6ApiAdapter } from '../adapters/routeros-v6-api.adapter';
import { RouterOsV7RestAdapter } from '../adapters/routeros-v7-rest.adapter';
import {
  IRouterAdapter,
  RouterConnectionTarget,
} from '../interfaces/router-adapter.interface';

@Injectable()
export class RouterConnectionService {
  constructor(
    private readonly cryptoService: CryptoService,
    private readonly v7RestAdapter: RouterOsV7RestAdapter,
    private readonly v6ApiAdapter: RouterOsV6ApiAdapter,
  ) {}

  getAdapter(protocol: RouterProtocol): IRouterAdapter {
    if (protocol === RouterProtocol.ROUTEROS_REST) {
      return this.v7RestAdapter;
    }
    return this.v6ApiAdapter;
  }

  /**
   * Decrypts credentials in memory strictly for outbound adapter execution.
   * Never serialize or log the returned object.
   */
  buildTarget(router: Router): RouterConnectionTarget {
    return {
      routerId: router.id,
      tenantId: router.tenantId,
      name: router.name,
      host: router.host,
      apiPort: router.apiPort,
      restPort: router.restPort,
      protocol: router.protocol,
      useTls: router.useTls,
      username: this.cryptoService.decrypt(router.encryptedUsername),
      password: this.cryptoService.decrypt(router.encryptedPassword),
    };
  }
}
