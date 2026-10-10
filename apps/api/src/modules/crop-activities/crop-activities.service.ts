import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CropCycleStatus,
  FinancialPaymentMethod,
  FinancialPaymentStatus,
  FinancialTransactionSource,
  FinancialTransactionType,
  Prisma,
} from '@prisma/client';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateCropActivityDto,
  CropActivityQueryDto,
  UpdateCropActivityDto,
} from './dto/crop-activity.dto';

@Injectable()
export class CropActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(context: AuthContext, cropCycleId: string, query: CropActivityQueryDto) {
    await this.requireCycle(context.organizationId, cropCycleId);
    const where: Prisma.CropActivityWhereInput = {
      organizationId: context.organizationId,
      cropCycleId,
      deletedAt: null,
      type: query.type,
      activityDate:
        query.from || query.to
          ? {
              gte: query.from ? new Date(query.from) : undefined,
              lte: query.to ? new Date(query.to) : undefined,
            }
          : undefined,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.cropActivity.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ activityDate: 'desc' }, { createdAt: 'desc' }],
        include: { recordedBy: { select: { id: true, firstName: true, lastName: true } } },
      }),
      this.prisma.cropActivity.count({ where }),
    ]);
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async create(context: AuthContext, cropCycleId: string, dto: CreateCropActivityDto) {
    const cycle = await this.requireCycle(context.organizationId, cropCycleId);
    if (cycle.status !== CropCycleStatus.ACTIVE)
      throw new ApiException(
        'Activities can only be added to an active crop cycle',
        'CROP_CYCLE_NOT_ACTIVE',
        HttpStatus.CONFLICT,
      );
    const activityDate = new Date(dto.activityDate);
    if (activityDate < cycle.sowingDate)
      throw new ApiException(
        'Activity date cannot be before the sowing date',
        'CROP_ACTIVITY_DATE_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    const activity = await this.prisma.$transaction(async (tx) => {
      const created = await tx.cropActivity.create({
        data: {
          organizationId: context.organizationId,
          cropCycleId,
          type: dto.type,
          title: dto.title,
          description: dto.description,
          activityDate,
          quantity: dto.quantity ? new Prisma.Decimal(dto.quantity) : undefined,
          unit: dto.unit,
          cost: dto.cost ? new Prisma.Decimal(dto.cost) : undefined,
          currency: dto.currency?.toUpperCase(),
          recordedByUserId: context.userId,
        },
      });
      if (dto.cost)
        await this.createActivityExpense(tx, context, cycle, created.id, {
          ...dto,
          cost: dto.cost,
        });
      return created;
    });
    await this.record(context, 'CROP_ACTIVITY_CREATED', activity.id, cropCycleId);
    return activity;
  }

  async update(context: AuthContext, activityId: string, dto: UpdateCropActivityDto) {
    const existing = await this.prisma.cropActivity.findFirst({
      where: { id: activityId, organizationId: context.organizationId, deletedAt: null },
      include: {
        cropCycle: {
          select: {
            id: true,
            name: true,
            sowingDate: true,
            status: true,
            farmId: true,
            fieldId: true,
          },
        },
        financialTransaction: { select: { id: true, amount: true, paidAmount: true } },
      },
    });
    if (!existing) this.notFound();
    if (existing.cropCycle.status === CropCycleStatus.ARCHIVED)
      throw new ApiException(
        'Archived crop activities cannot be edited',
        'CROP_CYCLE_ARCHIVED',
        HttpStatus.CONFLICT,
      );
    const activityDate = dto.activityDate ? new Date(dto.activityDate) : existing.activityDate;
    if (activityDate < existing.cropCycle.sowingDate)
      throw new ApiException(
        'Activity date cannot be before the sowing date',
        'CROP_ACTIVITY_DATE_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    const activity = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.cropActivity.update({
        where: { id: activityId },
        data: {
          ...dto,
          activityDate: dto.activityDate ? activityDate : undefined,
          quantity: dto.quantity ? new Prisma.Decimal(dto.quantity) : undefined,
          cost: dto.cost ? new Prisma.Decimal(dto.cost) : undefined,
          currency: dto.currency?.toUpperCase(),
        },
      });
      if (existing.financialTransaction) {
        const amount = dto.cost
          ? new Prisma.Decimal(dto.cost)
          : existing.financialTransaction.amount;
        const paid = Prisma.Decimal.min(existing.financialTransaction.paidAmount, amount);
        await tx.financialTransaction.update({
          where: { id: existing.financialTransaction.id },
          data: {
            amount,
            paidAmount: paid,
            paymentStatus: paid.eq(0)
              ? FinancialPaymentStatus.UNPAID
              : paid.eq(amount)
                ? FinancialPaymentStatus.PAID
                : FinancialPaymentStatus.PARTIALLY_PAID,
            transactionDate: activityDate,
            title: dto.title ?? existing.title,
            description: dto.description,
            currency: dto.currency?.toUpperCase(),
            updatedByUserId: context.userId,
          },
        });
      } else if (dto.cost) {
        await this.createActivityExpense(tx, context, existing.cropCycle, activityId, {
          ...dto,
          cost: dto.cost,
          title: dto.title ?? existing.title,
          activityDate: activityDate.toISOString(),
          type: dto.type ?? existing.type,
        });
      }
      return updated;
    });
    await this.record(context, 'CROP_ACTIVITY_UPDATED', activity.id, existing.cropCycleId);
    return activity;
  }

  async archive(context: AuthContext, activityId: string) {
    const activity = await this.prisma.cropActivity.findFirst({
      where: { id: activityId, organizationId: context.organizationId, deletedAt: null },
      select: { id: true, cropCycleId: true },
    });
    if (!activity) this.notFound();
    await this.prisma.$transaction([
      this.prisma.cropActivity.update({
        where: { id: activityId },
        data: { deletedAt: new Date() },
      }),
      this.prisma.financialTransaction.updateMany({
        where: {
          cropActivityId: activityId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        data: { deletedAt: new Date(), updatedByUserId: context.userId },
      }),
    ]);
    await this.record(context, 'CROP_ACTIVITY_ARCHIVED', activityId, activity.cropCycleId);
  }

  private async requireCycle(organizationId: string, cropCycleId: string) {
    const cycle = await this.prisma.cropCycle.findFirst({
      where: { id: cropCycleId, organizationId, deletedAt: null },
      select: { id: true, name: true, farmId: true, fieldId: true, sowingDate: true, status: true },
    });
    if (!cycle)
      throw new ApiException('Crop cycle not found', 'CROP_CYCLE_NOT_FOUND', HttpStatus.NOT_FOUND);
    return cycle;
  }

  private async createActivityExpense(
    tx: Prisma.TransactionClient,
    context: AuthContext,
    cycle: { id: string; name: string; farmId: string; fieldId: string },
    activityId: string,
    dto: {
      type: string;
      title: string;
      description?: string;
      activityDate: string;
      cost: string;
      currency?: string;
    },
  ) {
    const preferredCode = [
      'FERTILIZER',
      'PESTICIDE',
      'HERBICIDE',
      'IRRIGATION',
      'LAND_PREPARATION',
    ].includes(dto.type)
      ? dto.type
      : 'OTHER';
    const category = await tx.expenseCategory.findFirst({
      where: { organizationId: null, code: preferredCode, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!category)
      throw new ApiException(
        'Accounting categories must be seeded before recording activity costs',
        'ACCOUNTING_CATEGORY_NOT_SEEDED',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    const amount = new Prisma.Decimal(dto.cost);
    await tx.financialTransaction.create({
      data: {
        organizationId: context.organizationId,
        type: FinancialTransactionType.EXPENSE,
        farmId: cycle.farmId,
        fieldId: cycle.fieldId,
        cropCycleId: cycle.id,
        cropActivityId: activityId,
        expenseCategoryId: category.id,
        transactionDate: new Date(dto.activityDate),
        amount,
        paidAmount: new Prisma.Decimal(0),
        currency: (dto.currency ?? 'INR').toUpperCase(),
        paymentMethod: FinancialPaymentMethod.CREDIT,
        paymentStatus: FinancialPaymentStatus.UNPAID,
        title: dto.title,
        description: dto.description,
        source: FinancialTransactionSource.CROP_ACTIVITY,
        createdByUserId: context.userId,
        updatedByUserId: context.userId,
      },
    });
  }

  private notFound(): never {
    throw new ApiException(
      'Crop activity not found',
      'CROP_ACTIVITY_NOT_FOUND',
      HttpStatus.NOT_FOUND,
    );
  }

  private record(context: AuthContext, action: string, entityId: string, cropCycleId: string) {
    return this.audit.record({
      action,
      entityType: 'CropActivity',
      entityId,
      organizationId: context.organizationId,
      actorUserId: context.userId,
      metadata: { cropCycleId },
    });
  }
}
