import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProgressPage, ReviewDashboardPage, ReviewQueuePage } from './ReviewPages';
import * as hooks from './use-review';

vi.mock('./use-review');

const progress = {
  totalCases: 780,
  mandatoryCases: 501,
  uniqueAssignedCases: 2,
  uniqueReviewedCases: 0,
  qualifiedFirstPassCount: 0,
  qualifiedSecondReviewCount: 0,
  auditCompletedCount: 0,
  auditCases: 9,
  unresolvedDisagreements: 0,
  pendingAdjudications: 0,
  invalidOrUnqualifiedReviews: 0,
  syntheticTestAssessments: 3,
  remainingMandatoryWorkload: 501,
  mandatoryCompletionPercent: 0,
  auditCompletionPercent: 0,
  initialSecondReviewCases: 130,
};

describe('AI Governance disease review pages', () => {
  beforeEach(() => {
    vi.mocked(hooks.useReviewProgress).mockReturnValue({
      data: progress,
      isLoading: false,
    } as ReturnType<typeof hooks.useReviewProgress>);
  });

  it('reports real review progress without counting synthetic fixtures', () => {
    render(<ProgressPage />);
    expect(screen.getByText(/0 qualified cases/)).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(
      screen.getByText(/Only submitted, validated, qualified, nonsynthetic evidence/),
    ).toBeInTheDocument();
  });

  it('shows the production gate warning on the dashboard', () => {
    render(<ReviewDashboardPage />);
    expect(screen.getByText('Production remains blocked')).toBeInTheDocument();
    expect(screen.getByText(/v4 remains unapproved/)).toBeInTheDocument();
  });

  it('renders an assigned blinded queue without machine predictions', () => {
    vi.mocked(hooks.useReviewCases).mockReturnValue({
      isLoading: false,
      data: {
        total: 1,
        items: [
          {
            caseId: 'case-1',
            crop: 'TOMATO',
            benchmark: 'PROMPT_008F_TOMATO_351',
            imageUrl: '/image',
            priority: 'P0',
            severity: 'CRITICAL',
            mandatory: true,
            auditSample: false,
            machineRiskSecondReviewRequired: true,
            tomatoHealthy: true,
            potatoRegression: false,
            crossCrop: true,
            modelPredictionHidden: true,
            assignments: [],
          },
        ],
      },
    } as unknown as ReturnType<typeof hooks.useReviewCases>);
    render(
      <MemoryRouter>
        <ReviewQueuePage />
      </MemoryRouter>,
    );
    expect(screen.getByText('case-1')).toBeInTheDocument();
    expect(screen.queryByText(/model prediction/i)).not.toBeInTheDocument();
  });
});
