export type CropStageSeed = Readonly<{
  code: string;
  name: string;
  typicalStartDay?: number;
  typicalEndDay?: number;
  isHarvestStage?: boolean;
}>;

type SeedCropCode =
  | 'WHEAT'
  | 'RICE'
  | 'MUSTARD'
  | 'MAIZE'
  | 'COTTON'
  | 'SUGARCANE'
  | 'POTATO'
  | 'TOMATO'
  | 'ONION'
  | 'SOYBEAN';

export const CROP_STAGE_SEEDS: Record<SeedCropCode, readonly CropStageSeed[]> = {
  WHEAT: [
    { code: 'SOWING', name: 'Sowing' },
    { code: 'GERMINATION', name: 'Germination' },
    { code: 'TILLERING', name: 'Tillering' },
    { code: 'FLOWERING', name: 'Flowering' },
    { code: 'GRAIN_FILLING', name: 'Grain filling' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  RICE: [
    { code: 'NURSERY', name: 'Nursery' },
    { code: 'TRANSPLANTING', name: 'Transplanting' },
    { code: 'TILLERING', name: 'Tillering' },
    { code: 'PANICLE_INITIATION', name: 'Panicle initiation' },
    { code: 'GRAIN_FILLING', name: 'Grain filling' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  MUSTARD: [
    { code: 'SOWING', name: 'Sowing' },
    { code: 'GERMINATION', name: 'Germination' },
    { code: 'ESTABLISHMENT', name: 'Seedling / establishment' },
    { code: 'VEGETATIVE', name: 'Vegetative growth' },
    { code: 'FLOWERING', name: 'Flowering' },
    { code: 'POD_DEVELOPMENT', name: 'Pod / siliqua development' },
    { code: 'MATURITY', name: 'Maturity' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  MAIZE: [
    { code: 'SOWING', name: 'Sowing' },
    { code: 'GERMINATION', name: 'Germination' },
    { code: 'VEGETATIVE', name: 'Vegetative growth' },
    { code: 'TASSELING', name: 'Tasseling' },
    { code: 'SILKING', name: 'Silking' },
    { code: 'GRAIN_FILLING', name: 'Grain filling' },
    { code: 'MATURITY', name: 'Maturity' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  COTTON: [
    { code: 'SOWING', name: 'Sowing' },
    { code: 'GERMINATION', name: 'Germination' },
    { code: 'SEEDLING', name: 'Seedling establishment' },
    { code: 'VEGETATIVE', name: 'Vegetative growth' },
    { code: 'SQUARING', name: 'Square formation' },
    { code: 'FLOWERING', name: 'Flowering' },
    { code: 'BOLL_DEVELOPMENT', name: 'Boll development' },
    { code: 'BOLL_OPENING', name: 'Boll opening' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  SUGARCANE: [
    { code: 'PLANTING', name: 'Planting' },
    { code: 'GERMINATION', name: 'Germination' },
    { code: 'TILLERING', name: 'Tillering' },
    { code: 'GRAND_GROWTH', name: 'Grand growth' },
    { code: 'MATURATION', name: 'Maturation' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  POTATO: [
    { code: 'PLANTING', name: 'Planting' },
    { code: 'EMERGENCE', name: 'Emergence' },
    { code: 'VEGETATIVE', name: 'Vegetative growth' },
    { code: 'TUBER_INITIATION', name: 'Tuber initiation' },
    { code: 'TUBER_BULKING', name: 'Tuber bulking' },
    { code: 'MATURITY', name: 'Maturity' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  TOMATO: [
    { code: 'NURSERY', name: 'Nursery' },
    { code: 'TRANSPLANTING', name: 'Transplanting' },
    { code: 'VEGETATIVE', name: 'Vegetative growth' },
    { code: 'FLOWERING', name: 'Flowering' },
    { code: 'FRUITING', name: 'Fruiting' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  ONION: [
    { code: 'SOWING', name: 'Sowing' },
    { code: 'GERMINATION', name: 'Germination' },
    { code: 'SEEDLING', name: 'Seedling establishment' },
    { code: 'TRANSPLANTING', name: 'Transplanting' },
    { code: 'VEGETATIVE', name: 'Vegetative growth' },
    { code: 'BULB_INITIATION', name: 'Bulb initiation' },
    { code: 'BULB_DEVELOPMENT', name: 'Bulb development' },
    { code: 'MATURITY', name: 'Maturity' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
  SOYBEAN: [
    { code: 'SOWING', name: 'Sowing' },
    { code: 'GERMINATION', name: 'Germination' },
    { code: 'VEGETATIVE', name: 'Vegetative growth' },
    { code: 'FLOWERING', name: 'Flowering' },
    { code: 'POD_DEVELOPMENT', name: 'Pod development' },
    { code: 'SEED_FILLING', name: 'Seed filling' },
    { code: 'MATURITY', name: 'Maturity' },
    { code: 'HARVEST', name: 'Harvest', isHarvestStage: true },
  ],
};

export function validateCropStageSeeds(
  stageSets: Record<string, readonly CropStageSeed[]> = CROP_STAGE_SEEDS,
) {
  for (const [cropCode, stages] of Object.entries(stageSets)) {
    if (stages.length === 0) throw new Error(`${cropCode} must define at least one crop stage`);

    const codes = new Set<string>();
    let harvestCount = 0;
    stages.forEach((stage, index) => {
      if (codes.has(stage.code))
        throw new Error(`${cropCode} has duplicate stage code ${stage.code}`);
      codes.add(stage.code);
      validateTiming(cropCode, stage);

      if (stage.isHarvestStage) harvestCount += 1;
      const isFinal = index === stages.length - 1;
      if (Boolean(stage.isHarvestStage) !== isFinal)
        throw new Error(`${cropCode} must flag only its final stage as the harvest stage`);
    });

    if (harvestCount !== 1)
      throw new Error(`${cropCode} must define exactly one final harvest stage`);
  }
}

function validateTiming(cropCode: string, stage: CropStageSeed) {
  for (const [field, value] of [
    ['typicalStartDay', stage.typicalStartDay],
    ['typicalEndDay', stage.typicalEndDay],
  ] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 0))
      throw new Error(`${cropCode}.${stage.code} ${field} must be a non-negative integer`);
  }

  if (
    stage.typicalStartDay !== undefined &&
    stage.typicalEndDay !== undefined &&
    stage.typicalEndDay < stage.typicalStartDay
  )
    throw new Error(`${cropCode}.${stage.code} typicalEndDay must not precede typicalStartDay`);
}
