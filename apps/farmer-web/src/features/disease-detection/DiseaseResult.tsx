import type { DiseaseDetection } from '@agrisense/types';
import { AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react';

export function DiseaseResult({ scan }: { scan: DiseaseDetection }) {
  const confidence = scan.confidence ? Math.round(Number(scan.confidence) * 100) : null;
  const uncertain = scan.failureCode === 'DISEASE_PREDICTION_LOW_CONFIDENCE';
  const rejected = scan.status === 'REJECTED' || scan.status === 'FAILED';
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex items-start gap-3">
        {rejected || uncertain ? (
          <AlertTriangle className="mt-0.5 text-amber-600" />
        ) : scan.isHealthy ? (
          <CheckCircle2 className="mt-0.5 text-emerald-600" />
        ) : (
          <HelpCircle className="mt-0.5 text-sky-700" />
        )}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Analysis result
          </p>
          <h2 className="mt-1 text-xl font-semibold">
            {rejected
              ? 'Analysis could not be completed'
              : uncertain
                ? 'Result uncertain'
                : scan.isHealthy
                  ? 'No supported disease confidently detected'
                  : (scan.diseaseName ?? 'Possible crop disease')}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {scan.failureMessage ??
              (scan.isHealthy
                ? 'This result does not guarantee the plant is disease-free. Continue field monitoring.'
                : 'This is an image-based screening result, not a confirmed diagnosis.')}
          </p>
        </div>
      </div>

      {confidence !== null && (
        <div className="mt-5">
          <div className="flex justify-between text-sm">
            <span>Model confidence</span>
            <strong>{confidence}%</strong>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-600"
              style={{ width: `${confidence}%` }}
            />
          </div>
        </div>
      )}

      {scan.knowledge && !uncertain && !scan.isHealthy && (
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          <Knowledge title="What to look for" items={scan.knowledge.symptoms} />
          <Knowledge title="Prevention" items={scan.knowledge.prevention} />
          <Knowledge title="Safe next steps" items={scan.knowledge.nextSteps} />
        </div>
      )}

      {scan.topPredictions && scan.topPredictions.length > 1 && (
        <details className="mt-6 rounded-xl bg-slate-50 p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            Other model predictions
          </summary>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            {scan.topPredictions.map((prediction) => (
              <li key={prediction.className} className="flex justify-between gap-4">
                <span>{prediction.className.replaceAll('_', ' ')}</span>
                <span>{Math.round(prediction.confidence * 100)}%</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        Before applying treatment, confirm the issue with a local agronomist or extension
        professional. Use only locally registered products and follow the label.
      </p>
      <p className="mt-4 text-xs text-slate-400">
        Model: {scan.modelName ?? 'Unavailable'} {scan.modelVersion ?? ''}
      </p>
    </section>
  );
}

function Knowledge({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
