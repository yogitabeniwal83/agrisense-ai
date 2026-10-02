import { AreaUnit, Prisma } from '@prisma/client';

const HECTARE_TO_ACRE = new Prisma.Decimal('2.47105381');

export function toAcres(value: Prisma.Decimal.Value, unit: AreaUnit) {
  const area = new Prisma.Decimal(value);
  return unit === AreaUnit.HECTARE ? area.mul(HECTARE_TO_ACRE) : area;
}

export function fromAcres(value: Prisma.Decimal.Value, unit: AreaUnit) {
  const area = new Prisma.Decimal(value);
  return unit === AreaUnit.HECTARE ? area.div(HECTARE_TO_ACRE) : area;
}

export function decimalString(value: Prisma.Decimal.Value) {
  return new Prisma.Decimal(value).toDecimalPlaces(8).toFixed();
}

export function sumAreaGroups(
  groups: Array<{
    areaUnit: AreaUnit;
    _sum?: {
      area?: Prisma.Decimal | null;
      totalArea?: Prisma.Decimal | null;
      cultivationArea?: Prisma.Decimal | null;
    } | null;
  }>,
) {
  return groups.reduce(
    (sum, group) =>
      sum.add(
        toAcres(
          group._sum?.area ?? group._sum?.totalArea ?? group._sum?.cultivationArea ?? 0,
          group.areaUnit,
        ),
      ),
    new Prisma.Decimal(0),
  );
}

export async function withSerializableRetry<T>(work: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (
        attempt >= attempts ||
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2034'
      ) {
        throw error;
      }
    }
  }
}
