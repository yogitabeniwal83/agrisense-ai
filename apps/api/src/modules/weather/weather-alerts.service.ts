import { HttpStatus, Injectable } from '@nestjs/common';
import {
  Prisma,
  WeatherAlertSeverity,
  WeatherAlertSource,
  WeatherAlertStatus,
  WeatherAlertType,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { NormalizedWeatherBundle, WeatherLocation } from './domain/weather.types';
import type { WeatherAlertQueryDto } from './dto/weather-query.dto';
import { WeatherIntelligenceService } from './weather-intelligence.service';

type AlertCandidate = {
  type: WeatherAlertType;
  severity: WeatherAlertSeverity;
  title: string;
  message: string;
  startsAt: string;
  endsAt: string;
  source: WeatherAlertSource;
  provider: string;
  externalId?: string;
};

@Injectable()
export class WeatherAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly intelligence: WeatherIntelligenceService,
    private readonly audit: AuditService,
  ) {}

  async list(
    context: AuthContext,
    query: WeatherAlertQueryDto,
    scope?: { farmId?: string; fieldId?: string },
  ) {
    await this.expireElapsed(context.organizationId);
    const alerts = await this.prisma.weatherAlert.findMany({
      where: {
        organizationId: context.organizationId,
        farmId: scope?.farmId,
        fieldId: scope?.fieldId,
        status:
          query.status === WeatherAlertStatus.ACTIVE
            ? { in: [WeatherAlertStatus.ACTIVE, WeatherAlertStatus.ACKNOWLEDGED] }
            : query.status,
        severity: query.severity,
      },
      orderBy: [{ severity: 'desc' }, { startsAt: 'desc' }],
      take: query.limit,
      select: {
        ...weatherAlertFields,
        farm: { select: { id: true, name: true } },
        field: { select: { id: true, name: true } },
        acknowledgements: {
          where: { userId: context.userId },
          select: { acknowledgedAt: true },
          take: 1,
        },
      },
    });
    return alerts.map((alert) => presentAlert(alert));
  }

  async acknowledge(context: AuthContext, alertId: string) {
    const alert = await this.prisma.weatherAlert.findFirst({
      where: { id: alertId, organizationId: context.organizationId },
      select: {
        ...weatherAlertFields,
        farm: { select: { id: true, name: true } },
        field: { select: { id: true, name: true } },
        acknowledgements: {
          where: { userId: context.userId },
          select: { acknowledgedAt: true },
          take: 1,
        },
      },
    });
    if (!alert)
      throw new ApiException(
        'Weather alert not found',
        'WEATHER_ALERT_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    if (alert.status === WeatherAlertStatus.EXPIRED)
      throw new ApiException(
        'Expired weather alerts cannot be acknowledged',
        'WEATHER_ALERT_EXPIRED',
        HttpStatus.CONFLICT,
      );
    if (alert.acknowledgements.length)
      throw new ApiException(
        'Weather alert is already acknowledged',
        'WEATHER_ALERT_ALREADY_ACKNOWLEDGED',
        HttpStatus.CONFLICT,
      );
    let acknowledgement: { acknowledgedAt: Date };
    try {
      acknowledgement = await this.prisma.weatherAlertAcknowledgement.create({
        data: { weatherAlertId: alertId, userId: context.userId },
        select: { acknowledgedAt: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(
          'Weather alert is already acknowledged',
          'WEATHER_ALERT_ALREADY_ACKNOWLEDGED',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
    await this.audit.record({
      action: 'WEATHER_ALERT_ACKNOWLEDGED',
      entityType: 'WeatherAlert',
      entityId: alertId,
      organizationId: context.organizationId,
      actorUserId: context.userId,
    });
    return presentAlert(alert, acknowledgement);
  }

  async evaluate(location: WeatherLocation, bundle: NormalizedWeatherBundle) {
    await this.expireElapsed(location.organizationId);
    const ruleCandidates: AlertCandidate[] = this.intelligence
      .alertMatches(bundle)
      .map((match) => ({
        ...match,
        type: match.type as WeatherAlertType,
        severity: match.severity as WeatherAlertSeverity,
        source: WeatherAlertSource.AGRISENSE_RULE,
        provider: bundle.provider,
        externalId: undefined,
      }));
    const providerCandidates: AlertCandidate[] = bundle.providerAlerts.map((alert) => ({
      type: providerType(alert.type),
      severity: alert.severity as WeatherAlertSeverity,
      title: alert.title,
      message: alert.message,
      startsAt: alert.startsAt,
      endsAt: alert.endsAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      source: WeatherAlertSource.PROVIDER,
      provider: bundle.provider,
      externalId: alert.externalId?.trim() || undefined,
    }));
    const candidates = [...ruleCandidates, ...providerCandidates];
    const ruleFingerprints: string[] = [];
    const providerFingerprints: string[] = [];
    for (const candidate of candidates) {
      const fingerprint = this.fingerprint(location, candidate);
      (candidate.source === WeatherAlertSource.PROVIDER
        ? providerFingerprints
        : ruleFingerprints
      ).push(fingerprint);
      const existing = await this.prisma.weatherAlert.findUnique({
        where: {
          organizationId_fingerprint: {
            organizationId: location.organizationId,
            fingerprint,
          },
        },
        select: { id: true, status: true, updatedAt: true },
      });
      const reactivated = existing?.status === WeatherAlertStatus.EXPIRED;
      const legacyAcknowledged = existing?.status === WeatherAlertStatus.ACKNOWLEDGED;
      const upsert = {
        where: {
          organizationId_fingerprint: {
            organizationId: location.organizationId,
            fingerprint,
          },
        },
        update: {
          type: candidate.type,
          severity: candidate.severity as WeatherAlertSeverity,
          provider: candidate.provider,
          providerExternalId: candidate.externalId,
          title: candidate.title,
          message: candidate.message,
          startsAt: new Date(candidate.startsAt),
          endsAt: new Date(candidate.endsAt),
          ...(reactivated || legacyAcknowledged
            ? {
                status: WeatherAlertStatus.ACTIVE,
              }
            : {}),
          ...(reactivated
            ? {
                acknowledgedAt: null,
                acknowledgedByUserId: null,
              }
            : {}),
        },
        create: {
          organizationId: location.organizationId,
          farmId: location.farmId,
          fieldId: location.fieldId,
          source: candidate.source,
          provider: candidate.provider,
          providerExternalId: candidate.externalId,
          fingerprint,
          type: candidate.type,
          severity: candidate.severity,
          title: candidate.title,
          message: candidate.message,
          startsAt: new Date(candidate.startsAt),
          endsAt: new Date(candidate.endsAt),
        },
      } satisfies Prisma.WeatherAlertUpsertArgs;
      if (reactivated) {
        await this.prisma.$transaction(async (transaction) => {
          await transaction.weatherAlert.update({
            where: { id: existing.id },
            data: {
              fingerprint: this.archivedFingerprint(existing.id, existing.updatedAt),
            },
          });
          await transaction.weatherAlert.upsert(upsert);
        });
      } else {
        await this.prisma.weatherAlert.upsert(upsert);
      }
    }
    await this.prisma.weatherAlert.updateMany({
      where: {
        organizationId: location.organizationId,
        farmId: location.farmId,
        fieldId: location.fieldId ?? null,
        source: WeatherAlertSource.AGRISENSE_RULE,
        status: {
          in: [WeatherAlertStatus.ACTIVE, WeatherAlertStatus.ACKNOWLEDGED],
        },
        ...(ruleFingerprints.length ? { fingerprint: { notIn: ruleFingerprints } } : {}),
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
    await this.prisma.weatherAlert.updateMany({
      where: {
        organizationId: location.organizationId,
        farmId: location.farmId,
        fieldId: location.fieldId ?? null,
        source: WeatherAlertSource.PROVIDER,
        provider: bundle.provider,
        status: {
          in: [WeatherAlertStatus.ACTIVE, WeatherAlertStatus.ACKNOWLEDGED],
        },
        ...(providerFingerprints.length ? { fingerprint: { notIn: providerFingerprints } } : {}),
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
    await this.expireElapsed(location.organizationId);
  }

  private expireElapsed(organizationId: string) {
    return this.prisma.weatherAlert.updateMany({
      where: {
        organizationId,
        status: {
          in: [WeatherAlertStatus.ACTIVE, WeatherAlertStatus.ACKNOWLEDGED],
        },
        endsAt: { lt: new Date() },
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
  }

  private fingerprint(location: WeatherLocation, candidate: AlertCandidate) {
    const provider = candidate.provider.trim().toLowerCase();
    const externalId = candidate.externalId?.trim();
    const eventKey =
      candidate.source === WeatherAlertSource.AGRISENSE_RULE
        ? `${candidate.type}:active-rule`
        : externalId
          ? `${provider}:external:${externalId}`
          : `${provider}:derived:${candidate.type}:${normalize(candidate.title)}:${new Date(candidate.startsAt).toISOString()}`;
    return createHash('sha256')
      .update(
        `${location.organizationId}:${location.farmId}:${location.fieldId ?? 'farm'}:${candidate.source}:${eventKey}`,
      )
      .digest('hex');
  }

  private archivedFingerprint(alertId: string, updatedAt: Date) {
    return createHash('sha256')
      .update(`${alertId}:${updatedAt.toISOString()}:expired-occurrence`)
      .digest('hex');
  }
}

function normalize(value: string) {
  return value.trim().toLowerCase().replaceAll(/\s+/g, ' ');
}

const weatherAlertFields = {
  id: true,
  organizationId: true,
  farmId: true,
  fieldId: true,
  source: true,
  provider: true,
  type: true,
  severity: true,
  status: true,
  title: true,
  message: true,
  startsAt: true,
  endsAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.WeatherAlertSelect;

function presentAlert<
  T extends {
    status: WeatherAlertStatus;
    acknowledgements: Array<{ acknowledgedAt: Date }>;
  },
>(alert: T, acknowledgement?: { acknowledgedAt: Date }) {
  const { acknowledgements, ...data } = alert;
  const currentAcknowledgement = acknowledgement ?? acknowledgements[0];
  return {
    ...data,
    status:
      data.status === WeatherAlertStatus.ACKNOWLEDGED ? WeatherAlertStatus.ACTIVE : data.status,
    acknowledged: Boolean(currentAcknowledgement),
    acknowledgedAt: currentAcknowledgement?.acknowledgedAt ?? null,
  };
}

function providerType(type: string) {
  const normalized = type.trim().toUpperCase().replaceAll('-', '_').replaceAll(' ', '_');
  return Object.values(WeatherAlertType).includes(normalized as WeatherAlertType)
    ? (normalized as WeatherAlertType)
    : WeatherAlertType.OTHER;
}
