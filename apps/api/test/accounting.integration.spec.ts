import {
  AreaUnit,
  CropCycleStatus,
  CropSeason,
  FarmStatus,
  FieldStatus,
  FinancialPaymentMethod,
  OrganizationType,
} from '@prisma/client';
import type { AuthContext } from '../src/common/interfaces/auth-context.interface';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { AccountingService } from '../src/modules/accounting/accounting.service';
import { AuditService } from '../src/modules/audit/audit.service';
import type { FinancialStorageService } from '../src/modules/accounting/storage/financial-storage.service';

describe('Accounting database integration', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const storage = {} as FinancialStorageService;
  const accounting = new AccountingService(prisma, audit, storage);
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let context: AuthContext;
  let farmId: string;
  let fieldId: string;
  let cropCycleId: string;

  beforeAll(async () => {
    await prisma.$connect();
    const user = await prisma.user.create({
      data: {
        email: `accounting-${suffix}@example.test`,
        firstName: 'Raj',
        lastName: 'Farmer',
        passwordHash: 'not-used',
      },
    });
    const organization = await prisma.organization.create({
      data: {
        name: `Raj Green Farms ${suffix}`,
        type: OrganizationType.FARMER,
        createdByUserId: user.id,
      },
    });
    const member = await prisma.organizationMember.create({
      data: { organizationId: organization.id, userId: user.id },
    });
    context = {
      userId: user.id,
      organizationId: organization.id,
      memberId: member.id,
      roles: ['ORGANIZATION_OWNER'],
      permissions: [],
    };
    const farm = await prisma.farm.create({
      data: {
        organizationId: organization.id,
        name: 'Green Valley Farm',
        code: `GV-${suffix}`,
        totalArea: '10',
        areaUnit: AreaUnit.ACRE,
        state: 'Haryana',
        status: FarmStatus.ACTIVE,
        createdByUserId: user.id,
      },
    });
    farmId = farm.id;
    const field = await prisma.field.create({
      data: {
        organizationId: organization.id,
        farmId: farm.id,
        name: 'North Field',
        code: `NF-${suffix}`,
        area: '5',
        areaUnit: AreaUnit.ACRE,
        status: FieldStatus.ACTIVE,
        createdByUserId: user.id,
      },
    });
    fieldId = field.id;
    const wheat = await prisma.crop.findUniqueOrThrow({ where: { code: 'WHEAT' } });
    const cycle = await prisma.cropCycle.create({
      data: {
        organizationId: organization.id,
        farmId: farm.id,
        fieldId: field.id,
        cropId: wheat.id,
        name: 'Wheat 2026-27',
        season: CropSeason.RABI,
        seasonYear: '2026-27',
        sowingDate: new Date('2026-11-01'),
        status: CropCycleStatus.ACTIVE,
        cultivationArea: '5',
        areaUnit: AreaUnit.ACRE,
        createdByUserId: user.id,
      },
    });
    cropCycleId = cycle.id;
  });

  afterAll(async () => {
    if (context) {
      await prisma.auditLog.deleteMany({ where: { organizationId: context.organizationId } });
      await prisma.financialAttachment.deleteMany({
        where: { organizationId: context.organizationId },
      });
      await prisma.financialTransaction.deleteMany({
        where: { organizationId: context.organizationId },
      });
      await prisma.cropCycle.deleteMany({ where: { organizationId: context.organizationId } });
      await prisma.field.deleteMany({ where: { organizationId: context.organizationId } });
      await prisma.farm.deleteMany({ where: { organizationId: context.organizationId } });
      await prisma.organizationMember.deleteMany({
        where: { organizationId: context.organizationId },
      });
      await prisma.organization.delete({ where: { id: context.organizationId } });
      await prisma.user.delete({ where: { id: context.userId } });
    }
    await prisma.$disconnect();
  });

  it('persists the Prompt 006 scenario and reports exact Decimal profitability', async () => {
    const expenseRows = [
      ['SEEDS', 'Seeds', '8000', '8000'],
      ['FERTILIZER', 'Fertilizer', '12500', '12500'],
      ['IRRIGATION', 'Irrigation', '5000', '5000'],
      ['LABOUR', 'Labour', '18000', '15000'],
      ['MACHINERY', 'Machinery', '7500', '7500'],
      ['OTHER', 'Other', '2000', '2000'],
    ] as const;
    for (const [code, title, amount, paidAmount] of expenseRows) {
      const category = await prisma.expenseCategory.findFirstOrThrow({
        where: { organizationId: null, code },
      });
      await accounting.createExpense(context, {
        cropCycleId,
        expenseCategoryId: category.id,
        transactionDate: '2026-12-01',
        amount,
        paidAmount,
        paymentMethod: FinancialPaymentMethod.BANK_TRANSFER,
        title,
        idempotencyKey: `${suffix}-expense-${code}`,
      });
    }
    const incomeRows = [
      ['CROP_SALE', 'Wheat Sale', '112000', '90000'],
      ['BYPRODUCT_SALE', 'Byproduct Sale', '8000', '8000'],
    ] as const;
    for (const [code, title, amount, paidAmount] of incomeRows) {
      const category = await prisma.incomeCategory.findFirstOrThrow({
        where: { organizationId: null, code },
      });
      await accounting.createIncome(context, {
        cropCycleId,
        incomeCategoryId: category.id,
        transactionDate: '2027-04-20',
        amount,
        paidAmount,
        paymentMethod: FinancialPaymentMethod.BANK_TRANSFER,
        title,
        idempotencyKey: `${suffix}-income-${code}`,
      });
    }

    await expect(accounting.summary(context, { currency: 'INR' })).resolves.toEqual(
      expect.objectContaining({
        grossIncome: '120000.00',
        totalExpenses: '53000.00',
        netProfit: '67000.00',
        receivables: '22000.00',
        payables: '3000.00',
      }),
    );
    await expect(
      accounting.cropProfitability(context, { cropCycleId, currency: 'INR' }),
    ).resolves.toEqual([
      expect.objectContaining({
        cropCycleId,
        cultivationArea: '5.00',
        areaUnit: 'ACRE',
        costPerArea: '10600.00',
        revenuePerArea: '24000.00',
        profitPerArea: '13400.00',
      }),
    ]);
    await expect(
      prisma.financialTransaction.count({
        where: { organizationId: context.organizationId, cropCycleId },
      }),
    ).resolves.toBe(8);

    const idempotentCategory = await prisma.expenseCategory.findFirstOrThrow({
      where: { organizationId: null, code: 'SEEDS' },
    });
    await accounting.createExpense(context, {
      cropCycleId,
      expenseCategoryId: idempotentCategory.id,
      transactionDate: '2026-12-01',
      amount: '8000',
      paidAmount: '8000',
      paymentMethod: FinancialPaymentMethod.BANK_TRANSFER,
      title: 'Seeds duplicate retry',
      idempotencyKey: `${suffix}-expense-SEEDS`,
    });
    await expect(
      prisma.financialTransaction.count({
        where: { organizationId: context.organizationId, cropCycleId },
      }),
    ).resolves.toBe(8);
  });

  it('keeps all persisted relationships inside the authenticated tenant', async () => {
    const transactions = await accounting.list(context, {
      page: 1,
      limit: 20,
      sortBy: 'transactionDate',
      sortOrder: 'asc',
      farmId,
      fieldId,
      cropCycleId,
    });
    expect(transactions.items).toHaveLength(8);
    expect(
      transactions.items.every(
        (item) =>
          item.organizationId === context.organizationId &&
          item.farmId === farmId &&
          item.fieldId === fieldId &&
          item.cropCycleId === cropCycleId,
      ),
    ).toBe(true);
  });
});
