import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class PortalService {
  constructor(private readonly prisma: PrismaService) {}

  async getPortal(token: string) {
    if (!token || token.length < 32 || token.length > 128) {
      throw new NotFoundException('Portal not found');
    }

    const router = await this.prisma.router.findFirst({
      where: {
        portalToken: token,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        tenantId: true,
      },
    });

    if (!router) {
      throw new NotFoundException('Portal not found');
    }

    const packages = await this.prisma.package.findMany({
      where: {
        tenantId: router.tenantId,
        isActive: true,
        connectionType: 'HOTSPOT',
      },
      select: {
        id: true,
        name: true,
        description: true,
        priceKes: true,
        durationValue: true,
        durationUnit: true,
        downloadSpeedKbps: true,
        uploadSpeedKbps: true,
        dataAllowanceMb: true,
      },
      orderBy: {
        priceKes: 'asc',
      },
    });

    return {
      router: {
        id: router.id,
        name: router.name,
      },
      packages: packages.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        priceKes: Number(item.priceKes),
        durationValue: item.durationValue,
        durationUnit: item.durationUnit,
        downloadSpeedKbps: item.downloadSpeedKbps,
        uploadSpeedKbps: item.uploadSpeedKbps,
        dataAllowanceMb: item.dataAllowanceMb?.toString() ?? null,
      })),
    };
  }
}
