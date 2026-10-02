import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

const optionalTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

export class ChangeCropStageDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() stageDefinitionId!: string;
  @ApiProperty({ format: 'date', description: 'Observed date when the crop entered this stage' })
  @IsDateString()
  startedAt!: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
