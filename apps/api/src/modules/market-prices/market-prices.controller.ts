import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import {
  CreateMarketWatchDto,
  CropSummaryQueryDto,
  MarketAlertQueryDto,
  MarketListQueryDto,
  MarketPriceQueryDto,
  MarketWatchQueryDto,
  RelevantMarketsQueryDto,
  UpdateMarketWatchDto,
} from './dto/market-price.dto';
import { MarketPricesService } from './market-prices.service';

@ApiTags('Market Prices', 'Market Intelligence', 'Market Watches', 'Market Alerts')
@ApiBearerAuth('access-token')
@Controller('market-prices')
export class MarketPricesController {
  constructor(private readonly marketsService: MarketPricesService) {}

  @Get('markets')
  @RequirePermissions(PERMISSION_CODES.MARKET_PRICE_READ)
  markets(@Query() query: MarketListQueryDto) {
    return this.ok(this.marketsService.markets(query));
  }

  @Get('relevant-markets')
  @RequirePermissions(PERMISSION_CODES.MARKET_PRICE_READ)
  relevant(@CurrentAuth() context: AuthContext, @Query() query: RelevantMarketsQueryDto) {
    return this.ok(this.marketsService.relevantMarkets(context, query));
  }

  @Get('latest')
  @RequirePermissions(PERMISSION_CODES.MARKET_PRICE_READ)
  latest(@CurrentAuth() context: AuthContext, @Query() query: MarketPriceQueryDto) {
    return this.ok(this.marketsService.latest(context, query));
  }

  @Get('crops/:cropId/latest')
  @RequirePermissions(PERMISSION_CODES.MARKET_PRICE_READ)
  cropLatest(
    @CurrentAuth() context: AuthContext,
    @Param('cropId', new ParseUUIDPipe()) cropId: string,
    @Query() query: MarketPriceQueryDto,
  ) {
    return this.ok(this.marketsService.latest(context, query, cropId));
  }

  @Get('markets/:marketId/latest')
  @RequirePermissions(PERMISSION_CODES.MARKET_PRICE_READ)
  marketLatest(
    @CurrentAuth() context: AuthContext,
    @Param('marketId', new ParseUUIDPipe()) marketId: string,
    @Query() query: MarketPriceQueryDto,
  ) {
    return this.ok(this.marketsService.latest(context, query, undefined, marketId));
  }

  @Get('history')
  @RequirePermissions(PERMISSION_CODES.MARKET_PRICE_HISTORY_READ)
  history(@CurrentAuth() context: AuthContext, @Query() query: MarketPriceQueryDto) {
    return this.ok(this.marketsService.history(context, query));
  }

  @Get('compare')
  @RequirePermissions(PERMISSION_CODES.MARKET_PRICE_HISTORY_READ)
  compare(@CurrentAuth() context: AuthContext, @Query() query: MarketPriceQueryDto) {
    return this.ok(this.marketsService.compare(context, query));
  }

  @Get('crops/:cropId/summary')
  @RequirePermissions(PERMISSION_CODES.MARKET_INTELLIGENCE_READ)
  cropSummary(
    @CurrentAuth() context: AuthContext,
    @Param('cropId', new ParseUUIDPipe()) cropId: string,
    @Query() query: CropSummaryQueryDto,
  ) {
    return this.ok(this.marketsService.cropSummary(context, cropId, query));
  }

  @Get('crop-cycles/:cropCycleId/intelligence')
  @RequirePermissions(PERMISSION_CODES.MARKET_INTELLIGENCE_READ)
  cropCycleIntelligence(
    @CurrentAuth() context: AuthContext,
    @Param('cropCycleId', new ParseUUIDPipe()) cropCycleId: string,
  ) {
    return this.ok(this.marketsService.cropCycleIntelligence(context, cropCycleId));
  }

  @Get('watches')
  @RequirePermissions(PERMISSION_CODES.MARKET_ALERT_READ)
  watches(@CurrentAuth() context: AuthContext, @Query() query: MarketWatchQueryDto) {
    return this.ok(this.marketsService.watches(context, query));
  }

  @Post('watches')
  @RequirePermissions(PERMISSION_CODES.MARKET_ALERT_MANAGE)
  createWatch(@CurrentAuth() context: AuthContext, @Body() dto: CreateMarketWatchDto) {
    return this.ok(this.marketsService.createWatch(context, dto), 'Market watch created');
  }

  @Patch('watches/:watchId')
  @RequirePermissions(PERMISSION_CODES.MARKET_ALERT_MANAGE)
  updateWatch(
    @CurrentAuth() context: AuthContext,
    @Param('watchId', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateMarketWatchDto,
  ) {
    return this.ok(this.marketsService.updateWatch(context, id, dto), 'Market watch updated');
  }

  @Delete('watches/:watchId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.MARKET_ALERT_MANAGE)
  async archiveWatch(
    @CurrentAuth() context: AuthContext,
    @Param('watchId', new ParseUUIDPipe()) id: string,
  ) {
    await this.marketsService.archiveWatch(context, id);
    return { success: true, message: 'Market watch archived' };
  }

  @Get('alerts')
  @RequirePermissions(PERMISSION_CODES.MARKET_ALERT_READ)
  alerts(@CurrentAuth() context: AuthContext, @Query() query: MarketAlertQueryDto) {
    return this.ok(this.marketsService.alerts(context, query));
  }

  @Post('alerts/:alertId/acknowledge')
  @RequirePermissions(PERMISSION_CODES.MARKET_ALERT_MANAGE)
  acknowledge(
    @CurrentAuth() context: AuthContext,
    @Param('alertId', new ParseUUIDPipe()) id: string,
  ) {
    return this.ok(this.marketsService.acknowledgeAlert(context, id), 'Market alert acknowledged');
  }

  private async ok<T>(value: Promise<T>, message?: string) {
    return { success: true, data: await value, ...(message ? { message } : {}) };
  }
}
