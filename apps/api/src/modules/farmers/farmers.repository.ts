import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';

@Injectable()
export class FarmersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findUserProfile(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        farmerProfile: true,
      },
    });
  }

  upsert(
    userId: string,
    data: Omit<
      Prisma.FarmerProfileUncheckedCreateInput,
      'id' | 'userId' | 'createdAt' | 'updatedAt'
    >,
  ) {
    return this.prisma.farmerProfile.upsert({
      where: { userId },
      create: { ...data, userId },
      update: data,
    });
  }
}
