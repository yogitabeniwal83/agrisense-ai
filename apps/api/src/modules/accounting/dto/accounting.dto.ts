import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  CounterpartyType,
  FinancialAttachmentType,
  FinancialPaymentMethod,
  FinancialPaymentStatus,
  FinancialTransactionType,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const moneyPattern = /^\d+(?:\.\d{1,2})?$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const optionalTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });

export class CreateFinancialTransactionDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() farmId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() fieldId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() cropCycleId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() expenseCategoryId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() incomeCategoryId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() counterpartyId?: string;
  @ApiProperty({ example: '2026-10-06' }) @IsDateString() transactionDate!: string;
  @ApiProperty({ type: String, example: '12500.00' })
  @IsString()
  @Matches(moneyPattern)
  amount!: string;
  @ApiPropertyOptional({ type: String, default: '0' })
  @IsOptional()
  @IsString()
  @Matches(moneyPattern)
  paidAmount?: string;
  @ApiPropertyOptional({ default: 'INR' })
  @Transform(optionalTrim)
  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/)
  currency?: string;
  @ApiProperty({ enum: FinancialPaymentMethod })
  @IsEnum(FinancialPaymentMethod)
  paymentMethod!: FinancialPaymentMethod;
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  title!: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class UpdateFinancialTransactionDto extends PartialType(CreateFinancialTransactionDto) {}

export class FinancialTransactionQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
  @ApiPropertyOptional({ enum: FinancialTransactionType })
  @IsOptional()
  @IsEnum(FinancialTransactionType)
  type?: FinancialTransactionType;
  @ApiPropertyOptional() @IsOptional() @IsUUID() farmId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() fieldId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() cropCycleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() counterpartyId?: string;
  @ApiPropertyOptional({ enum: FinancialPaymentStatus })
  @IsOptional()
  @IsEnum(FinancialPaymentStatus)
  paymentStatus?: FinancialPaymentStatus;
  @ApiPropertyOptional({ enum: FinancialPaymentMethod })
  @IsOptional()
  @IsEnum(FinancialPaymentMethod)
  paymentMethod?: FinancialPaymentMethod;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(moneyPattern) minAmount?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(moneyPattern) maxAmount?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(180)
  search?: string;
  @ApiPropertyOptional({ enum: ['transactionDate', 'amount', 'createdAt', 'title'] })
  @IsOptional()
  @IsEnum(['transactionDate', 'amount', 'createdAt', 'title'])
  sortBy: 'transactionDate' | 'amount' | 'createdAt' | 'title' = 'transactionDate';
  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}

export class AccountingReportQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() farmId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() fieldId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() cropCycleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional({ default: 'INR' })
  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/)
  currency = 'INR';
}

export class CreateCategoryDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
  @MaxLength(60)
  code!: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

export class CreateCounterpartyDto {
  @ApiProperty({ enum: CounterpartyType }) @IsEnum(CounterpartyType) type!: CounterpartyType;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @ApiPropertyOptional() @Transform(optionalTrim) @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  taxIdentifier?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateCounterpartyDto extends PartialType(CreateCounterpartyDto) {}

export class CounterpartyQueryDto {
  @ApiPropertyOptional({ enum: CounterpartyType })
  @IsOptional()
  @IsEnum(CounterpartyType)
  type?: CounterpartyType;
  @ApiPropertyOptional() @Transform(optionalTrim) @IsOptional() @IsString() search?: string;
}

export class CreateFinancialAttachmentDto {
  @ApiProperty({ enum: FinancialAttachmentType })
  @IsEnum(FinancialAttachmentType)
  type!: FinancialAttachmentType;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) originalName!: string;
  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'application/pdf'] })
  @IsEnum(['image/jpeg', 'image/png', 'application/pdf'])
  mimeType!: string;
  @ApiProperty({ description: 'Base64 encoded file content, maximum 5 MB decoded.' })
  @IsString()
  contentBase64!: string;
}
