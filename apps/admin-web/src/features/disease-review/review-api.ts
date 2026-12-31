import type { ApiResponse } from '@agrisense/types';
import { apiClient } from '../../services/api-client';
import type {
  ReviewAssignment,
  ReviewCaseDetail,
  ReviewCaseSummary,
  ReviewerRecord,
  ReviewProgress,
} from './types';

export const reviewApi = {
  async progress() {
    return (
      await apiClient.get<ApiResponse<ReviewProgress>>('/ai-governance/disease-reviews/progress')
    ).data.data;
  },
  async cases(params: Record<string, string | boolean | number | undefined>) {
    return (
      await apiClient.get<ApiResponse<{ items: ReviewCaseSummary[]; total: number }>>(
        '/ai-governance/disease-reviews/cases',
        { params },
      )
    ).data.data;
  },
  async reviewCase(caseId: string) {
    return (
      await apiClient.get<ApiResponse<ReviewCaseDetail>>(
        `/ai-governance/disease-reviews/cases/${encodeURIComponent(caseId)}`,
      )
    ).data.data;
  },
  async myAssignments() {
    return (
      await apiClient.get<ApiResponse<ReviewAssignment[]>>(
        '/ai-governance/disease-reviews/my-assignments',
      )
    ).data.data;
  },
  async assignments() {
    return (
      await apiClient.get<ApiResponse<ReviewAssignment[]>>(
        '/ai-governance/disease-reviews/assignments',
      )
    ).data.data;
  },
  async reviewers() {
    return (
      await apiClient.get<ApiResponse<ReviewerRecord[]>>('/ai-governance/disease-reviews/reviewers')
    ).data.data;
  },
  async createAssignment(input: Record<string, unknown>) {
    return (await apiClient.post('/ai-governance/disease-reviews/assignments', input)).data.data;
  },
  async revokeAssignment(assignmentId: string, reason: string) {
    return (
      await apiClient.post(`/ai-governance/disease-reviews/assignments/${assignmentId}/revoke`, {
        reason,
      })
    ).data.data;
  },
  async verifyReviewer(reviewerId: string, input: Record<string, unknown>) {
    return (
      await apiClient.post(
        `/ai-governance/disease-reviews/reviewers/${reviewerId}/qualification`,
        input,
      )
    ).data.data;
  },
  async phaseOne(input: Record<string, unknown>) {
    return (await apiClient.post('/ai-governance/disease-reviews/assessments/phase-1', input)).data
      .data;
  },
  async phaseTwo(assessmentId: string, input: Record<string, unknown>) {
    return (
      await apiClient.post(
        `/ai-governance/disease-reviews/assessments/${assessmentId}/phase-2`,
        input,
      )
    ).data.data;
  },
  async adjudications() {
    return (
      await apiClient.get<ApiResponse<unknown[]>>('/ai-governance/disease-reviews/adjudications')
    ).data.data;
  },
  async adjudicate(input: Record<string, unknown>) {
    return (await apiClient.post('/ai-governance/disease-reviews/adjudications', input)).data.data;
  },
};
