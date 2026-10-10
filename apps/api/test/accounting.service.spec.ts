import {
  FinancialPaymentMethod,
  FinancialPaymentStatus,
  FinancialTransactionType,
  Prisma,
} from '@prisma/client';
import type { AuthContext } from '../src/common/interfaces/auth-context.interface';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { AuditService } from '../src/modules/audit/audit.service';
import { AccountingService } from '../src/modules/accounting/accounting.service';
import type { FinancialStorageService } from '../src/modules/accounting/storage/financial-storage.service';

describe('AccountingService', () => {
  const context: AuthContext = {
    userId: 'user-a',
    memberId: 'member-a',
    organizationId: 'organization-a',
    roles: ['ORGANIZATION_OWNER'],
    permissions: [],
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const storage = { store: jest.fn(), read: jest.fn(), remove: jest.fn() };
  let prisma: ReturnType<typeof mockPrisma>;
  let service: AccountingService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrisma();
    service = new AccountingService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      storage as unknown as FinancialStorageService,
    );
  });

  it.each([
    ['0', FinancialPaymentStatus.UNPAID],
    ['400.00', FinancialPaymentStatus.PARTIALLY_PAID],
    ['1000.00', FinancialPaymentStatus.PAID],
  ])('derives %s paid as %s when an expense is created', async (paidAmount, status) => {
    prisma.expenseCategory.findFirst.mockResolvedValue({ id: 'category-a' });
    prisma.financialTransaction.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(transaction({ ...data, paymentStatus: status })),
    );

    const result = await service.createExpense(context, {
      transactionDate: '2026-10-06',
      amount: '1000.00',
      paidAmount,
      expenseCategoryId: 'category-a',
      paymentMethod: FinancialPaymentMethod.CASH,
      title: 'Seed purchase',
    });

    expect(result).toEqual(
      expect.objectContaining({
        amount: '1000.00',
        paidAmount: new Prisma.Decimal(paidAmount).toFixed(2),
        paymentStatus: status,
      }),
    );
    expect(prisma.financialTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: context.organizationId,
          paymentStatus: status,
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'FINANCIAL_EXPENSE_CREATED' }),
    );
  });

  it('rejects a paid amount above the transaction total', async () => {
    await expect(
      service.createExpense(context, {
        transactionDate: '2026-10-06',
        amount: '100.00',
        paidAmount: '100.01',
        expenseCategoryId: 'category-a',
        paymentMethod: FinancialPaymentMethod.CASH,
        title: 'Invalid payment',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'ACCOUNTING_AMOUNT_INVALID' }),
      status: 400,
    });
  });

  it('derives and validates the farm relationship from a tenant-owned field', async () => {
    prisma.field.findFirst.mockResolvedValue({ id: 'field-a', farmId: 'farm-a' });
    prisma.expenseCategory.findFirst.mockResolvedValue({ id: 'category-a' });
    prisma.financialTransaction.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) => Promise.resolve(transaction(data)),
    );

    await service.createExpense(context, {
      fieldId: 'field-a',
      transactionDate: '2026-10-06',
      amount: '250.00',
      expenseCategoryId: 'category-a',
      paymentMethod: FinancialPaymentMethod.UPI,
      title: 'Field labour',
    });

    expect(prisma.field.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: 'organization-a' }),
      }),
    );
    expect(prisma.financialTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ farmId: 'farm-a', fieldId: 'field-a' }),
      }),
    );
  });

  it('rejects a crop cycle outside the authenticated organization', async () => {
    prisma.cropCycle.findFirst.mockResolvedValue(null);

    await expect(
      service.createExpense(context, {
        cropCycleId: '55555555-5555-4555-8555-555555555555',
        transactionDate: '2026-10-06',
        amount: '250.00',
        expenseCategoryId: 'category-a',
        paymentMethod: FinancialPaymentMethod.CASH,
        title: 'Cross-tenant attempt',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'ACCOUNTING_RELATIONSHIP_INVALID' }),
      status: 422,
    });
  });

  it('calculates organization summary without crossing tenant or currency boundaries', async () => {
    prisma.financialTransaction.groupBy.mockResolvedValue([
      {
        type: FinancialTransactionType.INCOME,
        _sum: { amount: new Prisma.Decimal('2000'), paidAmount: new Prisma.Decimal('1500') },
      },
      {
        type: FinancialTransactionType.EXPENSE,
        _sum: { amount: new Prisma.Decimal('800'), paidAmount: new Prisma.Decimal('300') },
      },
    ]);

    await expect(service.summary(context, { currency: 'INR' })).resolves.toEqual({
      currency: 'INR',
      grossIncome: '2000.00',
      totalExpenses: '800.00',
      netProfit: '1200.00',
      receivables: '500.00',
      payables: '500.00',
      receivedIncome: '1500.00',
      paidExpenses: '300.00',
      profitMargin: '60.00',
    });
    expect(prisma.financialTransaction.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: 'organization-a', currency: 'INR' }),
      }),
    );
  });

  it('neutralizes spreadsheet formulas in CSV exports', async () => {
    prisma.financialTransaction.findMany.mockResolvedValue([
      transaction({ title: '=HYPERLINK("https://malicious.test")' }),
    ]);
    const csv = await service.exportCsv(context, transactionQuery());

    expect(csv).toContain("'=HYPERLINK");
    expect(csv).not.toContain('"=HYPERLINK');
  });

  it('calculates the five-acre manual profitability scenario with Decimal arithmetic', async () => {
    const cropCycle = {
      id: 'crop-cycle-a',
      name: 'Wheat 2026-27',
      cultivationArea: new Prisma.Decimal('5'),
      areaUnit: 'ACRE',
      crop: { name: 'Wheat' },
    };
    prisma.financialTransaction.findMany.mockResolvedValue([
      {
        type: FinancialTransactionType.EXPENSE,
        amount: new Prisma.Decimal('53000'),
        paidAmount: new Prisma.Decimal('50000'),
        cropCycleId: cropCycle.id,
        cropCycle,
        farmId: 'farm-a',
        farm: { id: 'farm-a', name: 'Green Valley Farm' },
        expenseCategory: { id: 'expense-a', name: 'Farm costs' },
        transactionDate: new Date('2026-10-06'),
      },
      {
        type: FinancialTransactionType.INCOME,
        amount: new Prisma.Decimal('120000'),
        paidAmount: new Prisma.Decimal('98000'),
        cropCycleId: cropCycle.id,
        cropCycle,
        farmId: 'farm-a',
        farm: { id: 'farm-a', name: 'Green Valley Farm' },
        expenseCategory: null,
        transactionDate: new Date('2026-10-07'),
      },
    ]);
    prisma.financialTransaction.groupBy.mockResolvedValue([
      {
        type: FinancialTransactionType.EXPENSE,
        _sum: {
          amount: new Prisma.Decimal('53000'),
          paidAmount: new Prisma.Decimal('50000'),
        },
      },
      {
        type: FinancialTransactionType.INCOME,
        _sum: {
          amount: new Prisma.Decimal('120000'),
          paidAmount: new Prisma.Decimal('98000'),
        },
      },
    ]);

    await expect(service.summary(context, { currency: 'INR' })).resolves.toEqual(
      expect.objectContaining({
        grossIncome: '120000.00',
        totalExpenses: '53000.00',
        netProfit: '67000.00',
        receivables: '22000.00',
        payables: '3000.00',
      }),
    );
    await expect(service.cropProfitability(context, { currency: 'INR' })).resolves.toEqual([
      expect.objectContaining({
        income: '120000.00',
        expenses: '53000.00',
        profit: '67000.00',
        costPerArea: '10600.00',
        revenuePerArea: '24000.00',
        profitPerArea: '13400.00',
      }),
    ]);
  });

  it('protects system categories from tenant deletion', async () => {
    prisma.expenseCategory.findFirst.mockResolvedValue(null);

    await expect(
      service.archiveCategory(context, FinancialTransactionType.EXPENSE, 'system-category'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'ACCOUNTING_CATEGORY_PROTECTED' }),
      status: 409,
    });
  });

  it('does not expose attachments from another organization', async () => {
    prisma.financialTransaction.findFirst.mockResolvedValue(null);
    await expect(service.attachments(context, 'foreign-transaction')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'FINANCIAL_TRANSACTION_NOT_FOUND' }),
      status: 404,
    });
    expect(prisma.financialAttachment.findMany).not.toHaveBeenCalled();
  });
});

function mockPrisma() {
  const prisma = {
    financialTransaction: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      groupBy: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    expenseCategory: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    incomeCategory: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    counterparty: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    cropCycle: { findFirst: jest.fn() },
    field: { findFirst: jest.fn() },
    farm: { findFirst: jest.fn() },
    financialAttachment: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((operation: unknown) =>
    typeof operation === 'function'
      ? operation(prisma)
      : Promise.all(operation as Promise<unknown>[]),
  );
  return prisma;
}

function transaction(overrides: Record<string, unknown> = {}) {
  const amount = new Prisma.Decimal(String(overrides.amount ?? '1000'));
  const paidAmount = new Prisma.Decimal(String(overrides.paidAmount ?? '0'));
  return {
    id: 'transaction-a',
    organizationId: 'organization-a',
    type: FinancialTransactionType.EXPENSE,
    farmId: null,
    fieldId: null,
    cropCycleId: null,
    cropActivityId: null,
    expenseCategoryId: 'category-a',
    incomeCategoryId: null,
    counterpartyId: null,
    transactionDate: new Date('2026-10-06'),
    currency: 'INR',
    paymentMethod: FinancialPaymentMethod.CASH,
    paymentStatus: FinancialPaymentStatus.UNPAID,
    referenceNumber: null,
    title: 'Farm expense',
    description: null,
    notes: null,
    source: 'MANUAL',
    idempotencyKey: null,
    createdByUserId: 'user-a',
    updatedByUserId: 'user-a',
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    farm: null,
    field: null,
    cropCycle: null,
    expenseCategory: { id: 'category-a', code: 'OTHER', name: 'Other' },
    incomeCategory: null,
    counterparty: null,
    attachments: [],
    ...overrides,
    amount,
    paidAmount,
  };
}

function transactionQuery() {
  return { page: 1, limit: 20, sortBy: 'transactionDate' as const, sortOrder: 'desc' as const };
}
