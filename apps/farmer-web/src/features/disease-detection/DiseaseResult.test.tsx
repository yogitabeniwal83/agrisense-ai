import type { DiseaseDetection } from '@agrisense/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DiseaseResult } from './DiseaseResult';

describe('DiseaseResult', () => {
  it('shows confidence and reviewed guidance for a confident disease result', () => {
    render(
      <DiseaseResult
        scan={scan({
          diseaseName: 'Early blight',
          diseaseCode: 'TOMATO_EARLY_BLIGHT',
          confidence: '0.88',
          isHealthy: false,
          knowledge: {
            diseaseCode: 'TOMATO_EARLY_BLIGHT',
            name: 'Early blight',
            summary: 'Reviewed summary',
            symptoms: ['Concentric brown spots'],
            prevention: ['Keep foliage dry'],
            nextSteps: ['Consult a local agronomist'],
            version: 1,
            reviewedAt: '2026-10-15T00:00:00.000Z',
          },
        })}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Early blight' })).toBeInTheDocument();
    expect(screen.getByText('88%')).toBeInTheDocument();
    expect(screen.getByText('Concentric brown spots')).toBeInTheDocument();
    expect(screen.getByText(/not a confirmed diagnosis/i)).toBeInTheDocument();
  });

  it('does not present a low-confidence class as a diagnosis', () => {
    render(
      <DiseaseResult
        scan={scan({
          confidence: '0.42',
          diseaseName: null,
          diseaseCode: null,
          isHealthy: null,
          failureCode: 'DISEASE_PREDICTION_LOW_CONFIDENCE',
          failureMessage: 'Retake a clear close-up.',
          knowledge: null,
        })}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Result uncertain' })).toBeInTheDocument();
    expect(screen.getByText('Retake a clear close-up.')).toBeInTheDocument();
    expect(screen.queryByText('What to look for')).not.toBeInTheDocument();
  });
});

function scan(overrides: Partial<DiseaseDetection>): DiseaseDetection {
  return {
    id: 'scan-1',
    organizationId: 'organization-1',
    farmId: 'farm-1',
    fieldId: 'field-1',
    cropCycleId: 'cycle-1',
    cropId: 'crop-1',
    status: 'COMPLETED',
    originalFileName: 'leaf.png',
    mimeType: 'image/png',
    sizeBytes: 10,
    imageWidth: 320,
    imageHeight: 320,
    predictedClass: 'Tomato___Early_blight',
    diseaseCode: 'TOMATO_EARLY_BLIGHT',
    diseaseName: 'Early blight',
    confidence: '0.88',
    isHealthy: false,
    topPredictions: [],
    imageQuality: {
      acceptable: true,
      width: 320,
      height: 320,
      brightness: 100,
      sharpness: 10,
      reasons: [],
    },
    modelName: 'test-model',
    modelVersion: '1',
    failureCode: null,
    failureMessage: null,
    analyzedAt: '2026-10-15T00:00:00.000Z',
    createdAt: '2026-10-15T00:00:00.000Z',
    farm: { id: 'farm-1', name: 'Demo Farm' },
    field: { id: 'field-1', name: 'North Field' },
    cropCycle: { id: 'cycle-1', name: 'Tomato 2026', status: 'ACTIVE' },
    crop: { id: 'crop-1', code: 'TOMATO', name: 'Tomato' },
    knowledge: null,
    ...overrides,
  };
}
