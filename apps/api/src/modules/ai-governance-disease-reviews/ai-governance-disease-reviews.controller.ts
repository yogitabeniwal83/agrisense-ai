import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { AiGovernanceDiseaseReviewsService } from './ai-governance-disease-reviews.service';
import {
  CreateReviewAssignmentDto,
  ReviewCaseQueryDto,
  RevokeReviewAssignmentDto,
  SubmitPhaseOneAssessmentDto,
  SubmitPhaseTwoAssessmentDto,
  SubmitReviewAdjudicationDto,
  VerifyReviewerQualificationDto,
} from './dto/review.dto';

@ApiTags('AI Governance Disease Reviews')
@ApiBearerAuth('access-token')
@Controller('ai-governance/disease-reviews')
export class AiGovernanceDiseaseReviewsController {
  constructor(private readonly reviews: AiGovernanceDiseaseReviewsService) {}

  @Get('summary')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_CASE_READ)
  async summary(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.summary(context) };
  }

  @Get('cases')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_CASE_READ)
  async cases(@CurrentAuth() context: AuthContext, @Query() query: ReviewCaseQueryDto) {
    return { success: true, data: await this.reviews.listCases(context, query) };
  }

  @Get('cases/:caseId')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_CASE_READ)
  async reviewCase(@CurrentAuth() context: AuthContext, @Param('caseId') caseId: string) {
    return { success: true, data: await this.reviews.getCase(context, caseId) };
  }

  @Get('cases/:caseId/image')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_CASE_READ)
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@CurrentAuth() context: AuthContext, @Param('caseId') caseId: string) {
    const image = await this.reviews.image(context, caseId);
    return new StreamableFile(image.stream, {
      type: image.mimeType,
      disposition: 'inline',
      length: image.contentLength,
    });
  }

  @Get('reviewers')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_QUALIFICATION_MANAGE)
  async reviewers(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.listReviewers(context) };
  }

  @Post('reviewers/:reviewerId/qualification')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_QUALIFICATION_MANAGE)
  async qualify(
    @CurrentAuth() context: AuthContext,
    @Param('reviewerId', new ParseUUIDPipe()) reviewerId: string,
    @Body() dto: VerifyReviewerQualificationDto,
  ) {
    return { success: true, data: await this.reviews.verifyReviewer(context, reviewerId, dto) };
  }

  @Get('assignments')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_ASSIGNMENT_MANAGE)
  async assignments(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.listAssignments(context) };
  }

  @Get('my-assignments')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_CASE_READ)
  async myAssignments(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.myAssignments(context) };
  }

  @Post('assignments')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_ASSIGNMENT_MANAGE)
  async assign(@CurrentAuth() context: AuthContext, @Body() dto: CreateReviewAssignmentDto) {
    return { success: true, data: await this.reviews.createAssignment(context, dto) };
  }

  @Post('assignments/:assignmentId/revoke')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_ASSIGNMENT_MANAGE)
  async revoke(
    @CurrentAuth() context: AuthContext,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Body() dto: RevokeReviewAssignmentDto,
  ) {
    return {
      success: true,
      data: await this.reviews.revokeAssignment(context, assignmentId, dto.reason),
    };
  }

  @Post('assessments/phase-1')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_SUBMIT)
  async phaseOne(@CurrentAuth() context: AuthContext, @Body() dto: SubmitPhaseOneAssessmentDto) {
    return { success: true, data: await this.reviews.submitPhaseOne(context, dto) };
  }

  @Post('assessments/:assessmentId/phase-2')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_SUBMIT)
  async phaseTwo(
    @CurrentAuth() context: AuthContext,
    @Param('assessmentId', new ParseUUIDPipe()) assessmentId: string,
    @Body() dto: SubmitPhaseTwoAssessmentDto,
  ) {
    return { success: true, data: await this.reviews.submitPhaseTwo(context, assessmentId, dto) };
  }

  @Get('adjudications')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_ADJUDICATE)
  async adjudications(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.listAdjudications(context) };
  }

  @Post('adjudications')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_ADJUDICATE)
  async adjudicate(@CurrentAuth() context: AuthContext, @Body() dto: SubmitReviewAdjudicationDto) {
    return { success: true, data: await this.reviews.adjudicate(context, dto) };
  }

  @Get('progress')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_CASE_READ)
  async progress(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.progress(context) };
  }

  @Get('audit')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_AUDIT_READ)
  async audit(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.audit(context) };
  }

  @Get('export')
  @RequirePermissions(PERMISSION_CODES.AI_REVIEW_AUDIT_READ)
  async export(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.reviews.exportEvidence(context) };
  }
}
