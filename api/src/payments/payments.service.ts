import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import {
  BillingMode,
  ConnectionType,
  CustomerStatus,
  PaymentProvider,
  PaymentStatus,
  SubscriptionStatus,
  RouterOperationStatus,
  RouterOperationType,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { ConfigurePayHeroDto } from './dto/configure-payhero.dto';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { RouterOperationsService } from '../router-integration/services/router-operations.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly routerOperations: RouterOperationsService,
  ) {}

  async getConfiguration(tenantId: string) {
    const config = await this.prisma.paymentConfiguration.findUnique({
      where: {
        tenantId_provider: {
          tenantId,
          provider: PaymentProvider.PAYHERO,
        },
      },
    });

    return {
      configured: Boolean(config),
      provider: PaymentProvider.PAYHERO,
      channelId: config?.channelId ?? null,
      callbackUrl: config?.callbackUrl ?? null,
      isActive: config?.isActive ?? false,
    };
  }

  async configurePayHero(tenantId: string, dto: ConfigurePayHeroDto) {
    await this.prisma.paymentConfiguration.upsert({
      where: {
        tenantId_provider: {
          tenantId,
          provider: PaymentProvider.PAYHERO,
        },
      },
      create: {
        tenantId,
        provider: PaymentProvider.PAYHERO,
        channelId: dto.channelId,
        callbackUrl: dto.callbackUrl || null,
        encryptedApiUsername: this.crypto.encrypt(dto.apiUsername),
        encryptedApiPassword: this.crypto.encrypt(dto.apiPassword),
        isActive: true,
      },
      update: {
        channelId: dto.channelId,
        callbackUrl: dto.callbackUrl || null,
        encryptedApiUsername: this.crypto.encrypt(dto.apiUsername),
        encryptedApiPassword: this.crypto.encrypt(dto.apiPassword),
        isActive: true,
      },
    });

    return {
      message: 'PayHero configuration saved securely.',
      configured: true,
    };
  }


  async listTransactions(
    tenantId: string,
    query: { status?: string; search?: string; page?: string },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = 25;
    const where: any = { tenantId };

    if (query.status && Object.values(PaymentStatus).includes(query.status as PaymentStatus)) {
      where.status = query.status as PaymentStatus;
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { reference: { contains: search, mode: 'insensitive' } },
        { externalReference: { contains: search, mode: 'insensitive' } },
        { mpesaReceipt: { contains: search, mode: 'insensitive' } },
        { phoneNumber: { contains: search, mode: 'insensitive' } },
        { customer: { fullName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        include: {
          customer: { select: { fullName: true, phone: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.payment.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    };
  }

  private normalizeKenyanPhone(phone: string): string {
    let value = phone.replace(/[\s\-]/g, '');

    if (value.startsWith('+254')) {
      value = `0${value.slice(4)}`;
    } else if (value.startsWith('254')) {
      value = `0${value.slice(3)}`;
    }

    if (!/^0[17]\d{8}$/.test(value)) {
      throw new BadRequestException(
        'Enter a valid Kenyan mobile number, for example 0712345678.',
      );
    }

    return value;
  }

  async createCheckout(token: string, dto: CreateCheckoutDto) {
    if (!token || token.length < 32 || token.length > 128) {
      throw new NotFoundException('Portal not found.');
    }

    const router = await this.prisma.router.findFirst({
      where: { portalToken: token, isActive: true },
      select: { id: true, name: true, tenantId: true },
    });

    if (!router) {
      throw new NotFoundException('Portal not found.');
    }

    const [pkg, config] = await Promise.all([
      this.prisma.package.findFirst({
        where: {
          id: dto.packageId,
          tenantId: router.tenantId,
          isActive: true,
          connectionType: ConnectionType.HOTSPOT,
        },
      }),
      this.prisma.paymentConfiguration.findUnique({
        where: {
          tenantId_provider: {
            tenantId: router.tenantId,
            provider: PaymentProvider.PAYHERO,
          },
        },
      }),
    ]);

    if (!pkg) {
      throw new NotFoundException('The selected package is unavailable.');
    }

    if (!config || !config.isActive || !config.channelId) {
      throw new BadRequestException(
        'M-Pesa payments are not configured for this ISP.',
      );
    }

    const amount = Number(pkg.priceKes);

    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) {
      throw new BadRequestException(
        'This package price must be a whole KES amount for STK checkout.',
      );
    }

    const phone = this.normalizeKenyanPhone(dto.phone);
    const reference = randomUUID();
    const idempotencyKey = randomUUID();
    const username = `wifi${randomBytes(8).toString('hex')}`;
    const password = randomBytes(12).toString('base64url');

    const records = await this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: {
          tenantId: router.tenantId,
          routerId: router.id,
          packageId: pkg.id,
          fullName: (dto.fullName?.trim() || 'Wi-Fi Customer'),
          phone,
          username,
          encryptedPassword: this.crypto.encrypt(password),
          connectionType: ConnectionType.HOTSPOT,
          billingMode: BillingMode.PREPAID,
          status: CustomerStatus.PENDING,
        },
      });

      const subscription = await tx.subscription.create({
        data: {
          tenantId: router.tenantId,
          customerId: customer.id,
          packageId: pkg.id,
          billingMode: BillingMode.PREPAID,
          status: SubscriptionStatus.PENDING,
          packageNameSnapshot: pkg.name,
          priceSnapshotKes: pkg.priceKes,
          durationValueSnapshot: pkg.durationValue,
          durationUnitSnapshot: pkg.durationUnit,
          downloadKbpsSnapshot: pkg.downloadSpeedKbps,
          uploadKbpsSnapshot: pkg.uploadSpeedKbps,
          dataAllowanceMbSnap: pkg.dataAllowanceMb,
          connectionTypeSnap: ConnectionType.HOTSPOT,
        },
      });

      const payment = await tx.payment.create({
        data: {
          tenantId: router.tenantId,
          customerId: customer.id,
          subscriptionId: subscription.id,
          reference,
          idempotencyKey,
          provider: PaymentProvider.PAYHERO,
          amountKes: pkg.priceKes,
          phoneNumber: phone,
          status: PaymentStatus.PENDING,
        },
      });

      return { customer, payment };
    });

    try {
      const usernameSecret = this.crypto.decrypt(config.encryptedApiUsername);
      const passwordSecret = this.crypto.decrypt(config.encryptedApiPassword);
      const basicAuth = Buffer.from(
        `${usernameSecret}:${passwordSecret}`,
      ).toString('base64');

      const response = await fetch(
        'https://backend.payhero.co.ke/api/v2/payments',
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount,
            phone_number: phone,
            channel_id: Number(config.channelId),
            provider: 'm-pesa',
            external_reference: reference,
            customer_name: (dto.fullName?.trim() || 'Wi-Fi Customer'),
            ...(config.callbackUrl ? { callback_url: config.callbackUrl } : {}),
          }),
        },
      );

      const result = (await response.json()) as Record<string, unknown>;

      if (!response.ok || result.success !== true) {
        throw new Error('PayHero did not accept the STK request.');
      }

      const providerReference = String(
        result.reference || result.CheckoutRequestID || '',
      );

      if (!providerReference) {
        throw new Error('PayHero did not return a transaction reference.');
      }

      await this.prisma.payment.update({
        where: { id: records.payment.id },
        data: {
          externalReference: providerReference,
          status: PaymentStatus.PROCESSING,
        },
      });

      return {
        message: 'STK push request accepted. Complete payment on your phone.',
        reference,
        status: 'PROCESSING',
      };
    } catch {
      await this.prisma.payment.update({
        where: { id: records.payment.id },
        data: {
          status: PaymentStatus.FAILED,
          failureReason: 'Unable to initiate PayHero STK checkout.',
        },
      });

      throw new BadGatewayException(
        'Could not initiate M-Pesa payment. Please try again.',
      );
    }
  }

  private addDuration(start: Date, value: number, unit: string): Date {
    const result = new Date(start);

    switch (unit) {
      case 'MINUTES':
        result.setMinutes(result.getMinutes() + value);
        break;
      case 'HOURS':
        result.setHours(result.getHours() + value);
        break;
      case 'DAYS':
        result.setDate(result.getDate() + value);
        break;
      case 'WEEKS':
        result.setDate(result.getDate() + value * 7);
        break;
      case 'MONTHS':
        result.setMonth(result.getMonth() + value);
        break;
      default:
        throw new BadRequestException('Unsupported package duration.');
    }

    return result;
  }

  private routerUptime(value: number, unit: string): string {
    switch (unit) {
      case 'MINUTES': return `${value}m`;
      case 'HOURS': return `${value}h`;
      case 'DAYS': return `${value}d`;
      case 'WEEKS': return `${value * 7}d`;
      case 'MONTHS': return `${value * 30}d`;
      default: throw new BadRequestException('Unsupported package duration.');
    }
  }

  async getCheckoutStatus(reference: string) {
    if (!reference || reference.length > 100) {
      throw new NotFoundException('Checkout not found.');
    }

    const payment = await this.prisma.payment.findUnique({
      where: { reference },
      include: {
        customer: true,
        subscription: {
          include: { package: true },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException('Checkout not found.');
    }

    if (payment.status === PaymentStatus.FAILED ||
        payment.status === PaymentStatus.CANCELLED) {
      return {
        reference,
        status: 'FAILED',
        message: 'The payment was not completed.',
      };
    }

    if (payment.status !== PaymentStatus.COMPLETED) {
      if (!payment.externalReference) {
        return { reference, status: 'PROCESSING' };
      }

      const config = await this.prisma.paymentConfiguration.findUnique({
        where: {
          tenantId_provider: {
            tenantId: payment.tenantId,
            provider: PaymentProvider.PAYHERO,
          },
        },
      });

      if (!config || !config.isActive) {
        throw new BadGatewayException('Payment verification is unavailable.');
      }

      const apiUsername = this.crypto.decrypt(config.encryptedApiUsername);
      const apiPassword = this.crypto.decrypt(config.encryptedApiPassword);
      const basicAuth = Buffer.from(`${apiUsername}:${apiPassword}`).toString('base64');

      const url = new URL(
        'https://backend.payhero.co.ke/api/v2/transaction-status',
      );
      url.searchParams.set('reference', payment.externalReference);

      let response: Response;
      try {
        response = await fetch(url.toString(), {
          method: 'GET',
          headers: { Authorization: `Basic ${basicAuth}` },
        });
      } catch {
        throw new BadGatewayException('Could not reach PayHero for verification.');
      }

      if (!response.ok) {
        throw new BadGatewayException('PayHero transaction verification failed.');
      }

      const raw = await response.json() as Record<string, any>;
      const result = (raw.data && typeof raw.data === 'object')
        ? raw.data as Record<string, any>
        : raw;

      const providerStatus = String(result.status || '').toUpperCase();

      if (providerStatus === 'FAILED') {
        await this.prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.FAILED,
            failureReason: 'PayHero reported that the transaction failed.',
          },
        });

        return {
          reference,
          status: 'FAILED',
          message: 'The M-Pesa transaction failed.',
        };
      }

      if (providerStatus !== 'SUCCESS') {
        return {
          reference,
          status: 'PROCESSING',
          message: 'Waiting for M-Pesa payment confirmation.',
        };
      }

      const paidAmount = Number(result.amount);
      const paidPhone = String(result.phone_number || '');

      if (
        !Number.isFinite(paidAmount) ||
        paidAmount !== Number(payment.amountKes) ||
        this.normalizeKenyanPhone(paidPhone) !== payment.phoneNumber
      ) {
        await this.prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.FAILED,
            failureReason: 'PayHero verification details did not match checkout.',
          },
        });

        return {
          reference,
          status: 'FAILED',
          message: 'Payment verification details did not match.',
        };
      }

      await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.COMPLETED,
          verifiedAt: new Date(),
          mpesaReceipt: result.provider_reference
            ? String(result.provider_reference)
            : null,
        },
      });
    }

    const operation = await this.prisma.routerOperation.findFirst({
      where: {
        tenantId: payment.tenantId,
        correlationId: payment.reference,
        type: RouterOperationType.CREATE_HOTSPOT_USER,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!operation) {
      const customer = payment.customer;
      const subscription = payment.subscription;

      if (!customer.routerId || !subscription) {
        throw new BadRequestException('Checkout is missing router or subscription details.');
      }

      const pkg = subscription.package;
      const limitBytesTotal = pkg.dataAllowanceMb
        ? (pkg.dataAllowanceMb * BigInt(1024 * 1024)).toString()
        : undefined;

      await this.routerOperations.enqueue({
        tenantId: payment.tenantId,
        routerId: customer.routerId,
        type: RouterOperationType.CREATE_HOTSPOT_USER,
        correlationId: payment.reference,
        payload: {
          customerId: customer.id,
          username: customer.username,
          connectionType: ConnectionType.HOTSPOT,
          profileName: pkg.routerProfileName || undefined,
          limitUptime: this.routerUptime(
            subscription.durationValueSnapshot,
            subscription.durationUnitSnapshot,
          ),
          ...(limitBytesTotal ? { limitBytesTotal } : {}),
          disabled: false,
          comment: `Paid portal checkout ${payment.reference}`,
        },
      });

      return {
        reference,
        status: 'PROVISIONING',
        message: 'Payment verified. Creating your Wi-Fi account.',
      };
    }

    if (operation.status === RouterOperationStatus.COMPLETED) {
      const now = new Date();
      const subscription = payment.subscription;

      if (!subscription) {
        throw new BadRequestException('Subscription record is missing.');
      }

      const expiresAt = this.addDuration(
        now,
        subscription.durationValueSnapshot,
        subscription.durationUnitSnapshot,
      );

      await this.prisma.$transaction([
        this.prisma.customer.update({
          where: { id: payment.customerId },
          data: { status: CustomerStatus.ACTIVE },
        }),
        this.prisma.subscription.update({
          where: { id: subscription.id },
          data: {
            status: SubscriptionStatus.ACTIVE,
            startsAt: now,
            expiresAt,
          },
        }),
      ]);

      if (!payment.customer.encryptedPassword) {
        throw new BadRequestException(
          'Wi-Fi account password is unavailable.',
        );
      }

      return {
        reference,
        status: 'ACTIVE',
        username: payment.customer.username,
        password: this.crypto.decrypt(payment.customer.encryptedPassword),
        message: 'Your Wi-Fi account is ready.',
      };
    }

    if (operation.status === RouterOperationStatus.FAILED) {
      return {
        reference,
        status: 'PROVISIONING_FAILED',
        message: 'Payment was received, but router setup needs attention.',
      };
    }

    return {
      reference,
      status: 'PROVISIONING',
      message: 'Payment verified. Preparing your Wi-Fi account.',
    };
  }

}
