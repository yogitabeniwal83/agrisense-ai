import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiClient } from '../../services/api-client';
import { reviewApi } from './review-api';
import {
  useAssignments,
  useCreateAssignment,
  useMyAssignments,
  useReviewCase,
  useReviewCases,
  useReviewProgress,
  useReviewers,
  useSubmitPhaseOne,
  useSubmitPhaseTwo,
  useVerifyReviewer,
} from './use-review';

function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="mb-8">
      <p className="text-xs font-bold uppercase tracking-[.25em] text-emerald-700">{eyebrow}</p>
      <h1 className="mt-2 text-3xl font-semibold text-slate-950">{title}</h1>
      {children && <p className="mt-2 max-w-3xl text-slate-600">{children}</p>}
    </header>
  );
}

function Loading() {
  return <p className="rounded-xl border bg-white p-6 text-slate-600">Loading review evidence…</p>;
}
function ErrorState() {
  return (
    <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
      The review evidence could not be loaded. Your permissions and the frozen manifest remain
      enforced.
    </p>
  );
}

export function ReviewDashboardPage() {
  const query = useReviewProgress();
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState />;
  const data = query.data;
  const cards = [
    ['Frozen cases', data.totalCases],
    ['Mandatory remaining', data.remainingMandatoryWorkload],
    ['Assigned cases', data.uniqueAssignedCases],
    ['Qualified first reviews', data.qualifiedFirstPassCount],
    ['Qualified second reviews', data.qualifiedSecondReviewCount],
    ['Pending adjudications', data.pendingAdjudications],
  ];
  return (
    <div>
      <PageHeader eyebrow="AI Governance" title="Disease review operations">
        Qualified evidence only. Assignments, drafts, and synthetic test records never count as
        completed human review.
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-2xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-semibold text-slate-950">{value}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <p className="font-semibold text-amber-950">Production remains blocked</p>
        <p className="mt-1 text-sm text-amber-900">
          Review completion does not approve or promote a model. Frozen v1 remains
          production-approved and v4 remains unapproved.
        </p>
      </div>
    </div>
  );
}

export function ReviewQueuePage() {
  const [filters, setFilters] = useState<Record<string, string | boolean | number | undefined>>({
    limit: 100,
  });
  const query = useReviewCases(filters);
  return (
    <div>
      <PageHeader eyebrow="Disease Review" title="Assigned review queue">
        Machine prediction, confidence, and frozen ground truth stay hidden until Phase 1 is durably
        submitted.
      </PageHeader>
      <div className="mb-5 grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-4">
        <select
          aria-label="Crop"
          className="rounded-lg border p-2"
          value={String(filters.crop ?? '')}
          onChange={(event) => setFilters({ ...filters, crop: event.target.value || undefined })}
        >
          <option value="">All crops</option>
          <option>POTATO</option>
          <option>TOMATO</option>
        </select>
        <select
          aria-label="Priority"
          className="rounded-lg border p-2"
          value={String(filters.priority ?? '')}
          onChange={(event) =>
            setFilters({ ...filters, priority: event.target.value || undefined })
          }
        >
          <option value="">All priorities</option>
          <option>P0</option>
          <option>P1</option>
          <option>P2</option>
          <option>P3</option>
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(filters.mandatoryOnly)}
            onChange={(event) =>
              setFilters({ ...filters, mandatoryOnly: event.target.checked || undefined })
            }
          />
          Mandatory only
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(filters.crossCrop)}
            onChange={(event) =>
              setFilters({ ...filters, crossCrop: event.target.checked || undefined })
            }
          />
          Cross-crop
        </label>
        <select
          aria-label="Review type"
          className="rounded-lg border p-2"
          value={String(filters.reviewType ?? '')}
          onChange={(event) =>
            setFilters({ ...filters, reviewType: event.target.value || undefined })
          }
        >
          <option value="">All review types</option>
          <option>FIRST_PASS</option>
          <option>SECOND_REVIEW</option>
          <option>ADJUDICATION</option>
        </select>
        <select
          aria-label="Assignment status"
          className="rounded-lg border p-2"
          value={String(filters.assignmentStatus ?? '')}
          onChange={(event) =>
            setFilters({ ...filters, assignmentStatus: event.target.value || undefined })
          }
        >
          <option value="">All assignment statuses</option>
          <option>ASSIGNED</option>
          <option>IN_PROGRESS</option>
          <option>SUBMITTED</option>
          <option>ESCALATED</option>
          <option>CLOSED</option>
        </select>
        <input
          aria-label="Reviewer ID"
          placeholder="Reviewer UUID"
          className="rounded-lg border p-2 text-sm"
          value={String(filters.reviewerId ?? '')}
          onChange={(event) =>
            setFilters({ ...filters, reviewerId: event.target.value || undefined })
          }
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(filters.tomatoHealthy)}
            onChange={(event) =>
              setFilters({ ...filters, tomatoHealthy: event.target.checked || undefined })
            }
          />
          Tomato Healthy
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(filters.potatoRegression)}
            onChange={(event) =>
              setFilters({ ...filters, potatoRegression: event.target.checked || undefined })
            }
          />
          Potato regression
        </label>
      </div>
      {query.isLoading ? (
        <Loading />
      ) : !query.data ? (
        <ErrorState />
      ) : query.data.items.length === 0 ? (
        <p className="rounded-xl border bg-white p-8 text-center text-slate-600">
          No assigned cases match these filters.
        </p>
      ) : (
        <div className="space-y-3">
          {query.data.items.map((item) => (
            <Link
              to={`/ai-governance/disease-review/cases/${encodeURIComponent(item.caseId)}`}
              key={item.caseId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 shadow-sm transition hover:border-emerald-500"
            >
              <div>
                <p className="font-mono text-sm font-semibold">{item.caseId}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {item.crop} · {item.benchmark}
                </p>
              </div>
              <div className="flex gap-2 text-xs">
                <span className="rounded-full bg-slate-100 px-3 py-1">{item.priority}</span>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">
                  {item.severity}
                </span>
                {item.mandatory && (
                  <span className="rounded-full bg-rose-100 px-3 py-1 text-rose-900">
                    Mandatory
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewImage({ caseId }: { caseId: string }) {
  const [src, setSrc] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let url = '';
    setSrc('');
    setUnavailable(false);
    void apiClient
      .get(`/ai-governance/disease-reviews/cases/${encodeURIComponent(caseId)}/image`, {
        responseType: 'blob',
      })
      .then(({ data }) => {
        url = URL.createObjectURL(data as Blob);
        setSrc(url);
      })
      .catch(() => setUnavailable(true));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [caseId]);
  if (unavailable)
    return (
      <div
        role="alert"
        className="grid aspect-video place-items-center rounded-xl bg-amber-50 p-6 text-amber-900"
      >
        Image unavailable. The review cannot be completed.
      </div>
    );
  return src ? (
    <img
      src={src}
      alt="Authorized benchmark leaf for blinded review"
      className="max-h-[32rem] w-full rounded-xl bg-slate-950 object-contain"
    />
  ) : (
    <div className="grid aspect-video place-items-center rounded-xl bg-slate-100">
      Loading authorized image…
    </div>
  );
}

export function ReviewCasePage() {
  const { caseId = '' } = useParams();
  const query = useReviewCase(caseId);
  const phaseOne = useSubmitPhaseOne();
  const assessmentId = query.data?.assessment?.id ?? '';
  const phaseTwo = useSubmitPhaseTwo(assessmentId);
  const resetPhaseOne = phaseOne.reset;
  const resetPhaseTwo = phaseTwo.reset;
  useEffect(() => {
    resetPhaseOne();
    resetPhaseTwo();
  }, [caseId, resetPhaseOne, resetPhaseTwo]);
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState />;
  const item = query.data;
  return (
    <div>
      <PageHeader
        eyebrow={`Blinded ${item.assignment.reviewType.replace('_', ' ')}`}
        title={item.caseId}
      >
        Complete Phase 1 independently. Previous conclusions and machine evidence are unavailable
        until submission.
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-[1.1fr_.9fr]">
        <section className="rounded-2xl border bg-white p-5">
          <ReviewImage caseId={item.caseId} />
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-slate-500">Crop context</dt>
              <dd className="font-semibold">{item.crop}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Review type</dt>
              <dd className="font-semibold">{item.assignment.reviewType}</dd>
            </div>
          </dl>
        </section>
        <section className="rounded-2xl border bg-white p-5">
          {!item.assessment ? (
            <PhaseOneForm crop={item.crop} assignmentId={item.assignment.id} mutation={phaseOne} />
          ) : (
            <PhaseTwoPanel item={item} mutation={phaseTwo} />
          )}
        </section>
      </div>
    </div>
  );
}

function PhaseOneForm({
  crop,
  assignmentId,
  mutation,
}: {
  crop: 'POTATO' | 'TOMATO';
  assignmentId: string;
  mutation: ReturnType<typeof useSubmitPhaseOne>;
}) {
  const diagnoses =
    crop === 'TOMATO'
      ? ['TOMATO_HEALTHY', 'TOMATO_EARLY_BLIGHT', 'TOMATO_LATE_BLIGHT']
      : ['POTATO_HEALTHY', 'POTATO_EARLY_BLIGHT', 'POTATO_LATE_BLIGHT'];
  const [diagnosis, setDiagnosis] = useState('');
  const [cropConfirmation, setCropConfirmation] = useState(crop);
  const [severity, setSeverity] = useState('UNKNOWN');
  const [visualQuality, setVisualQuality] = useState('ADEQUATE');
  const [certainty, setCertainty] = useState('MEDIUM');
  const [ambiguity, setAmbiguity] = useState('');
  const [evidence, setEvidence] = useState('');
  const [rationale, setRationale] = useState('');
  const [attestation, setAttestation] = useState(false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    mutation.mutate({
      assignmentId,
      cropConfirmation,
      reviewerDiagnosis: diagnosis,
      diseaseSeverity: severity,
      visualQuality,
      confidenceInReview: certainty,
      ambiguityIndicators: ambiguity
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
      rationale,
      supportingEvidence: evidence
        .split('\n')
        .map((value) => value.trim())
        .filter(Boolean),
      attestation,
    });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Phase 1</p>
        <h2 className="mt-1 text-xl font-semibold">Independent agronomic assessment</h2>
      </div>
      {mutation.error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          Phase 1 was not accepted. Review your qualification, assignment, and evidence.
        </p>
      )}
      <label className="block text-sm font-medium">
        Diagnosis
        <select
          required
          value={diagnosis}
          onChange={(event) => setDiagnosis(event.target.value)}
          className="mt-2 w-full rounded-lg border p-2"
        >
          <option value="">Select diagnosis</option>
          {diagnoses.map((value) => (
            <option key={value}>{value}</option>
          ))}
          <option>AMBIGUOUS</option>
          <option>OTHER</option>
          <option>UNABLE_TO_DETERMINE</option>
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Crop confirmation
          <select
            value={cropConfirmation}
            onChange={(event) => setCropConfirmation(event.target.value as typeof cropConfirmation)}
            className="mt-2 w-full rounded-lg border p-2"
          >
            <option>{crop}</option>
            <option>UNABLE_TO_DETERMINE</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Disease severity
          <select
            value={severity}
            onChange={(event) => setSeverity(event.target.value)}
            className="mt-2 w-full rounded-lg border p-2"
          >
            <option>NONE</option>
            <option>MILD</option>
            <option>MODERATE</option>
            <option>SEVERE</option>
            <option>UNKNOWN</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Image quality
          <select
            value={visualQuality}
            onChange={(event) => setVisualQuality(event.target.value)}
            className="mt-2 w-full rounded-lg border p-2"
          >
            <option>ADEQUATE</option>
            <option>POOR</option>
            <option>UNKNOWN</option>
            <option>UNUSABLE</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Diagnostic certainty
          <select
            value={certainty}
            onChange={(event) => setCertainty(event.target.value)}
            className="mt-2 w-full rounded-lg border p-2"
          >
            <option>HIGH</option>
            <option>MEDIUM</option>
            <option>LOW</option>
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Ambiguity indicators (comma-separated)
        <input
          value={ambiguity}
          onChange={(event) => setAmbiguity(event.target.value)}
          className="mt-2 w-full rounded-lg border p-2"
        />
      </label>
      <label className="block text-sm font-medium">
        Written rationale
        <textarea
          required
          minLength={10}
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
          className="mt-2 min-h-32 w-full rounded-lg border p-3"
          placeholder="Describe visible symptoms and uncertainty without referring to model output."
        />
      </label>
      <label className="block text-sm font-medium">
        Supporting evidence references (one per line)
        <textarea
          value={evidence}
          onChange={(event) => setEvidence(event.target.value)}
          className="mt-2 min-h-20 w-full rounded-lg border p-3"
        />
      </label>
      <label className="flex gap-2 text-sm">
        <input
          required
          type="checkbox"
          checked={attestation}
          onChange={(event) => setAttestation(event.target.checked)}
        />
        <span>
          I attest this is my independent review and that I have not seen hidden machine evidence.
        </span>
      </label>
      <button
        disabled={mutation.isPending || !diagnosis || rationale.length < 10 || !attestation}
        className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50"
      >
        Submit and lock Phase 1
      </button>
    </form>
  );
}

function PhaseTwoPanel({
  item,
  mutation,
}: {
  item: NonNullable<ReturnType<typeof useReviewCase>['data']>;
  mutation: ReturnType<typeof useSubmitPhaseTwo>;
}) {
  const [notes, setNotes] = useState('');
  const [groundTruth, setGroundTruth] = useState('CONFIRM_ORIGINAL');
  const [modelAssessment, setModelAssessment] = useState('MODEL_CORRECT');
  const [domainAssessment, setDomainAssessment] = useState('IN_DOMAIN');
  const [attestation, setAttestation] = useState(false);
  const alreadySubmitted = item.assessment?.status === 'SUBMITTED';
  if (alreadySubmitted)
    return (
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Completed</p>
        <h2 className="mt-1 text-xl font-semibold">Assessment submitted</h2>
        <p className="mt-3 text-sm text-slate-600">
          Any correction must use the append-only revision workflow; Phase 1 cannot be silently
          changed.
        </p>
      </div>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate({
          groundTruthAssessment: groundTruth,
          modelAssessment,
          domainAssessment,
          comparisonNotes: notes,
          attestation,
        });
      }}
    >
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
          Phase 2 · revealed after lock
        </p>
        <h2 className="mt-1 text-xl font-semibold">Frozen model comparison</h2>
      </div>
      <div className="rounded-xl bg-slate-50 p-4 text-sm">
        <p>
          <span className="text-slate-500">Original label:</span>{' '}
          {item.phase2?.originalGroundTruthClass}
        </p>
        <p>
          <span className="text-slate-500">Model prediction:</span> {item.phase2?.predictedClass}
        </p>
        <p>
          <span className="text-slate-500">Confidence:</span>{' '}
          {item.phase2 ? `${(item.phase2.confidence * 100).toFixed(2)}%` : 'Unavailable'}
        </p>
        <p>
          <span className="text-slate-500">Error taxonomy:</span>{' '}
          {item.phase2?.errorCategories.join(', ') || 'None'}
        </p>
      </div>
      {mutation.error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          The comparison assessment was not accepted.
        </p>
      )}
      <div className="grid gap-3">
        <label className="block text-sm font-medium">
          Frozen-label assessment
          <select
            value={groundTruth}
            onChange={(event) => setGroundTruth(event.target.value)}
            className="mt-2 w-full rounded-lg border p-2"
          >
            <option>CONFIRM_ORIGINAL</option>
            <option>QUESTION_ORIGINAL</option>
            <option>INCORRECT_ORIGINAL</option>
            <option>UNABLE_TO_DETERMINE</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Model assessment
          <select
            value={modelAssessment}
            onChange={(event) => setModelAssessment(event.target.value)}
            className="mt-2 w-full rounded-lg border p-2"
          >
            <option>MODEL_CORRECT</option>
            <option>MODEL_INCORRECT</option>
            <option>MODEL_PARTIALLY_SUPPORTED</option>
            <option>UNABLE_TO_DETERMINE</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Domain assessment
          <select
            value={domainAssessment}
            onChange={(event) => setDomainAssessment(event.target.value)}
            className="mt-2 w-full rounded-lg border p-2"
          >
            <option>IN_DOMAIN</option>
            <option>DOMAIN_SHIFT_SUSPECTED</option>
            <option>OUT_OF_DOMAIN</option>
            <option>UNKNOWN</option>
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Comparison notes
        <textarea
          required
          minLength={3}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          className="mt-2 min-h-28 w-full rounded-lg border p-3"
        />
      </label>
      <label className="flex gap-2 text-sm">
        <input
          required
          type="checkbox"
          checked={attestation}
          onChange={(event) => setAttestation(event.target.checked)}
        />
        I attest this comparison is accurate.
      </label>
      <button
        disabled={mutation.isPending || notes.length < 3 || !attestation}
        className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
      >
        Submit Phase 2
      </button>
    </form>
  );
}

export function AssignmentsPage() {
  const query = useAssignments();
  const mine = useMyAssignments();
  const reviewers = useReviewers();
  const create = useCreateAssignment();
  const verify = useVerifyReviewer();
  const [caseId, setCaseId] = useState('');
  const [reviewerId, setReviewerId] = useState('');
  const [reviewType, setReviewType] = useState('FIRST_PASS');
  const [qualification, setQualification] = useState({
    affiliation: '',
    reviewerRole: 'AGRONOMIST',
    qualificationEvidenceReference: '',
    verificationAuthority: '',
  });
  const rows = query.data ?? mine.data ?? [];
  return (
    <div>
      <PageHeader eyebrow="Governance operations" title="Assignments">
        Assignment status is auditable but never counts as completed human evidence.
      </PageHeader>
      {reviewers.data && (
        <div className="mb-6 grid gap-5 lg:grid-cols-2">
          <form
            className="space-y-3 rounded-2xl border bg-white p-5"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate({ caseId, reviewerId, reviewType });
            }}
          >
            <h2 className="font-semibold">Create qualified assignment</h2>
            <label className="block text-sm">
              Frozen case ID
              <input
                required
                value={caseId}
                onChange={(event) => setCaseId(event.target.value)}
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>
            <label className="block text-sm">
              Reviewer
              <select
                required
                value={reviewerId}
                onChange={(event) => setReviewerId(event.target.value)}
                className="mt-1 w-full rounded-lg border p-2"
              >
                <option value="">Select verified reviewer</option>
                {reviewers.data
                  .filter(
                    (row) =>
                      row.aiReviewerProfile?.qualificationStatus === 'QUALIFIED_VERIFIED' &&
                      row.aiReviewerProfile.status === 'ACTIVE',
                  )
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.firstName} {row.lastName}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-sm">
              Review type
              <select
                value={reviewType}
                onChange={(event) => setReviewType(event.target.value)}
                className="mt-1 w-full rounded-lg border p-2"
              >
                <option>FIRST_PASS</option>
                <option>SECOND_REVIEW</option>
              </select>
            </label>
            {create.error && (
              <p role="alert" className="text-sm text-rose-700">
                Assignment rejected. Verify case, qualification, and reviewer independence.
              </p>
            )}
            <button
              disabled={create.isPending}
              className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white"
            >
              Assign case
            </button>
          </form>
          <form
            className="space-y-3 rounded-2xl border bg-white p-5"
            onSubmit={(event) => {
              event.preventDefault();
              verify.mutate({
                reviewerId,
                input: {
                  identityVerified: true,
                  ...qualification,
                  qualificationStatus: 'QUALIFIED_VERIFIED',
                  status: 'ACTIVE',
                },
              });
            }}
          >
            <h2 className="font-semibold">Verify reviewer qualification</h2>
            <p className="text-xs text-amber-800">
              Only verify after independently checking identity and evidence. This action is
              audited.
            </p>
            <label className="block text-sm">
              Organization member
              <select
                required
                value={reviewerId}
                onChange={(event) => setReviewerId(event.target.value)}
                className="mt-1 w-full rounded-lg border p-2"
              >
                <option value="">Select member</option>
                {reviewers.data.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.firstName} {row.lastName}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Affiliation
              <input
                required
                value={qualification.affiliation}
                onChange={(event) =>
                  setQualification({ ...qualification, affiliation: event.target.value })
                }
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>
            <label className="block text-sm">
              Qualified role
              <select
                value={qualification.reviewerRole}
                onChange={(event) =>
                  setQualification({ ...qualification, reviewerRole: event.target.value })
                }
                className="mt-1 w-full rounded-lg border p-2"
              >
                <option>AGRONOMIST</option>
                <option>PLANT_PATHOLOGIST</option>
                <option>AUTHORIZED_DOMAIN_EXPERT</option>
              </select>
            </label>
            <label className="block text-sm">
              Evidence reference
              <input
                required
                value={qualification.qualificationEvidenceReference}
                onChange={(event) =>
                  setQualification({
                    ...qualification,
                    qualificationEvidenceReference: event.target.value,
                  })
                }
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>
            <label className="block text-sm">
              Verification authority
              <input
                required
                value={qualification.verificationAuthority}
                onChange={(event) =>
                  setQualification({ ...qualification, verificationAuthority: event.target.value })
                }
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>
            {verify.error && (
              <p role="alert" className="text-sm text-rose-700">
                Qualification verification was rejected.
              </p>
            )}
            <button
              disabled={verify.isPending}
              className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white"
            >
              Record verification
            </button>
          </form>
        </div>
      )}
      {query.isLoading && mine.isLoading ? (
        <Loading />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="p-3">Case</th>
                <th className="p-3">Review type</th>
                <th className="p-3">Reviewer</th>
                <th className="p-3">Status</th>
                <th className="p-3">Due</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-3 font-mono">
                    <Link
                      className="text-emerald-800 underline"
                      to={`/ai-governance/disease-review/cases/${encodeURIComponent(row.caseId)}`}
                    >
                      {row.caseId}
                    </Link>
                  </td>
                  <td className="p-3">{row.reviewType}</td>
                  <td className="p-3">
                    {row.reviewer
                      ? `${row.reviewer.firstName} ${row.reviewer.lastName}`
                      : 'Current reviewer'}
                  </td>
                  <td className="p-3">{row.status}</td>
                  <td className="p-3">
                    {row.dueAt ? new Date(row.dueAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="p-3">
                    {row.status !== 'CLOSED' && (
                      <button
                        className="text-rose-700 underline"
                        onClick={() => {
                          const reason = window.prompt('Reason for revocation');
                          if (reason)
                            void reviewApi
                              .revokeAssignment(row.id, reason)
                              .then(() => query.refetch());
                        }}
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="p-8 text-center text-slate-600">No assignments found.</p>
          )}
        </div>
      )}
    </div>
  );
}

export function AdjudicationsPage() {
  const [rows, setRows] = useState<unknown[] | null>(null);
  const [caseId, setCaseId] = useState('');
  const [assessmentIds, setAssessmentIds] = useState('');
  const [rationale, setRationale] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    void reviewApi
      .adjudications()
      .then(setRows)
      .catch(() => setRows([]));
  }, []);
  return (
    <div>
      <PageHeader eyebrow="Qualified adjudication" title="Disagreement queue">
        Adjudication requires two independent real assessments and a verified qualified adjudicator.
      </PageHeader>
      <form
        className="mb-6 space-y-3 rounded-2xl border bg-white p-5"
        onSubmit={(event) => {
          event.preventDefault();
          setError('');
          void reviewApi
            .adjudicate({
              caseId,
              reviewedAssessmentIds: assessmentIds
                .split(',')
                .map((value) => value.trim())
                .filter(Boolean),
              conclusion: 'AMBIGUOUS_VISUAL_EVIDENCE',
              evidenceQuality: 'LIMITED',
              rationale,
              supportingEvidence: [],
              attestation: true,
            })
            .then((created) => setRows([created, ...(rows ?? [])]))
            .catch(() =>
              setError(
                'Adjudication rejected. Two independent real assessments and verified credentials are required.',
              ),
            );
        }}
      >
        <h2 className="font-semibold">Submit qualified adjudication</h2>
        <label className="block text-sm">
          Case ID
          <input
            required
            value={caseId}
            onChange={(event) => setCaseId(event.target.value)}
            className="mt-1 w-full rounded-lg border p-2"
          />
        </label>
        <label className="block text-sm">
          Reviewed assessment IDs (comma-separated)
          <input
            required
            value={assessmentIds}
            onChange={(event) => setAssessmentIds(event.target.value)}
            className="mt-1 w-full rounded-lg border p-2"
          />
        </label>
        <label className="block text-sm">
          Reasoned adjudication
          <textarea
            required
            minLength={10}
            value={rationale}
            onChange={(event) => setRationale(event.target.value)}
            className="mt-1 min-h-28 w-full rounded-lg border p-2"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        <button className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">
          Submit adjudication
        </button>
      </form>
      {rows === null ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="rounded-xl border bg-white p-8 text-center text-slate-600">
          No submitted adjudications. Unresolved cases remain blocking.
        </p>
      ) : (
        <pre className="overflow-auto rounded-xl border bg-white p-5 text-xs">
          {JSON.stringify(rows, null, 2)}
        </pre>
      )}
    </div>
  );
}

export function ProgressPage() {
  const query = useReviewProgress();
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState />;
  const data = query.data;
  return (
    <div>
      <PageHeader eyebrow="Frozen 008L completion policy" title="Qualified review progress">
        Only submitted, validated, qualified, nonsynthetic evidence contributes to coverage.
      </PageHeader>
      <div className="space-y-5 rounded-2xl border bg-white p-6">
        <ProgressBar
          label="Mandatory first-pass completion"
          value={data.mandatoryCompletionPercent}
          detail={`${data.qualifiedFirstPassCount} qualified cases`}
        />
        <ProgressBar
          label="Frozen audit completion"
          value={data.auditCompletionPercent}
          detail={`${data.auditCompletedCount} of ${data.auditCases}`}
        />
        <dl className="grid gap-4 border-t pt-5 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-slate-500">Second reviews completed</dt>
            <dd className="text-2xl font-semibold">{data.qualifiedSecondReviewCount}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Unresolved disagreements</dt>
            <dd className="text-2xl font-semibold">{data.unresolvedDisagreements}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Synthetic test evidence</dt>
            <dd className="text-2xl font-semibold">{data.syntheticTestAssessments}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function ProgressBar({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span>
          {value.toFixed(2)}% · {detail}
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-emerald-700"
          style={{ width: `${Math.min(100, value)}%` }}
        />
      </div>
    </div>
  );
}
