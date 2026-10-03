import { HttpStatus, Injectable } from '@nestjs/common';
import {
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
    return this.prisma.weatherAlert.findMany({
      where: {
        organizationId: context.organizationId,
        farmId: scope?.farmId,
        fieldId: scope?.fieldId,
        status: query.status,
        severity: query.severity,
      },
      orderBy: [{ severity: 'desc' }, { startsAt: 'desc' }],
      take: query.limit,
      include: {
        farm: { select: { id: true, name: true } },
        field: { select: { id: true, name: true } },
      },
    });
  }

  async acknowledge(context: AuthContext, alertId: string) {
    const alert = await this.prisma.weatherAlert.findFirst({
      where: { id: alertId, organizationId: context.organizationId },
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
    const updated = await this.prisma.weatherAlert.update({
      where: { id: alertId },
      data: {
        status: WeatherAlertStatus.ACKNOWLEDGED,
        acknowledgedAt: new Date(),
        acknowledgedByUserId: context.userId,
      },
    });
    await this.audit.record({
      action: 'WEATHER_ALERT_ACKNOWLEDGED',
      entityType: 'WeatherAlert',
      entityId: alertId,
      organizationId: context.organizationId,
      actorUserId: context.userId,
    });
    return updated;
  }

  async evaluate(location: WeatherLocation, bundle: NormalizedWeatherBundle) {
    await this.expireElapsed(location.organizationId);
    const ruleCandidates = this.intelligence.alertMatches(bundle).map((match) => ({
      ...match,
      source: WeatherAlertSource.AGRISENSE_RULE,
      provider: bundle.provider,
      externalId: undefined,
    }));
    const providerCandidates = bundle.providerAlerts.map((alert) => ({
      type: providerType(alert.type),
      severity: alert.severity,
      title: alert.title,
      message: alert.message,
      startsAt: alert.startsAt,
      endsAt: alert.endsAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      source: WeatherAlertSource.PROVIDER,
      provider: bundle.provider,
      externalId: alert.externalId,
    }));
    const candidates = [...ruleCandidates, ...providerCandidates];
    const fingerprints: string[] = [];
    for (const candidate of candidates) {
      const type = candidate.type as WeatherAlertType;
      const fingerprint = this.fingerprint(
        location,
        candidate.source,
        type,
        candidate.startsAt,
        candidate.externalId,
      );
      fingerprints.push(fingerprint);
      await this.prisma.weatherAlert.upsert({
        where: {
          organizationId_fingerprint: {
            organizationId: location.organizationId,
            fingerprint,
          },
        },
        update: {
          severity: candidate.severity as WeatherAlertSeverity,
          status: WeatherAlertStatus.ACTIVE,
          title: candidate.title,
          message: candidate.message,
          startsAt: new Date(candidate.startsAt),
          endsAt: new Date(candidate.endsAt),
        },
        create: {
          organizationId: location.organizationId,
          farmId: location.farmId,
          fieldId: location.fieldId,
          source: candidate.source,
          provider: candidate.provider,
          providerExternalId: candidate.externalId,
          fingerprint,
          type,
          severity: candidate.severity as WeatherAlertSeverity,
          title: candidate.title,
          message: candidate.message,
          startsAt: new Date(candidate.startsAt),
          endsAt: new Date(candidate.endsAt),
        },
      });
    }
    await this.prisma.weatherAlert.updateMany({
      where: {
        organizationId: location.organizationId,
        farmId: location.farmId,
        fieldId: location.fieldId ?? null,
        source: WeatherAlertSource.AGRISENSE_RULE,
        status: WeatherAlertStatus.ACTIVE,
        ...(fingerprints.length ? { fingerprint: { notIn: fingerprints } } : {}),
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
  }

  private expireElapsed(organizationId: string) {
    return this.prisma.weatherAlert.updateMany({
      where: {
        organizationId,
        status: WeatherAlertStatus.ACTIVE,
        endsAt: { lt: new Date() },
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
  }

  private fingerprint(
    location: WeatherLocation,
    source: WeatherAlertSource,
    type: WeatherAlertType,
    startsAt: string,
    externalId?: string,
  ) {
    const bucket = new Date(startsAt).toISOString().slice(0, 13);
    const eventKey =
      source === WeatherAlertSource.AGRISENSE_RULE ? 'active-rule' : (externalId ?? bucket);
    return createHash('sha256')
      .update(
        `${location.organizationId}:${location.farmId}:${location.fieldId ?? 'farm'}:${source}:${type}:${eventKey}`,
      )
      .digest('hex');
  }
}

function providerType(type: string) {
  const normalized = type.trim().toUpperCase().replaceAll('-', '_').replaceAll(' ', '_');
  return Object.values(WeatherAlertType).includes(normalized as WeatherAlertType)
    ? (normalized as WeatherAlertType)
    : WeatherAlertType.OTHER;
}
