import { HttpStatus, Injectable } from '@nestjs/common';
import { AreaUnit, FinancialPaymentStatus, FinancialTransactionType, Prisma } from '@prisma/client';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { toAcres, withSerializableRetry } from '../../common/utils/area';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  AccountingReportQueryDto,
  CounterpartyQueryDto,
  CreateCategoryDto,
  CreateCounterpartyDto,
  CreateFinancialAttachmentDto,
  CreateFinancialTransactionDto,
  FinancialTransactionQueryDto,
  UpdateCategoryDto,
  UpdateCounterpartyDto,
  UpdateFinancialTransactionDto,
} from './dto/accounting.dto';
import { FinancialStorageService } from './storage/financial-storage.service';

const transactionInclude = {
  farm: { select: { id: true, name: true } },
  field: { select: { id: true, name: true } },
  cropCycle: {
    select: {
      id: true,
      name: true,
      cultivationArea: true,
      areaUnit: true,
      crop: { select: { id: true, name: true } },
    },
  },
  expenseCategory: { select: { id: true, code: true, name: true } },
  incomeCategory: { select: { id: true, code: true, name: true } },
  counterparty: { select: { id: true, name: true, type: true } },
  attachments: {
    where: { deletedAt: null },
    select: {
      id: true,
      type: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true,
    },
  },
} satisfies Prisma.FinancialTransactionInclude;

@Injectable()
export class AccountingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: FinancialStorageService,
  ) {}

  createExpense(context: AuthContext, dto: CreateFinancialTransactionDto) {
    return this.createTransaction(context, FinancialTransactionType.EXPENSE, dto);
  }

  createIncome(context: AuthContext, dto: CreateFinancialTransactionDto) {
    return this.createTransaction(context, FinancialTransactionType.INCOME, dto);
  }

  async list(context: AuthContext, query: FinancialTransactionQueryDto) {
    const where = this.transactionWhere(context.organizationId, query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.financialTransaction.findMany({
        where,
        include: transactionInclude,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
      }),
      this.prisma.financialTransaction.count({ where }),
    ]);
    return {
      items: items.map(presentTransaction),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async get(context: AuthContext, transactionId: string) {
    const transaction = await this.prisma.financialTransaction.findFirst({
      where: { id: transactionId, organizationId: context.organizationId, deletedAt: null },
      include: transactionInclude,
    });
    if (!transaction) this.notFound();
    return presentTransaction(transaction);
  }

  async update(context: AuthContext, transactionId: string, dto: UpdateFinancialTransactionDto) {
    const updated = await withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const existing = await tx.financialTransaction.findFirst({
            where: { id: transactionId, organizationId: context.organizationId, deletedAt: null },
          });
          if (!existing) this.notFound();
          const amount = new Prisma.Decimal(dto.amount ?? existing.amount);
          const paidAmount = new Prisma.Decimal(dto.paidAmount ?? existing.paidAmount);
          this.validateMoney(amount, paidAmount);
          const relationship = await this.resolveRelationships(tx, context.organizationId, {
            farmId: dto.farmId ?? existing.farmId ?? undefined,
            fieldId: dto.fieldId ?? existing.fieldId ?? undefined,
            cropCycleId: dto.cropCycleId ?? existing.cropCycleId ?? undefined,
          });
          const expenseCategoryId =
            existing.type === FinancialTransactionType.EXPENSE
              ? (dto.expenseCategoryId ?? existing.expenseCategoryId ?? undefined)
              : undefined;
          const incomeCategoryId =
            existing.type === FinancialTransactionType.INCOME
              ? (dto.incomeCategoryId ?? existing.incomeCategoryId ?? undefined)
              : undefined;
          await this.requireCategory(
            tx,
            context.organizationId,
            existing.type,
            expenseCategoryId ?? incomeCategoryId,
          );
          if (dto.counterpartyId)
            await this.requireCounterparty(tx, context.organizationId, dto.counterpartyId);
          const transaction = await tx.financialTransaction.update({
            where: { id: transactionId },
            data: {
              ...relationship,
              expenseCategoryId,
              incomeCategoryId,
              counterpartyId: dto.counterpartyId,
              transactionDate: dto.transactionDate ? new Date(dto.transactionDate) : undefined,
              amount: dto.amount ? amount : undefined,
              paidAmount: dto.paidAmount !== undefined ? paidAmount : undefined,
              paymentStatus: paymentStatus(amount, paidAmount),
              paymentMethod: dto.paymentMethod,
              currency: dto.currency?.toUpperCase(),
              referenceNumber: dto.referenceNumber,
              title: dto.title,
              description: dto.description,
              notes: dto.notes,
              updatedByUserId: context.userId,
            },
            include: transactionInclude,
          });
          if (existing.cropActivityId) {
            await tx.cropActivity.update({
              where: { id: existing.cropActivityId },
              data: {
                activityDate: dto.transactionDate ? new Date(dto.transactionDate) : undefined,
                cost: amount,
                currency: dto.currency?.toUpperCase(),
                title: dto.title,
                description: dto.description,
              },
            });
          }
          return transaction;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
    await this.record(context, 'FINANCIAL_TRANSACTION_UPDATED', transactionId);
    return presentTransaction(updated);
  }

  async archive(context: AuthContext, transactionId: string) {
    const existing = await this.prisma.financialTransaction.findFirst({
      where: { id: transactionId, organizationId: context.organizationId, deletedAt: null },
      select: { id: true, source: true },
    });
    if (!existing) this.notFound();
    if (existing.source === 'CROP_ACTIVITY')
      throw new ApiException(
        'Archive the crop activity to remove its linked accounting cost',
        'ACCOUNTING_CROP_ACTIVITY_SOURCE_PROTECTED',
        HttpStatus.CONFLICT,
      );
    await this.prisma.financialTransaction.update({
      where: { id: transactionId },
      data: { deletedAt: new Date(), updatedByUserId: context.userId },
    });
    await this.record(context, 'FINANCIAL_TRANSACTION_ARCHIVED', transactionId);
  }

  async categories(context: AuthContext, type: FinancialTransactionType) {
    const where = {
      OR: [{ organizationId: null }, { organizationId: context.organizationId }],
      deletedAt: null,
      isActive: true,
    };
    return type === FinancialTransactionType.EXPENSE
      ? this.prisma.expenseCategory.findMany({
          where,
          orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        })
      : this.prisma.incomeCategory.findMany({
          where,
          orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        });
  }

  async createCategory(
    context: AuthContext,
    type: FinancialTransactionType,
    dto: CreateCategoryDto,
  ) {
    const data = {
      organizationId: context.organizationId,
      code: dto.code.toUpperCase(),
      name: dto.name,
      description: dto.description,
      createdByUserId: context.userId,
    };
    const category =
      type === FinancialTransactionType.EXPENSE
        ? await this.prisma.expenseCategory.create({ data })
        : await this.prisma.incomeCategory.create({ data });
    await this.record(context, 'ACCOUNTING_CATEGORY_CREATED', category.id, { type });
    return category;
  }

  async updateCategory(
    context: AuthContext,
    type: FinancialTransactionType,
    categoryId: string,
    dto: UpdateCategoryDto,
  ) {
    const category =
      type === FinancialTransactionType.EXPENSE
        ? await this.prisma.expenseCategory.findFirst({
            where: {
              id: categoryId,
              organizationId: context.organizationId,
              isSystem: false,
              deletedAt: null,
            },
          })
        : await this.prisma.incomeCategory.findFirst({
            where: {
              id: categoryId,
              organizationId: context.organizationId,
              isSystem: false,
              deletedAt: null,
            },
          });
    if (!category)
      throw new ApiException(
        'Custom category not found',
        'ACCOUNTING_CATEGORY_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    const data = { ...dto, code: dto.code?.toUpperCase() };
    const updated =
      type === FinancialTransactionType.EXPENSE
        ? await this.prisma.expenseCategory.update({ where: { id: categoryId }, data })
        : await this.prisma.incomeCategory.update({ where: { id: categoryId }, data });
    await this.record(context, 'ACCOUNTING_CATEGORY_UPDATED', categoryId, { type });
    return updated;
  }

  async archiveCategory(context: AuthContext, type: FinancialTransactionType, categoryId: string) {
    const category =
      type === FinancialTransactionType.EXPENSE
        ? await this.prisma.expenseCategory.findFirst({
            where: {
              id: categoryId,
              organizationId: context.organizationId,
              isSystem: false,
              deletedAt: null,
            },
          })
        : await this.prisma.incomeCategory.findFirst({
            where: {
              id: categoryId,
              organizationId: context.organizationId,
              isSystem: false,
              deletedAt: null,
            },
          });
    if (!category)
      throw new ApiException(
        'System categories cannot be removed',
        'ACCOUNTING_CATEGORY_PROTECTED',
        HttpStatus.CONFLICT,
      );
    if (type === FinancialTransactionType.EXPENSE)
      await this.prisma.expenseCategory.update({
        where: { id: categoryId },
        data: { deletedAt: new Date(), isActive: false },
      });
    else
      await this.prisma.incomeCategory.update({
        where: { id: categoryId },
        data: { deletedAt: new Date(), isActive: false },
      });
    await this.record(context, 'ACCOUNTING_CATEGORY_ARCHIVED', categoryId, { type });
  }

  async counterparties(context: AuthContext, query: CounterpartyQueryDto) {
    const items = await this.prisma.counterparty.findMany({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        type: query.type,
        name: query.search ? { contains: query.search, mode: 'insensitive' } : undefined,
      },
      orderBy: { name: 'asc' },
    });
    return items.map(publicCounterparty);
  }

  async createCounterparty(context: AuthContext, dto: CreateCounterpartyDto) {
    const item = await this.prisma.counterparty.create({
      data: { ...dto, organizationId: context.organizationId, createdByUserId: context.userId },
    });
    await this.record(context, 'COUNTERPARTY_CREATED', item.id);
    return publicCounterparty(item);
  }

  async updateCounterparty(context: AuthContext, id: string, dto: UpdateCounterpartyDto) {
    await this.requireCounterparty(this.prisma, context.organizationId, id);
    const item = await this.prisma.counterparty.update({ where: { id }, data: dto });
    await this.record(context, 'COUNTERPARTY_UPDATED', id);
    return publicCounterparty(item);
  }

  async archiveCounterparty(context: AuthContext, id: string) {
    await this.requireCounterparty(this.prisma, context.organizationId, id);
    await this.prisma.counterparty.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.record(context, 'COUNTERPARTY_ARCHIVED', id);
  }

  async summary(context: AuthContext, query: AccountingReportQueryDto) {
    const rows = await this.prisma.financialTransaction.groupBy({
      by: ['type'],
      where: this.reportWhere(context.organizationId, query),
      _sum: { amount: true, paidAmount: true },
    });
    return calculateSummary(
      rows.map((row) => ({
        type: row.type,
        amount: row._sum.amount ?? new Prisma.Decimal(0),
        paidAmount: row._sum.paidAmount ?? new Prisma.Decimal(0),
      })),
      query.currency.toUpperCase(),
    );
  }

  async farmProfitability(context: AuthContext, query: AccountingReportQueryDto) {
    const transactions = await this.reportTransactions(context.organizationId, query);
    const farms = new Map<
      string,
      { farmId: string; farmName: string; income: Prisma.Decimal; expenses: Prisma.Decimal }
    >();
    for (const item of transactions) {
      if (!item.farmId || !item.farm) continue;
      const row = farms.get(item.farmId) ?? {
        farmId: item.farmId,
        farmName: item.farm.name,
        income: new Prisma.Decimal(0),
        expenses: new Prisma.Decimal(0),
      };
      if (item.type === 'INCOME') row.income = row.income.add(item.amount);
      else row.expenses = row.expenses.add(item.amount);
      farms.set(item.farmId, row);
    }
    return [...farms.values()].map((row) => profitability(row, query.currency));
  }

  async cropProfitability(context: AuthContext, query: AccountingReportQueryDto) {
    const transactions = await this.reportTransactions(context.organizationId, query);
    const rows = new Map<
      string,
      {
        cropCycleId: string;
        cropCycleName: string;
        cropName: string;
        cultivationArea: Prisma.Decimal;
        areaUnit: string;
        income: Prisma.Decimal;
        expenses: Prisma.Decimal;
      }
    >();
    for (const item of transactions) {
      if (!item.cropCycleId || !item.cropCycle) continue;
      const cycle = item.cropCycle;
      const row = rows.get(item.cropCycleId) ?? {
        cropCycleId: item.cropCycleId,
        cropCycleName: cycle.name,
        cropName: cycle.crop.name,
        cultivationArea: cycle.cultivationArea,
        areaUnit: cycle.areaUnit,
        income: new Prisma.Decimal(0),
        expenses: new Prisma.Decimal(0),
      };
      if (item.type === 'INCOME') row.income = row.income.add(item.amount);
      else row.expenses = row.expenses.add(item.amount);
      rows.set(item.cropCycleId, row);
    }
    return [...rows.values()].map((row) => {
      const acres = toAcres(row.cultivationArea, row.areaUnit as AreaUnit);
      const base = profitability(row, query.currency);
      return {
        ...base,
        cropCycleId: row.cropCycleId,
        cropCycleName: row.cropCycleName,
        cropName: row.cropName,
        cultivationArea: money(row.cultivationArea),
        areaUnit: row.areaUnit,
        costPerArea: acres.gt(0) ? money(row.expenses.div(acres)) : null,
        revenuePerArea: acres.gt(0) ? money(row.income.div(acres)) : null,
        profitPerArea: acres.gt(0) ? money(row.income.minus(row.expenses).div(acres)) : null,
      };
    });
  }

  async expenseBreakdown(context: AuthContext, query: AccountingReportQueryDto) {
    const transactions = (await this.reportTransactions(context.organizationId, query)).filter(
      (item) => item.type === 'EXPENSE',
    );
    const rows = new Map<
      string,
      { categoryId: string; categoryName: string; amount: Prisma.Decimal }
    >();
    for (const item of transactions) {
      const category = item.expenseCategory!;
      const row = rows.get(category.id) ?? {
        categoryId: category.id,
        categoryName: category.name,
        amount: new Prisma.Decimal(0),
      };
      row.amount = row.amount.add(item.amount);
      rows.set(category.id, row);
    }
    return [...rows.values()].map((row) => ({
      ...row,
      amount: money(row.amount),
      currency: query.currency.toUpperCase(),
    }));
  }

  async monthly(context: AuthContext, query: AccountingReportQueryDto) {
    const rows = new Map<string, { income: Prisma.Decimal; expenses: Prisma.Decimal }>();
    for (const item of await this.reportTransactions(context.organizationId, query)) {
      const month = item.transactionDate.toISOString().slice(0, 7);
      const row = rows.get(month) ?? {
        income: new Prisma.Decimal(0),
        expenses: new Prisma.Decimal(0),
      };
      if (item.type === 'INCOME') row.income = row.income.add(item.amount);
      else row.expenses = row.expenses.add(item.amount);
      rows.set(month, row);
    }
    return [...rows.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, row]) => ({ month, ...profitability(row, query.currency) }));
  }

  async cashFlow(context: AuthContext, query: AccountingReportQueryDto) {
    const summary = await this.summary(context, query);
    return {
      currency: summary.currency,
      cashIn: summary.receivedIncome,
      cashOut: summary.paidExpenses,
      netCashFlow: money(new Prisma.Decimal(summary.receivedIncome).minus(summary.paidExpenses)),
    };
  }

  async exportCsv(context: AuthContext, query: FinancialTransactionQueryDto) {
    const items = await this.prisma.financialTransaction.findMany({
      where: this.transactionWhere(context.organizationId, query),
      include: transactionInclude,
      orderBy: { transactionDate: 'desc' },
      take: 5000,
    });
    const header = [
      'Date',
      'Type',
      'Category',
      'Title',
      'Farm',
      'Field',
      'Crop',
      'CropCycle',
      'Counterparty',
      'Amount',
      'Paid Amount',
      'Outstanding',
      'Currency',
      'Payment Method',
      'Payment Status',
      'Reference Number',
    ];
    const lines = [
      header,
      ...items.map((item) => [
        item.transactionDate.toISOString().slice(0, 10),
        item.type,
        (item.expenseCategory ?? item.incomeCategory)?.name ?? '',
        item.title,
        item.farm?.name ?? '',
        item.field?.name ?? '',
        item.cropCycle?.crop.name ?? '',
        item.cropCycle?.name ?? '',
        item.counterparty?.name ?? '',
        money(item.amount),
        money(item.paidAmount),
        money(item.amount.minus(item.paidAmount)),
        item.currency,
        item.paymentMethod,
        item.paymentStatus,
        item.referenceNumber ?? '',
      ]),
    ];
    await this.record(context, 'ACCOUNTING_TRANSACTIONS_EXPORTED', undefined, {
      count: items.length,
    });
    return lines.map((line) => line.map(csvCell).join(',')).join('\r\n');
  }

  async addAttachment(
    context: AuthContext,
    transactionId: string,
    dto: CreateFinancialAttachmentDto,
  ) {
    await this.requireTransaction(context.organizationId, transactionId);
    const stored = await this.storage.store(
      context.organizationId,
      dto.mimeType,
      dto.contentBase64,
    );
    try {
      const attachment = await this.prisma.financialAttachment.create({
        data: {
          organizationId: context.organizationId,
          financialTransactionId: transactionId,
          type: dto.type,
          originalName: dto.originalName,
          mimeType: dto.mimeType,
          ...stored,
          uploadedByUserId: context.userId,
        },
        select: {
          id: true,
          type: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
      });
      await this.record(context, 'FINANCIAL_ATTACHMENT_CREATED', attachment.id, { transactionId });
      return attachment;
    } catch (error) {
      await this.storage.remove(stored.storageKey);
      throw error;
    }
  }

  async attachments(context: AuthContext, transactionId: string) {
    await this.requireTransaction(context.organizationId, transactionId);
    return this.prisma.financialAttachment.findMany({
      where: {
        organizationId: context.organizationId,
        financialTransactionId: transactionId,
        deletedAt: null,
      },
      select: {
        id: true,
        type: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async attachmentContent(context: AuthContext, attachmentId: string) {
    const item = await this.prisma.financialAttachment.findFirst({
      where: { id: attachmentId, organizationId: context.organizationId, deletedAt: null },
      select: { storageKey: true, mimeType: true, originalName: true },
    });
    if (!item)
      throw new ApiException(
        'Attachment not found',
        'FINANCIAL_ATTACHMENT_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    try {
      return { ...item, content: await this.storage.read(item.storageKey) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      throw new ApiException(
        'Attachment not found',
        'FINANCIAL_ATTACHMENT_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    }
  }

  async deleteAttachment(context: AuthContext, attachmentId: string) {
    const item = await this.prisma.financialAttachment.findFirst({
      where: { id: attachmentId, organizationId: context.organizationId, deletedAt: null },
      select: { storageKey: true },
    });
    if (!item)
      throw new ApiException(
        'Attachment not found',
        'FINANCIAL_ATTACHMENT_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    await this.prisma.financialAttachment.update({
      where: { id: attachmentId },
      data: { deletedAt: new Date() },
    });
    await this.storage.remove(item.storageKey);
    await this.record(context, 'FINANCIAL_ATTACHMENT_DELETED', attachmentId);
  }

  private async createTransaction(
    context: AuthContext,
    type: FinancialTransactionType,
    dto: CreateFinancialTransactionDto,
  ) {
    const amount = new Prisma.Decimal(dto.amount);
    const paidAmount = new Prisma.Decimal(dto.paidAmount ?? 0);
    this.validateMoney(amount, paidAmount);
    if (dto.idempotencyKey) {
      const existing = await this.prisma.financialTransaction.findFirst({
        where: { organizationId: context.organizationId, idempotencyKey: dto.idempotencyKey },
        include: transactionInclude,
      });
      if (existing) return presentTransaction(existing);
    }
    let transaction;
    try {
      transaction = await this.prisma.$transaction(async (tx) => {
        const relationship = await this.resolveRelationships(tx, context.organizationId, dto);
        const categoryId = type === 'EXPENSE' ? dto.expenseCategoryId : dto.incomeCategoryId;
        await this.requireCategory(tx, context.organizationId, type, categoryId);
        if (dto.counterpartyId)
          await this.requireCounterparty(tx, context.organizationId, dto.counterpartyId);
        return tx.financialTransaction.create({
          data: {
            organizationId: context.organizationId,
            type,
            ...relationship,
            expenseCategoryId: type === 'EXPENSE' ? dto.expenseCategoryId : undefined,
            incomeCategoryId: type === 'INCOME' ? dto.incomeCategoryId : undefined,
            counterpartyId: dto.counterpartyId,
            transactionDate: new Date(dto.transactionDate),
            amount,
            paidAmount,
            currency: (dto.currency ?? 'INR').toUpperCase(),
            paymentMethod: dto.paymentMethod,
            paymentStatus: paymentStatus(amount, paidAmount),
            referenceNumber: dto.referenceNumber,
            title: dto.title,
            description: dto.description,
            notes: dto.notes,
            idempotencyKey: dto.idempotencyKey,
            createdByUserId: context.userId,
            updatedByUserId: context.userId,
          },
          include: transactionInclude,
        });
      });
    } catch (error) {
      if (
        dto.idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.financialTransaction.findFirst({
          where: { organizationId: context.organizationId, idempotencyKey: dto.idempotencyKey },
          include: transactionInclude,
        });
        if (existing) return presentTransaction(existing);
      }
      throw error;
    }
    await this.record(context, `FINANCIAL_${type}_CREATED`, transaction.id);
    return presentTransaction(transaction);
  }

  private transactionWhere(
    organizationId: string,
    query: FinancialTransactionQueryDto,
  ): Prisma.FinancialTransactionWhereInput {
    return {
      organizationId,
      deletedAt: null,
      type: query.type,
      farmId: query.farmId,
      fieldId: query.fieldId,
      cropCycleId: query.cropCycleId,
      counterpartyId: query.counterpartyId,
      paymentStatus: query.paymentStatus,
      paymentMethod: query.paymentMethod,
      OR: query.categoryId
        ? [{ expenseCategoryId: query.categoryId }, { incomeCategoryId: query.categoryId }]
        : query.search
          ? [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { referenceNumber: { contains: query.search, mode: 'insensitive' } },
            ]
          : undefined,
      transactionDate:
        query.from || query.to
          ? {
              gte: query.from ? new Date(query.from) : undefined,
              lte: query.to ? new Date(query.to) : undefined,
            }
          : undefined,
      amount:
        query.minAmount || query.maxAmount
          ? {
              gte: query.minAmount ? new Prisma.Decimal(query.minAmount) : undefined,
              lte: query.maxAmount ? new Prisma.Decimal(query.maxAmount) : undefined,
            }
          : undefined,
    };
  }

  private async reportTransactions(organizationId: string, query: AccountingReportQueryDto) {
    return this.prisma.financialTransaction.findMany({
      where: this.reportWhere(organizationId, query),
      include: {
        farm: { select: { id: true, name: true } },
        cropCycle: {
          select: {
            id: true,
            name: true,
            cultivationArea: true,
            areaUnit: true,
            crop: { select: { name: true } },
          },
        },
        expenseCategory: { select: { id: true, name: true } },
      },
    });
  }

  private reportWhere(
    organizationId: string,
    query: AccountingReportQueryDto,
  ): Prisma.FinancialTransactionWhereInput {
    return {
      organizationId,
      deletedAt: null,
      currency: query.currency.toUpperCase(),
      farmId: query.farmId,
      fieldId: query.fieldId,
      cropCycleId: query.cropCycleId,
      transactionDate:
        query.from || query.to
          ? {
              gte: query.from ? new Date(query.from) : undefined,
              lte: query.to ? new Date(query.to) : undefined,
            }
          : undefined,
    };
  }

  private async resolveRelationships(
    tx: Prisma.TransactionClient,
    organizationId: string,
    ids: { farmId?: string; fieldId?: string; cropCycleId?: string },
  ) {
    if (ids.cropCycleId) {
      const cycle = await tx.cropCycle.findFirst({
        where: { id: ids.cropCycleId, organizationId, deletedAt: null },
        select: { id: true, farmId: true, fieldId: true },
      });
      if (!cycle) this.relationshipError();
      if (
        (ids.farmId && ids.farmId !== cycle.farmId) ||
        (ids.fieldId && ids.fieldId !== cycle.fieldId)
      )
        this.relationshipError();
      return { farmId: cycle.farmId, fieldId: cycle.fieldId, cropCycleId: cycle.id };
    }
    if (ids.fieldId) {
      const field = await tx.field.findFirst({
        where: { id: ids.fieldId, organizationId, deletedAt: null },
        select: { id: true, farmId: true },
      });
      if (!field) this.relationshipError();
      if (ids.farmId && ids.farmId !== field.farmId) this.relationshipError();
      return { farmId: field.farmId, fieldId: field.id, cropCycleId: null };
    }
    if (ids.farmId) {
      const farm = await tx.farm.findFirst({
        where: { id: ids.farmId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!farm) this.relationshipError();
      return { farmId: farm.id, fieldId: null, cropCycleId: null };
    }
    return { farmId: null, fieldId: null, cropCycleId: null };
  }

  private async requireCategory(
    tx: Prisma.TransactionClient,
    organizationId: string,
    type: FinancialTransactionType,
    id?: string,
  ) {
    if (!id)
      throw new ApiException(
        `${type === 'EXPENSE' ? 'Expense' : 'Income'} category is required`,
        'ACCOUNTING_CATEGORY_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    const where = {
      id,
      deletedAt: null,
      isActive: true,
      OR: [{ organizationId: null }, { organizationId }],
    };
    const category =
      type === 'EXPENSE'
        ? await tx.expenseCategory.findFirst({ where })
        : await tx.incomeCategory.findFirst({ where });
    if (!category)
      throw new ApiException(
        'Category not found',
        'ACCOUNTING_CATEGORY_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
  }

  private async requireCounterparty(
    tx: Pick<Prisma.TransactionClient, 'counterparty'>,
    organizationId: string,
    id: string,
  ) {
    const item = await tx.counterparty.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!item)
      throw new ApiException(
        'Counterparty not found',
        'COUNTERPARTY_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
  }

  private async requireTransaction(organizationId: string, id: string) {
    const item = await this.prisma.financialTransaction.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!item) this.notFound();
    return item;
  }

  private validateMoney(amount: Prisma.Decimal, paidAmount: Prisma.Decimal) {
    if (!amount.gt(0) || paidAmount.lt(0) || paidAmount.gt(amount))
      throw new ApiException(
        'Paid amount must be between zero and the transaction amount',
        'ACCOUNTING_AMOUNT_INVALID',
        HttpStatus.BAD_REQUEST,
      );
  }
  private relationshipError(): never {
    throw new ApiException(
      'Farm, field or crop cycle relationship is invalid',
      'ACCOUNTING_RELATIONSHIP_INVALID',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
  private notFound(): never {
    throw new ApiException(
      'Financial transaction not found',
      'FINANCIAL_TRANSACTION_NOT_FOUND',
      HttpStatus.NOT_FOUND,
    );
  }
  private record(
    context: AuthContext,
    action: string,
    entityId?: string,
    metadata?: Prisma.InputJsonValue,
  ) {
    const entityType = action.includes('CATEGORY')
      ? 'AccountingCategory'
      : action.includes('COUNTERPARTY')
        ? 'Counterparty'
        : action.includes('ATTACHMENT')
          ? 'FinancialAttachment'
          : 'FinancialTransaction';
    return this.audit.record({
      action,
      entityType,
      entityId,
      organizationId: context.organizationId,
      actorUserId: context.userId,
      metadata,
    });
  }
}

function paymentStatus(amount: Prisma.Decimal, paid: Prisma.Decimal) {
  return paid.eq(0)
    ? FinancialPaymentStatus.UNPAID
    : paid.eq(amount)
      ? FinancialPaymentStatus.PAID
      : FinancialPaymentStatus.PARTIALLY_PAID;
}
function money(value: Prisma.Decimal.Value) {
  return new Prisma.Decimal(value).toDecimalPlaces(2).toFixed(2);
}
function calculateSummary(
  items: Array<{
    type: FinancialTransactionType;
    amount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
  }>,
  currency: string,
) {
  let income = new Prisma.Decimal(0),
    expenses = new Prisma.Decimal(0),
    received = new Prisma.Decimal(0),
    paid = new Prisma.Decimal(0);
  for (const item of items) {
    if (item.type === 'INCOME') {
      income = income.add(item.amount);
      received = received.add(item.paidAmount);
    } else {
      expenses = expenses.add(item.amount);
      paid = paid.add(item.paidAmount);
    }
  }
  const net = income.minus(expenses);
  return {
    currency,
    grossIncome: money(income),
    totalExpenses: money(expenses),
    netProfit: money(net),
    receivables: money(income.minus(received)),
    payables: money(expenses.minus(paid)),
    receivedIncome: money(received),
    paidExpenses: money(paid),
    profitMargin: income.gt(0)
      ? income.minus(expenses).div(income).mul(100).toDecimalPlaces(2).toFixed(2)
      : null,
  };
}
function profitability(
  row: { income: Prisma.Decimal; expenses: Prisma.Decimal },
  currency: string,
) {
  const profit = row.income.minus(row.expenses);
  return {
    ...row,
    income: money(row.income),
    expenses: money(row.expenses),
    profit: money(profit),
    currency: currency.toUpperCase(),
    profitMargin: row.income.gt(0)
      ? profit.div(row.income).mul(100).toDecimalPlaces(2).toFixed(2)
      : null,
  };
}
function presentTransaction<
  T extends {
    amount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    attachments?: unknown;
    [key: string]: unknown;
  },
>(item: T) {
  return {
    ...item,
    amount: money(item.amount),
    paidAmount: money(item.paidAmount),
    outstanding: money(item.amount.minus(item.paidAmount)),
  };
}
function publicCounterparty<T extends { taxIdentifier?: string | null; [key: string]: unknown }>(
  item: T,
) {
  const { taxIdentifier, ...publicData } = item;
  return { ...publicData, hasTaxIdentifier: Boolean(taxIdentifier) };
}
function csvCell(value: unknown) {
  let text = String(value ?? '');
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
