import { HttpStatus, Injectable } from '@nestjs/common';
import { CropStatus, Prisma } from '@prisma/client';
import { ApiException } from '../../common/exceptions/api.exception';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { CropQueryDto } from './dto/crop-query.dto';

@Injectable()
export class CropMasterService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CropQueryDto) {
    const where: Prisma.CropWhereInput = {
      deletedAt: null,
      status: query.status,
      category: query.category,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { code: { contains: query.search, mode: 'insensitive' } },
              { scientificName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.crop.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: {
              varieties: { where: { status: CropStatus.ACTIVE, deletedAt: null } },
              stageDefinitions: { where: { status: CropStatus.ACTIVE } },
            },
          },
        },
      }),
      this.prisma.crop.count({ where }),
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

  async get(cropId: string) {
    const crop = await this.prisma.crop.findFirst({
      where: { id: cropId, deletedAt: null, status: CropStatus.ACTIVE },
      include: {
        varieties: {
          where: { deletedAt: null, status: CropStatus.ACTIVE },
          orderBy: { name: 'asc' },
        },
        stageDefinitions: {
          where: { status: CropStatus.ACTIVE },
          orderBy: { sequence: 'asc' },
        },
      },
    });
    if (!crop) this.notFound();
    return crop;
  }

  async varieties(cropId: string) {
    await this.requireCrop(cropId);
    return this.prisma.cropVariety.findMany({
      where: { cropId, deletedAt: null, status: CropStatus.ACTIVE },
      orderBy: { name: 'asc' },
    });
  }

  async stages(cropId: string) {
    await this.requireCrop(cropId);
    return this.prisma.cropStageDefinition.findMany({
      where: { cropId, status: CropStatus.ACTIVE },
      orderBy: { sequence: 'asc' },
    });
  }

  private async requireCrop(cropId: string) {
    if (
      !(await this.prisma.crop.findFirst({
        where: { id: cropId, deletedAt: null, status: CropStatus.ACTIVE },
        select: { id: true },
      }))
    )
      this.notFound();
  }

  private notFound(): never {
    throw new ApiException('Crop not found', 'CROP_NOT_FOUND', HttpStatus.NOT_FOUND);
  }
}
