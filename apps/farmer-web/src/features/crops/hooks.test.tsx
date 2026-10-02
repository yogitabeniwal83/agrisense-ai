import type { CropCycle, CropCycleStage, CropStageDefinition } from '@agrisense/types';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '../../lib/query-client';
import { apiClient } from '../../services/api-client';
import { cropKeys, useAdvanceCropStage, useCropCycleAction } from './hooks';

vi.mock('../../services/api-client', () => ({
  apiClient: { post: vi.fn() },
}));

describe('crop lifecycle mutations', () => {
  beforeEach(() => {
    queryClient.clear();
    vi.clearAllMocks();
  });

  it('invalidates crop detail and stage history after starting a crop', async () => {
    const cycle = {
      id: 'cycle-id',
      fieldId: 'field-id',
      farmId: 'farm-id',
    } as CropCycle;
    vi.mocked(apiClient.post).mockResolvedValue({ data: { data: cycle } });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useCropCycleAction(cycle.id), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });

    await act(async () => {
      await result.current.start.mutateAsync();
    });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: cropKeys.detail(cycle.id) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: cropKeys.stages(cycle.id) });
  });

  it('updates the crop detail cache immediately after failure', async () => {
    const activeCycle = {
      id: 'failure-cycle-id',
      fieldId: 'field-id',
      farmId: 'farm-id',
      status: 'ACTIVE',
    } as CropCycle;
    const failedCycle = {
      ...activeCycle,
      status: 'FAILED',
      failedAt: '2026-09-29T00:00:00.000Z',
      failureReason: 'Pest attack',
      failureNotes: 'Severe pest infestation damaged the crop.',
    } as CropCycle;
    queryClient.setQueryData(cropKeys.detail(activeCycle.id), activeCycle);
    vi.mocked(apiClient.post).mockResolvedValue({ data: { data: failedCycle } });
    const { result } = renderHook(() => useCropCycleAction(activeCycle.id), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });

    await act(async () => {
      await result.current.fail.mutateAsync({
        date: '2026-09-29',
        reason: 'Pest attack',
        notes: 'Severe pest infestation damaged the crop.',
      });
    });

    expect(queryClient.getQueryData<CropCycle>(cropKeys.detail(activeCycle.id))).toEqual(
      failedCycle,
    );
  });

  it('updates current stage and lifecycle caches immediately after advancing', async () => {
    const sowing = { id: 'stage-1', name: 'Sowing', sequence: 1 } as CropStageDefinition;
    const germination = {
      id: 'stage-2',
      name: 'Germination',
      sequence: 2,
    } as CropStageDefinition;
    const activeCycle = {
      id: 'advance-cycle-id',
      fieldId: 'field-id',
      farmId: 'farm-id',
      status: 'ACTIVE',
      currentStageDefinitionId: sowing.id,
      currentStageDefinition: sowing,
      _count: { stageHistory: 1, activities: 0 },
    } as CropCycle;
    const currentHistory = {
      id: 'history-1',
      cropCycleId: activeCycle.id,
      stageDefinitionId: sowing.id,
      startedAt: '2026-11-10T00:00:00.000Z',
      endedAt: null,
      notes: null,
      stageDefinition: sowing,
    } as CropCycleStage;
    const nextHistory = {
      id: 'history-2',
      cropCycleId: activeCycle.id,
      stageDefinitionId: germination.id,
      startedAt: '2026-11-20T00:00:00.000Z',
      endedAt: null,
      notes: 'Healthy progression',
      stageDefinition: germination,
    } as CropCycleStage;
    queryClient.setQueryData(cropKeys.detail(activeCycle.id), activeCycle);
    queryClient.setQueryData(cropKeys.stages(activeCycle.id), [currentHistory]);
    vi.mocked(apiClient.post).mockResolvedValue({ data: { data: nextHistory } });
    const { result } = renderHook(() => useAdvanceCropStage(activeCycle.id), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });

    await act(async () => {
      await result.current.mutateAsync({
        stageDefinitionId: germination.id,
        startedAt: '2026-11-20',
        notes: 'Healthy progression',
      });
    });

    expect(queryClient.getQueryData<CropCycle>(cropKeys.detail(activeCycle.id))).toEqual(
      expect.objectContaining({
        currentStageDefinitionId: germination.id,
        currentStageDefinition: germination,
        _count: { stageHistory: 2, activities: 0 },
      }),
    );
    expect(queryClient.getQueryData<CropCycleStage[]>(cropKeys.stages(activeCycle.id))).toEqual([
      expect.objectContaining({ id: currentHistory.id, endedAt: nextHistory.startedAt }),
      nextHistory,
    ]);
  });
});
