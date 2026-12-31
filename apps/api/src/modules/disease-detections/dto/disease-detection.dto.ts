import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { DiseaseDetectionStatus } from '@prisma/client';

export class CreateDiseaseDetectionDto {
  @IsUUID()
  cropCycleId!: string;
}

export class DiseaseDetectionQueryDto {
  @IsOptional()
  @IsUUID()
  farmId?: string;

  @IsOptional()
  @IsUUID()
  fieldId?: string;

  @IsOptional()
  @IsUUID()
  cropCycleId?: string;

  @IsOptional()
  @IsEnum(DiseaseDetectionStatus)
  status?: DiseaseDetectionStatus;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
