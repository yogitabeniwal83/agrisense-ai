import { Injectable } from '@nestjs/common';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { AuditService } from '../audit/audit.service';
import { FarmersRepository } from './farmers.repository';
import type { UpdateFarmerProfileDto } from './dto/update-farmer-profile.dto';

@Injectable()
export class FarmersService {
  constructor(
    private readonly repository: FarmersRepository,
    private readonly audit: AuditService,
  ) {}

  async getMe(context: AuthContext) {
    const user = await this.repository.findUserProfile(context.userId);
    return this.response(user);
  }

  async updateMe(context: AuthContext, dto: UpdateFarmerProfileDto) {
    await this.repository.upsert(context.userId, {
      ...dto,
      dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
    });
    await this.audit.record({
      action: 'FARMER_PROFILE_UPDATED',
      entityType: 'FarmerProfile',
      actorUserId: context.userId,
      organizationId: context.organizationId,
      metadata: { changedFields: Object.keys(dto) },
    });
    return this.getMe(context);
  }

  private response(user: Awaited<ReturnType<FarmersRepository['findUserProfile']>>) {
    const profile = user.farmerProfile;
    return {
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
      },
      profile,
      profileCompleted: Boolean(
        user.firstName &&
        user.lastName &&
        user.phone &&
        profile?.state &&
        profile.district &&
        profile.preferredLanguage,
      ),
    };
  }
}
