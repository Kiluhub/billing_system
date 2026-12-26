import { PrismaClient, BillingCycle, TenantSubscriptionStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const PERMISSIONS = [
  // Tenant & platform
  { code: 'TENANT_READ', module: 'tenants', description: 'View tenant profile and settings' },
  { code: 'TENANT_UPDATE', module: 'tenants', description: 'Update tenant profile and settings' },
  { code: 'PLATFORM_ADMIN', module: 'platform', description: 'Full platform super-admin access' },

  // Users & RBAC
  { code: 'USERS_READ', module: 'users', description: 'View users in tenant' },
  { code: 'USERS_CREATE', module: 'users', description: 'Create staff users in tenant' },
  { code: 'USERS_UPDATE', module: 'users', description: 'Update staff users in tenant' },
  { code: 'USERS_DELETE', module: 'users', description: 'Deactivate staff users in tenant' },

  // Audit
  { code: 'AUDIT_READ', module: 'audit', description: 'View audit logs' },

  // Future domain permissions (wired cleanly from Phase 1)
  { code: 'CUSTOMERS_READ', module: 'customers', description: 'View customers' },
  { code: 'CUSTOMERS_WRITE', module: 'customers', description: 'Create and manage customers' },
  { code: 'PACKAGES_READ', module: 'packages', description: 'View internet packages' },
  { code: 'PACKAGES_WRITE', module: 'packages', description: 'Create and manage internet packages' },
  { code: 'ROUTERS_READ', module: 'routers', description: 'View routers' },
  { code: 'ROUTERS_WRITE', module: 'routers', description: 'Register and manage routers' },
  { code: 'SUBSCRIPTIONS_READ', module: 'subscriptions', description: 'View subscriptions' },
  { code: 'SUBSCRIPTIONS_WRITE', module: 'subscriptions', description: 'Manage subscriptions' },
  { code: 'PAYMENTS_READ', module: 'payments', description: 'View payments and invoices' },
  { code: 'PAYMENTS_WRITE', module: 'payments', description: 'Configure payments and reconcile transactions' },
  { code: 'REPORTS_READ', module: 'reports', description: 'View revenue and usage reports' },
  { code: 'PORTAL_SELF', module: 'portal', description: 'Access customer self-service portal' },
];

async function upsertSystemRole(params: {
  code: string;
  name: string;
  description: string;
  isPlatformRole: boolean;
  permissionCodes: string[];
  permissionMap: Map<string, string>;
}) {
  const existing = await prisma.role.findFirst({
    where: { tenantId: null, code: params.code },
  });

  const role = existing
    ? await prisma.role.update({
        where: { id: existing.id },
        data: {
          name: params.name,
          description: params.description,
          isSystem: true,
          isPlatformRole: params.isPlatformRole,
        },
      })
    : await prisma.role.create({
        data: {
          tenantId: null,
          code: params.code,
          name: params.name,
          description: params.description,
          isSystem: true,
          isPlatformRole: params.isPlatformRole,
        },
      });

  for (const permCode of params.permissionCodes) {
    const permissionId = params.permissionMap.get(permCode);
    if (!permissionId) continue;
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId,
        },
      },
      update: {},
      create: {
        roleId: role.id,
        permissionId,
      },
    });
  }

  return role;
}

async function main() {
  console.log('Seeding permissions...');
  const permissionMap = new Map<string, string>();

  for (const perm of PERMISSIONS) {
    const record = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
    permissionMap.set(perm.code, record.id);
  }

  console.log('Seeding system roles...');
  const superAdminRole = await upsertSystemRole({
    code: 'SUPER_ADMIN',
    name: 'Platform Super Admin',
    description: 'Full platform ownership and cross-tenant administration',
    isPlatformRole: true,
    permissionCodes: PERMISSIONS.map((p) => p.code),
    permissionMap,
  });

  const ispAdminRole = await upsertSystemRole({
    code: 'ISP_ADMIN',
    name: 'ISP Administrator',
    description: 'Full control within a single ISP tenant',
    isPlatformRole: false,
    permissionCodes: [
      'TENANT_READ',
      'TENANT_UPDATE',
      'USERS_READ',
      'USERS_CREATE',
      'USERS_UPDATE',
      'USERS_DELETE',
      'AUDIT_READ',
      'CUSTOMERS_READ',
      'CUSTOMERS_WRITE',
      'PACKAGES_READ',
      'PACKAGES_WRITE',
      'ROUTERS_READ',
      'ROUTERS_WRITE',
      'SUBSCRIPTIONS_READ',
      'SUBSCRIPTIONS_WRITE',
      'PAYMENTS_READ',
      'PAYMENTS_WRITE',
      'REPORTS_READ',
    ],
    permissionMap,
  });

  await upsertSystemRole({
    code: 'ISP_STAFF',
    name: 'ISP Staff',
    description: 'Operational access within a single ISP tenant',
    isPlatformRole: false,
    permissionCodes: [
      'TENANT_READ',
      'USERS_READ',
      'CUSTOMERS_READ',
      'CUSTOMERS_WRITE',
      'PACKAGES_READ',
      'ROUTERS_READ',
      'SUBSCRIPTIONS_READ',
      'SUBSCRIPTIONS_WRITE',
      'PAYMENTS_READ',
      'REPORTS_READ',
    ],
    permissionMap,
  });

  await upsertSystemRole({
    code: 'CUSTOMER',
    name: 'Internet Customer',
    description: 'Self-service portal access for an internet subscriber',
    isPlatformRole: false,
    permissionCodes: ['PORTAL_SELF', 'PACKAGES_READ', 'SUBSCRIPTIONS_READ', 'PAYMENTS_READ'],
    permissionMap,
  });

  console.log('Seeding SaaS plans...');
  const starterPlan = await prisma.saaSPlan.upsert({
    where: { code: 'STARTER' },
    update: {},
    create: {
      code: 'STARTER',
      name: 'Starter',
      description: 'Ideal for small ISPs and hotspots getting started',
      priceMonthlyKes: 2500,
      priceAnnualKes: 25000,
      maxRouters: 3,
      maxCustomers: 300,
      maxStaff: 3,
      modules: ['HOTSPOT', 'PPPOE', 'PAYHERO', 'INVOICES'],
      sortOrder: 1,
    },
  });

  await prisma.saaSPlan.upsert({
    where: { code: 'PROFESSIONAL' },
    update: {},
    create: {
      code: 'PROFESSIONAL',
      name: 'Professional',
      description: 'Growing ISPs managing multiple sites and staff',
      priceMonthlyKes: 6500,
      priceAnnualKes: 65000,
      maxRouters: 15,
      maxCustomers: 2500,
      maxStaff: 15,
      modules: ['HOTSPOT', 'PPPOE', 'PAYHERO', 'INVOICES', 'RADIUS', 'REPORTS'],
      sortOrder: 2,
    },
  });

  await prisma.saaSPlan.upsert({
    where: { code: 'ENTERPRISE' },
    update: {},
    create: {
      code: 'ENTERPRISE',
      name: 'Enterprise',
      description: 'Large networks requiring high scale and full module access',
      priceMonthlyKes: 15000,
      priceAnnualKes: 150000,
      maxRouters: 100,
      maxCustomers: 25000,
      maxStaff: 100,
      modules: ['HOTSPOT', 'PPPOE', 'PAYHERO', 'INVOICES', 'RADIUS', 'REPORTS', 'AUDIT'],
      sortOrder: 3,
    },
  });

  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD;

  if (superAdminEmail && superAdminPassword) {
    console.log(`Seeding super admin account (${superAdminEmail})...`);
    const passwordHash = await bcrypt.hash(superAdminPassword, 12);
    await prisma.user.upsert({
      where: { email: superAdminEmail },
      update: {},
      create: {
        email: superAdminEmail,
        fullName: 'Platform Owner',
        passwordHash,
        roleId: superAdminRole.id,
        tenantId: null,
        status: 'ACTIVE',
      },
    });
  } else {
    console.log(
      'Skipping super admin user seed (set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD to create one).',
    );
  }

  // Optional demo ISP seed only when explicitly requested
  if (process.env.SEED_DEMO_TENANT === 'true') {
    const demoTenant = await prisma.tenant.upsert({
      where: { slug: 'demo-isp' },
      update: {},
      create: {
        name: 'Demo Fiber ISP',
        slug: 'demo-isp',
        contactEmail: 'admin@demo-isp.local',
        contactPhone: '+254700000001',
        status: 'ACTIVE',
      },
    });

    const existingSub = await prisma.tenantSubscription.findFirst({
      where: { tenantId: demoTenant.id },
    });

    if (!existingSub) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      await prisma.tenantSubscription.create({
        data: {
          tenantId: demoTenant.id,
          planId: starterPlan.id,
          billingCycle: BillingCycle.MONTHLY,
          status: TenantSubscriptionStatus.TRIALING,
          planNameSnapshot: starterPlan.name,
          priceSnapshotKes: starterPlan.priceMonthlyKes,
          maxRoutersSnap: starterPlan.maxRouters,
          maxCustomersSnap: starterPlan.maxCustomers,
          maxStaffSnap: starterPlan.maxStaff,
          startsAt: now,
          expiresAt,
        },
      });
    }

    const demoPassword = process.env.DEMO_ISP_ADMIN_PASSWORD || 'ChangeMe123!';
    const demoHash = await bcrypt.hash(demoPassword, 12);
    await prisma.user.upsert({
      where: { email: 'admin@demo-isp.local' },
      update: {},
      create: {
        tenantId: demoTenant.id,
        roleId: ispAdminRole.id,
        fullName: 'Demo ISP Admin',
        email: 'admin@demo-isp.local',
        passwordHash: demoHash,
        status: 'ACTIVE',
      },
    });
    console.log('Seeded optional demo tenant (slug: demo-isp, email: admin@demo-isp.local).');
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
