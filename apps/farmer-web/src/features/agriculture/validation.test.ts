import { createFarmSchema, createFieldSchema } from '@agrisense/validation';

describe('farm and field validation', () => {
  it('requires a positive farm area and state', () => {
    const result = createFarmSchema.safeParse({
      name: 'Farm',
      farmType: 'OWNED',
      totalArea: '0',
      areaUnit: 'ACRE',
      state: '',
      country: 'India',
      irrigationSources: [],
      latitude: '',
      longitude: '',
    });
    expect(result.success).toBe(false);
  });

  it('accepts exact decimal field area and rejects invalid latitude', () => {
    expect(
      createFieldSchema.safeParse({
        name: 'North Field',
        area: '5.1250',
        areaUnit: 'ACRE',
        latitude: '29.5',
        longitude: '76.9',
      }).success,
    ).toBe(true);
    expect(
      createFieldSchema.safeParse({
        name: 'North Field',
        area: '5',
        areaUnit: 'ACRE',
        latitude: '91',
        longitude: '76.9',
      }).success,
    ).toBe(false);
  });
});
