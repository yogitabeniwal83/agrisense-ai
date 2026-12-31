import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { reviewApi } from './review-api';

export function useReviewProgress() {
  return useQuery({ queryKey: ['ai-review', 'progress'], queryFn: reviewApi.progress });
}
export function useReviewCases(filters: Record<string, string | boolean | number | undefined>) {
  return useQuery({
    queryKey: ['ai-review', 'cases', filters],
    queryFn: () => reviewApi.cases(filters),
  });
}
export function useReviewCase(caseId: string) {
  return useQuery({
    queryKey: ['ai-review', 'case', caseId],
    queryFn: () => reviewApi.reviewCase(caseId),
    enabled: Boolean(caseId),
  });
}
export function useMyAssignments() {
  return useQuery({ queryKey: ['ai-review', 'my-assignments'], queryFn: reviewApi.myAssignments });
}
export function useAssignments() {
  return useQuery({ queryKey: ['ai-review', 'assignments'], queryFn: reviewApi.assignments });
}
export function useReviewers() {
  return useQuery({ queryKey: ['ai-review', 'reviewers'], queryFn: reviewApi.reviewers });
}
export function useCreateAssignment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: reviewApi.createAssignment,
    onSuccess: async () => client.invalidateQueries({ queryKey: ['ai-review'] }),
  });
}
export function useVerifyReviewer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ reviewerId, input }: { reviewerId: string; input: Record<string, unknown> }) =>
      reviewApi.verifyReviewer(reviewerId, input),
    onSuccess: async () => client.invalidateQueries({ queryKey: ['ai-review'] }),
  });
}
export function useSubmitPhaseOne() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: reviewApi.phaseOne,
    onSuccess: async () => client.invalidateQueries({ queryKey: ['ai-review'] }),
  });
}
export function useSubmitPhaseTwo(assessmentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Record<string, unknown>) => reviewApi.phaseTwo(assessmentId, input),
    onSuccess: async () => client.invalidateQueries({ queryKey: ['ai-review'] }),
  });
}
