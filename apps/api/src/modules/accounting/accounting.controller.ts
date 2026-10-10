import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FinancialTransactionType } from '@prisma/client';
import type { Response } from 'express';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { AccountingService } from './accounting.service';
import {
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

@ApiTags('Accounting')
@ApiBearerAuth('access-token')
@Controller('accounting')
export class AccountingController {
  constructor(private readonly accounting: AccountingService) {}

  @Post('expenses')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_TRANSACTION_CREATE)
  async createExpense(
    @CurrentAuth() context: AuthContext,
    @Body() dto: CreateFinancialTransactionDto,
  ) {
    return this.ok(await this.accounting.createExpense(context, dto), 'Expense created');
  }

  @Post('income')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_TRANSACTION_CREATE)
  async createIncome(
    @CurrentAuth() context: AuthContext,
    @Body() dto: CreateFinancialTransactionDto,
  ) {
    return this.ok(await this.accounting.createIncome(context, dto), 'Income created');
  }

  @Get('transactions')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_READ)
  async transactions(
    @CurrentAuth() context: AuthContext,
    @Query() query: FinancialTransactionQueryDto,
  ) {
    return this.ok(await this.accounting.list(context, query));
  }

  @Get('transactions/:transactionId')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_READ)
  async transaction(@CurrentAuth() context: AuthContext, @Param('transactionId') id: string) {
    return this.ok(await this.accounting.get(context, id));
  }

  @Patch('transactions/:transactionId')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_TRANSACTION_UPDATE)
  async updateTransaction(
    @CurrentAuth() context: AuthContext,
    @Param('transactionId') id: string,
    @Body() dto: UpdateFinancialTransactionDto,
  ) {
    return this.ok(await this.accounting.update(context, id, dto), 'Transaction updated');
  }

  @Delete('transactions/:transactionId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_TRANSACTION_DELETE)
  async deleteTransaction(@CurrentAuth() context: AuthContext, @Param('transactionId') id: string) {
    await this.accounting.archive(context, id);
    return this.ok(undefined, 'Transaction archived');
  }

  @Get('categories/expenses')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_READ)
  async expenseCategories(@CurrentAuth() context: AuthContext) {
    return this.ok(await this.accounting.categories(context, FinancialTransactionType.EXPENSE));
  }

  @Post('categories/expenses')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_CATEGORY_MANAGE)
  async createExpenseCategory(@CurrentAuth() context: AuthContext, @Body() dto: CreateCategoryDto) {
    return this.ok(
      await this.accounting.createCategory(context, FinancialTransactionType.EXPENSE, dto),
    );
  }

  @Patch('categories/expenses/:categoryId')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_CATEGORY_MANAGE)
  async updateExpenseCategory(
    @CurrentAuth() context: AuthContext,
    @Param('categoryId') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.ok(
      await this.accounting.updateCategory(context, FinancialTransactionType.EXPENSE, id, dto),
    );
  }
  @Delete('categories/expenses/:categoryId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_CATEGORY_MANAGE)
  async deleteExpenseCategory(
    @CurrentAuth() context: AuthContext,
    @Param('categoryId') id: string,
  ) {
    await this.accounting.archiveCategory(context, FinancialTransactionType.EXPENSE, id);
    return this.ok(undefined);
  }

  @Get('categories/income')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_READ)
  async incomeCategories(@CurrentAuth() context: AuthContext) {
    return this.ok(await this.accounting.categories(context, FinancialTransactionType.INCOME));
  }
  @Post('categories/income')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_CATEGORY_MANAGE)
  async createIncomeCategory(@CurrentAuth() context: AuthContext, @Body() dto: CreateCategoryDto) {
    return this.ok(
      await this.accounting.createCategory(context, FinancialTransactionType.INCOME, dto),
    );
  }
  @Patch('categories/income/:categoryId')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_CATEGORY_MANAGE)
  async updateIncomeCategory(
    @CurrentAuth() context: AuthContext,
    @Param('categoryId') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.ok(
      await this.accounting.updateCategory(context, FinancialTransactionType.INCOME, id, dto),
    );
  }
  @Delete('categories/income/:categoryId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_CATEGORY_MANAGE)
  async deleteIncomeCategory(@CurrentAuth() context: AuthContext, @Param('categoryId') id: string) {
    await this.accounting.archiveCategory(context, FinancialTransactionType.INCOME, id);
    return this.ok(undefined);
  }

  @Get('counterparties')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_READ)
  async counterparties(@CurrentAuth() context: AuthContext, @Query() query: CounterpartyQueryDto) {
    return this.ok(await this.accounting.counterparties(context, query));
  }
  @Post('counterparties')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_CREATE)
  async createCounterparty(
    @CurrentAuth() context: AuthContext,
    @Body() dto: CreateCounterpartyDto,
  ) {
    return this.ok(await this.accounting.createCounterparty(context, dto));
  }
  @Patch('counterparties/:counterpartyId')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_UPDATE)
  async updateCounterparty(
    @CurrentAuth() context: AuthContext,
    @Param('counterpartyId') id: string,
    @Body() dto: UpdateCounterpartyDto,
  ) {
    return this.ok(await this.accounting.updateCounterparty(context, id, dto));
  }
  @Delete('counterparties/:counterpartyId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_DELETE)
  async deleteCounterparty(
    @CurrentAuth() context: AuthContext,
    @Param('counterpartyId') id: string,
  ) {
    await this.accounting.archiveCounterparty(context, id);
    return this.ok(undefined);
  }

  @Get('summary')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_REPORT_READ)
  async summary(@CurrentAuth() context: AuthContext, @Query() query: AccountingReportQueryDto) {
    return this.ok(await this.accounting.summary(context, query));
  }
  @Get('reports/farm-profitability')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_REPORT_READ)
  async farmProfitability(
    @CurrentAuth() context: AuthContext,
    @Query() query: AccountingReportQueryDto,
  ) {
    return this.ok(await this.accounting.farmProfitability(context, query));
  }
  @Get('reports/crop-profitability')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_REPORT_READ)
  async cropProfitability(
    @CurrentAuth() context: AuthContext,
    @Query() query: AccountingReportQueryDto,
  ) {
    return this.ok(await this.accounting.cropProfitability(context, query));
  }
  @Get('reports/expense-breakdown')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_REPORT_READ)
  async expenseBreakdown(
    @CurrentAuth() context: AuthContext,
    @Query() query: AccountingReportQueryDto,
  ) {
    return this.ok(await this.accounting.expenseBreakdown(context, query));
  }
  @Get('reports/monthly')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_REPORT_READ)
  async monthly(@CurrentAuth() context: AuthContext, @Query() query: AccountingReportQueryDto) {
    return this.ok(await this.accounting.monthly(context, query));
  }
  @Get('reports/cash-flow')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_REPORT_READ)
  async cashFlow(@CurrentAuth() context: AuthContext, @Query() query: AccountingReportQueryDto) {
    return this.ok(await this.accounting.cashFlow(context, query));
  }

  @Get('export/transactions')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_EXPORT)
  async export(
    @CurrentAuth() context: AuthContext,
    @Query() query: FinancialTransactionQueryDto,
    @Res() response: Response,
  ) {
    const csv = await this.accounting.exportCsv(context, query);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="agrisense-transactions.csv"');
    response.send(csv);
  }

  @Post('transactions/:transactionId/attachments')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_TRANSACTION_UPDATE)
  async addAttachment(
    @CurrentAuth() context: AuthContext,
    @Param('transactionId') id: string,
    @Body() dto: CreateFinancialAttachmentDto,
  ) {
    return this.ok(await this.accounting.addAttachment(context, id, dto));
  }
  @Get('transactions/:transactionId/attachments')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_READ)
  async attachments(@CurrentAuth() context: AuthContext, @Param('transactionId') id: string) {
    return this.ok(await this.accounting.attachments(context, id));
  }
  @Get('attachments/:attachmentId/content')
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_READ)
  async attachmentContent(
    @CurrentAuth() context: AuthContext,
    @Param('attachmentId') id: string,
    @Res() response: Response,
  ) {
    const file = await this.accounting.attachmentContent(context, id);
    response.setHeader('Content-Type', file.mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    );
    response.send(file.content);
  }
  @Delete('attachments/:attachmentId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.ACCOUNTING_TRANSACTION_UPDATE)
  async deleteAttachment(@CurrentAuth() context: AuthContext, @Param('attachmentId') id: string) {
    await this.accounting.deleteAttachment(context, id);
    return this.ok(undefined);
  }

  private ok<T>(data: T, message?: string) {
    return { success: true, data, message };
  }
}
