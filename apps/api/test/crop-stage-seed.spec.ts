import {
  CROP_STAGE_SEEDS,
  type CropStageSeed,
  validateCropStageSeeds,
} from '../prisma/seed-data/crop-stage-definitions';

describe('crop stage seed definitions', () => {
  it('keeps Mustard ordered with nullable timing and only the final Harvest stage flagged', () => {
    const mustard = CROP_STAGE_SEEDS.MUSTARD;

    expect(mustard.map(({ name }) => name)).toEqual([
      'Sowing',
      'Germination',
      'Seedling / establishment',
      'Vegetative growth',
      'Flowering',
      'Pod / siliqua development',
      'Maturity',
      'Harvest',
    ]);
    expect(mustard.map((_, index) => index + 1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(mustard.every(({ typicalStartDay }) => typicalStartDay === undefined)).toBe(true);
    expect(mustard.every(({ typicalEndDay }) => typicalEndDay === undefined)).toBe(true);
    expect(mustard.filter(({ isHarvestStage }) => isHarvestStage)).toEqual([
      expect.objectContaining({ code: 'HARVEST', name: 'Harvest' }),
    ]);
    expect(() => validateCropStageSeeds()).not.toThrow();
  });

  it('accepts non-negative, chronological optional timing metadata', () => {
    expect(() =>
      validateCropStageSeeds({
        TEST: [
          { code: 'START', name: 'Start', typicalStartDay: 0, typicalEndDay: 4 },
          {
            code: 'HARVEST',
            name: 'Harvest',
            typicalStartDay: 90,
            typicalEndDay: 100,
            isHarvestStage: true,
          },
        ],
      }),
    ).not.toThrow();
  });

  it.each([
    [{ code: 'START', name: 'Start', typicalStartDay: -1 }, 'typicalStartDay'],
    [{ code: 'START', name: 'Start', typicalEndDay: -1 }, 'typicalEndDay'],
    [
      { code: 'START', name: 'Start', typicalStartDay: 10, typicalEndDay: 9 },
      'typicalEndDay must not precede typicalStartDay',
    ],
  ] as Array<[CropStageSeed, string]>)('rejects invalid timing: %s', (stage, message) => {
    expect(() =>
      validateCropStageSeeds({
        TEST: [stage, { code: 'HARVEST', name: 'Harvest', isHarvestStage: true }],
      }),
    ).toThrow(message);
  });

  it('rejects a harvest flag on a non-final stage or a missing final harvest flag', () => {
    expect(() =>
      validateCropStageSeeds({
        TEST: [
          { code: 'START', name: 'Start', isHarvestStage: true },
          { code: 'END', name: 'End' },
        ],
      }),
    ).toThrow('must flag only its final stage as the harvest stage');
    expect(() => validateCropStageSeeds({ TEST: [{ code: 'END', name: 'End' }] })).toThrow(
      'must flag only its final stage as the harvest stage',
    );
  });
});
