export type UserRole =
  | 'SUPER_ADMIN'
  | 'ORGANIZATION_OWNER'
  | 'ORGANIZATION_ADMIN'
  | 'FARM_MANAGER'
  | 'FARM_STAFF'
  | 'BUSINESS_OWNER'
  | 'BUSINESS_STAFF';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface AuthUser {
  id: string;
  email: string | null;
  firstName: string;
  lastName: string;
}
export interface Organization {
  id: string;
  name: string;
  type: 'FARMER' | 'AGRI_BUSINESS' | 'FPO' | 'ENTERPRISE';
  status?: string;
  _count?: { memberships: number };
}
export interface AuthSession {
  accessToken: string;
  user: AuthUser;
  organization: Organization;
}
export interface Profile extends AuthUser {
  phone: string | null;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  authorization: { roles: UserRole[]; permissions: string[] };
  memberships: Array<{
    id: string;
    joinedAt: string;
    organization: Organization;
    roles: Array<{ role: { code: UserRole; name: string } }>;
  }>;
}
export interface OrganizationMember {
  id: string;
  status: string;
  joinedAt: string;
  user: AuthUser;
  roles: Array<{ role: { code: UserRole; name: string } }>;
}
export interface Invitation {
  id: string;
  email: string;
  status: string;
  expiresAt: string;
  role: { code: UserRole; name: string };
}

export type PreferredLanguage = 'ENGLISH' | 'HINDI';
export type AreaUnit = 'ACRE' | 'HECTARE';
export type FarmType = 'OWNED' | 'LEASED' | 'MANAGED' | 'OTHER';
export type FarmStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type FieldStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type SoilType =
  | 'ALLUVIAL'
  | 'BLACK'
  | 'RED'
  | 'LATERITE'
  | 'SANDY'
  | 'CLAY'
  | 'LOAM'
  | 'SILT'
  | 'OTHER'
  | 'UNKNOWN';
export type IrrigationSource =
  | 'CANAL'
  | 'TUBE_WELL'
  | 'BOREWELL'
  | 'WELL'
  | 'RIVER'
  | 'POND'
  | 'RAIN_FED'
  | 'DRIP'
  | 'SPRINKLER'
  | 'OTHER';

export interface FarmerProfileData {
  id: string;
  preferredLanguage: PreferredLanguage;
  dateOfBirth: string | null;
  experienceYears: number | null;
  primaryOccupation: string | null;
  educationLevel: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  village: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
}

export interface FarmerProfileResponse {
  user: AuthUser & { phone: string | null };
  profile: FarmerProfileData | null;
  profileCompleted: boolean;
}

export interface Farm {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  farmType: FarmType;
  totalArea: string;
  areaUnit: AreaUnit;
  addressLine1: string | null;
  addressLine2: string | null;
  village: string | null;
  city: string | null;
  district: string | null;
  state: string;
  postalCode: string | null;
  country: string;
  latitude: string | null;
  longitude: string | null;
  irrigationSources: IrrigationSource[];
  soilType: SoilType | null;
  status: FarmStatus;
  createdAt: string;
  updatedAt: string;
  _count?: { fields: number };
}

export interface FarmSummary extends Farm {
  fieldCount: number;
  activeFieldCount: number;
  allocatedArea: string;
  remainingArea: string;
}

export interface Field {
  id: string;
  farmId: string;
  name: string;
  code: string | null;
  description: string | null;
  area: string;
  areaUnit: AreaUnit;
  soilType: SoilType | null;
  latitude: string | null;
  longitude: string | null;
  status: FieldStatus;
  createdAt: string;
  updatedAt: string;
  farm: { id: string; name: string; totalArea?: string; areaUnit?: AreaUnit; status?: FarmStatus };
}

export type FieldSummary = Field;

export interface PaginatedResponse<T> {
  items: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface FarmerDashboard {
  farmer: { firstName: string; profileCompleted: boolean };
  organization: { id: string; name: string };
  farms: { total: number; active: number; totalAreaAcres: string };
  fields: { total: number; active: number; allocatedAreaAcres: string };
  crops: {
    active: number;
    planned: number;
    harvested: number;
    failed: number;
    cancelled: number;
    cultivatedAreaAcres: string;
  };
  recentFarms: Farm[];
  recentCrops: DashboardRecentCrop[];
}

export interface DashboardRecentCrop {
  id: string;
  name: string;
  status: CropCycleStatus;
  season: CropSeason;
  seasonYear: string;
  sowingDate: string;
  expectedHarvestDate: string | null;
  actualHarvestDate: string | null;
  cultivationArea: string;
  areaUnit: AreaUnit;
  updatedAt: string;
  crop: { id: string; name: string };
  field: { id: string; name: string };
  farm: { id: string; name: string };
  currentStageDefinition: { id: string; name: string; sequence: number } | null;
}

export type CropCategory =
  | 'CEREAL'
  | 'PULSE'
  | 'OILSEED'
  | 'VEGETABLE'
  | 'FRUIT'
  | 'FIBER'
  | 'SUGARCANE'
  | 'SPICE'
  | 'FODDER'
  | 'OTHER';
export type CropStatus = 'ACTIVE' | 'INACTIVE';
export type CropSeason = 'RABI' | 'KHARIF' | 'ZAID' | 'PERENNIAL' | 'OTHER';
export type CropCycleStatus =
  'PLANNED' | 'ACTIVE' | 'HARVESTED' | 'FAILED' | 'CANCELLED' | 'ARCHIVED';
export type CropActivityType =
  | 'LAND_PREPARATION'
  | 'SOWING'
  | 'TRANSPLANTING'
  | 'IRRIGATION'
  | 'FERTILIZER'
  | 'PESTICIDE'
  | 'HERBICIDE'
  | 'WEEDING'
  | 'INSPECTION'
  | 'HARVEST'
  | 'OTHER';

export interface Crop {
  id: string;
  code: string;
  name: string;
  scientificName: string | null;
  category: CropCategory;
  description: string | null;
  defaultGrowingDays: number | null;
  status: CropStatus;
  _count?: { varieties: number; stageDefinitions: number };
}

export interface CropVariety {
  id: string;
  cropId: string;
  code: string;
  name: string;
  description: string | null;
  maturityDays: number | null;
  status: CropStatus;
}

export interface CropStageDefinition {
  id: string;
  cropId: string;
  code: string;
  name: string;
  description: string | null;
  sequence: number;
  typicalStartDay: number | null;
  typicalEndDay: number | null;
  isHarvestStage: boolean;
  status: CropStatus;
}

export interface CropCycle {
  id: string;
  organizationId: string;
  farmId: string;
  fieldId: string;
  cropId: string;
  cropVarietyId: string | null;
  name: string;
  season: CropSeason;
  seasonYear: string;
  sowingDate: string;
  expectedHarvestDate: string | null;
  actualHarvestDate: string | null;
  currentStageDefinitionId: string | null;
  status: CropCycleStatus;
  cultivationArea: string;
  areaUnit: AreaUnit;
  expectedYield: string | null;
  expectedYieldUnit: string | null;
  actualYield: string | null;
  actualYieldUnit: string | null;
  failureReason: string | null;
  failureNotes: string | null;
  failedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  farm: { id: string; name: string };
  field: { id: string; name: string; area: string; areaUnit: AreaUnit };
  crop: Pick<Crop, 'id' | 'code' | 'name' | 'category'>;
  cropVariety: Pick<CropVariety, 'id' | 'code' | 'name'> | null;
  currentStageDefinition: CropStageDefinition | null;
  _count?: { stageHistory: number; activities: number };
}

export interface CropCycleStage {
  id: string;
  cropCycleId: string;
  stageDefinitionId: string;
  startedAt: string;
  endedAt: string | null;
  notes: string | null;
  stageDefinition: CropStageDefinition;
  recordedBy?: { id: string; firstName: string; lastName: string };
}

export interface CropActivity {
  id: string;
  cropCycleId: string;
  type: CropActivityType;
  title: string;
  description: string | null;
  activityDate: string;
  quantity: string | null;
  unit: string | null;
  cost: string | null;
  currency: string | null;
  recordedBy?: { id: string; firstName: string; lastName: string };
  createdAt: string;
  updatedAt: string;
}

export type DiseaseDetectionStatus =
  'UPLOADED' | 'PROCESSING' | 'COMPLETED' | 'REJECTED' | 'FAILED';

export interface DiseasePredictionItem {
  className: string;
  diseaseCode: string | null;
  confidence: number;
}

export interface DiseaseImageQuality {
  acceptable: boolean;
  width: number;
  height: number;
  brightness: number;
  sharpness: number;
  reasons: string[];
}

export interface DiseaseKnowledge {
  diseaseCode: string;
  name: string;
  summary: string;
  symptoms: string[];
  prevention: string[];
  nextSteps: string[];
  version: number;
  reviewedAt: string | null;
}

export interface DiseaseDetection {
  id: string;
  organizationId: string;
  farmId: string;
  fieldId: string;
  cropCycleId: string;
  cropId: string;
  status: DiseaseDetectionStatus;
  originalFileName: string | null;
  mimeType: string;
  sizeBytes: number;
  imageWidth: number | null;
  imageHeight: number | null;
  predictedClass: string | null;
  diseaseCode: string | null;
  diseaseName: string | null;
  confidence: string | null;
  isHealthy: boolean | null;
  topPredictions: DiseasePredictionItem[] | null;
  imageQuality: DiseaseImageQuality | null;
  modelName: string | null;
  modelVersion: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  analyzedAt: string | null;
  createdAt: string;
  farm: { id: string; name: string };
  field: { id: string; name: string };
  cropCycle: { id: string; name: string; status: CropCycleStatus };
  crop: Pick<Crop, 'id' | 'code' | 'name'>;
  knowledge: DiseaseKnowledge | null;
}

export type WeatherAlertType =
  | 'HEAVY_RAIN'
  | 'HIGH_RAIN_PROBABILITY'
  | 'HIGH_TEMPERATURE'
  | 'LOW_TEMPERATURE'
  | 'HIGH_WIND'
  | 'HIGH_HUMIDITY'
  | 'FROST_RISK'
  | 'STORM'
  | 'OTHER';
export type WeatherAlertSeverity = 'INFO' | 'WATCH' | 'WARNING' | 'CRITICAL';
export type WeatherAlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'EXPIRED';
export type WeatherAlertSource = 'PROVIDER' | 'AGRISENSE_RULE';

export interface WeatherLocation {
  farmId: string;
  farmName: string;
  fieldId?: string;
  fieldName?: string;
  latitude: number;
  longitude: number;
  resolvedFrom: 'FARM' | 'FIELD';
}

export interface CurrentWeather {
  observedAt: string;
  temperatureC: number;
  feelsLikeC: number | null;
  humidityPercent: number | null;
  windSpeedKph: number | null;
  windGustKph: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  pressureHpa: number | null;
  visibilityKm: number | null;
  conditionCode: string | null;
  conditionLabel: string;
}

export interface HourlyWeather {
  forecastAt: string;
  temperatureC: number;
  humidityPercent: number | null;
  precipitationProbabilityPercent: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  pressureHpa: number | null;
  visibilityKm: number | null;
  windSpeedKph: number | null;
  windGustKph: number | null;
  conditionCode: string | null;
  conditionLabel: string;
}

export interface DailyWeather {
  forecastDate: string;
  temperatureMaxC: number;
  temperatureMinC: number;
  precipitationMm: number | null;
  rainMm: number | null;
  precipitationProbabilityPercent: number | null;
  windSpeedMaxKph: number | null;
  windGustMaxKph: number | null;
  conditionCode: string | null;
  conditionLabel: string;
}

export interface WeatherEnvelope<T> {
  data: T;
  provider: string;
  fetchedAt: string;
  stale: boolean;
  location: WeatherLocation;
}

export interface WeatherAlert {
  id: string;
  organizationId: string;
  farmId: string;
  fieldId: string | null;
  source: WeatherAlertSource;
  provider: string | null;
  type: WeatherAlertType;
  severity: WeatherAlertSeverity;
  status: WeatherAlertStatus;
  title: string;
  message: string;
  startsAt: string;
  endsAt: string | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  farm?: { id: string; name: string };
  field?: { id: string; name: string } | null;
}

export type WeatherInsightType =
  | 'RAIN_EXPECTED'
  | 'HEAVY_RAIN_EXPECTED'
  | 'HIGH_TEMPERATURE'
  | 'LOW_TEMPERATURE'
  | 'HIGH_HUMIDITY'
  | 'STRONG_WIND'
  | 'FROST_RISK'
  | 'DRY_PERIOD'
  | 'FIELD_OPERATION_CAUTION';

export interface WeatherInsight {
  type: WeatherInsightType;
  severity: 'INFO' | 'WATCH' | 'WARNING';
  title: string;
  message: string;
  validUntil: string | null;
  cropContexts: Array<{
    cropCycleId: string;
    cropName: string;
    fieldName: string;
    currentStage: string | null;
  }>;
}

export interface FarmWeatherSummary {
  current: WeatherEnvelope<CurrentWeather>;
  daily: WeatherEnvelope<DailyWeather[]>;
  activeAlerts: WeatherAlert[];
}

export interface WeatherSnapshot {
  id: string;
  farmId: string;
  fieldId: string | null;
  provider: string;
  observedAt: string;
  temperatureC: string;
  humidityPercent: string | null;
  windSpeedKph: string | null;
  precipitationMm: string | null;
  conditionLabel: string | null;
  capturedAt: string;
}

export type FinancialTransactionType = 'EXPENSE' | 'INCOME';
export type FinancialPaymentMethod =
  'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'CREDIT' | 'OTHER';
export type FinancialPaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
export type CounterpartyType = 'VENDOR' | 'CUSTOMER' | 'BOTH' | 'OTHER';

export interface FinancialCategory {
  id: string;
  organizationId: string | null;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
}

export interface Counterparty {
  id: string;
  organizationId: string;
  type: CounterpartyType;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  hasTaxIdentifier: boolean;
}

export interface FinancialAttachment {
  id: string;
  type: 'RECEIPT' | 'INVOICE' | 'BILL' | 'OTHER';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface FinancialTransaction {
  id: string;
  organizationId: string;
  type: FinancialTransactionType;
  farmId: string | null;
  fieldId: string | null;
  cropCycleId: string | null;
  expenseCategoryId: string | null;
  incomeCategoryId: string | null;
  counterpartyId: string | null;
  transactionDate: string;
  amount: string;
  paidAmount: string;
  outstanding: string;
  currency: string;
  paymentMethod: FinancialPaymentMethod;
  paymentStatus: FinancialPaymentStatus;
  referenceNumber: string | null;
  title: string;
  description: string | null;
  notes: string | null;
  source: 'MANUAL' | 'CROP_ACTIVITY';
  farm: { id: string; name: string } | null;
  field: { id: string; name: string } | null;
  cropCycle: { id: string; name: string; crop: { id: string; name: string } } | null;
  expenseCategory: Pick<FinancialCategory, 'id' | 'code' | 'name'> | null;
  incomeCategory: Pick<FinancialCategory, 'id' | 'code' | 'name'> | null;
  counterparty: Pick<Counterparty, 'id' | 'name' | 'type'> | null;
  attachments: FinancialAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface AccountingSummary {
  currency: string;
  grossIncome: string;
  totalExpenses: string;
  netProfit: string;
  receivables: string;
  payables: string;
  receivedIncome: string;
  paidExpenses: string;
  profitMargin: string | null;
}

export interface ProfitabilityReport {
  income: string;
  expenses: string;
  profit: string;
  currency: string;
  profitMargin: string | null;
  costPerArea?: string | null;
  revenuePerArea?: string | null;
  profitPerArea?: string | null;
}

export interface ExpenseBreakdown {
  categoryId: string;
  categoryName: string;
  amount: string;
  currency: string;
}

export type MarketPriceUnit = 'KG' | 'QUINTAL' | 'TONNE';
export type MarketTrend = 'UP' | 'DOWN' | 'STABLE' | 'INSUFFICIENT_DATA';
export type MarketWatchDirection = 'ABOVE' | 'BELOW';
export type MarketWatchStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
export type MarketAlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'EXPIRED';

export interface AgriculturalMarket {
  id: string;
  provider: string;
  providerMarketId: string;
  code: string | null;
  name: string;
  type: 'MANDI' | 'WHOLESALE' | 'APMC' | 'PROCUREMENT_CENTER' | 'OTHER';
  state: string;
  district: string | null;
  town: string | null;
  latitude: string | null;
  longitude: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  lastFetchedAt: string | null;
  distanceKm?: number | null;
  relevance?: 'DISTRICT' | 'STATE' | 'OTHER';
}

export interface MarketPriceObservation {
  id: string;
  marketId: string;
  cropId: string | null;
  provider: string;
  providerCommodityName: string;
  providerVariety: string | null;
  grade: string | null;
  priceDate: string;
  minPrice: string | null;
  maxPrice: string | null;
  modalPrice: string | null;
  currency: string;
  unit: MarketPriceUnit;
  arrivals: string | null;
  arrivalsUnit: string | null;
  fetchedAt: string;
  market: AgriculturalMarket;
  crop: Pick<Crop, 'id' | 'code' | 'name'> | null;
}

export interface MarketInsight {
  type: string;
  title: string;
  message: string;
}

export interface MarketPriceEnvelope {
  items: MarketPriceObservation[];
  metadata: {
    provider: string;
    fetchedAt: string;
    cached: boolean;
    stale: boolean;
    label: 'Latest Available Price';
  };
}

export interface CropMarketSummary {
  cropId: string;
  days: 7 | 30 | 90;
  currency: string | null;
  unit: MarketPriceUnit | null;
  grade: string | null;
  marketCount: number;
  observationCount: number;
  priceDateFrom: string | null;
  priceDateTo: string | null;
  latest: MarketPriceObservation | null;
  highest: MarketPriceObservation | null;
  lowest: MarketPriceObservation | null;
  averageModalPrice: string | null;
  trend: MarketTrend;
  insights: MarketInsight[];
}

export interface CropCycleMarketIntelligence {
  cropCycle: {
    id: string;
    name: string;
    status: CropCycleStatus;
    crop: Pick<Crop, 'id' | 'code' | 'name'>;
    farm: { id: string; name: string; state: string; district: string | null };
    field: { id: string; name: string };
  };
  yield: { basis: 'ACTUAL' | 'EXPECTED'; value: string; unit: string } | null;
  latestPrice: MarketPriceObservation | null;
  trend: MarketTrend;
  recordedCost: { amount: string; currency: string };
  illustration: {
    normalizedYieldQuintals: string;
    modalPricePerQuintal: string;
    illustrativeMarketValue: string;
    recordedCropCost: string;
    illustrativeMargin: string;
  } | null;
  insights: MarketInsight[];
  limitations: string[];
}

export interface MarketWatch {
  id: string;
  organizationId: string;
  cropId: string;
  marketId: string | null;
  state: string | null;
  district: string | null;
  targetPrice: string | null;
  currency: string;
  unit: MarketPriceUnit;
  direction: MarketWatchDirection;
  status: MarketWatchStatus;
  conditionActive: boolean;
  lastTriggeredAt: string | null;
  crop: Crop;
  market: AgriculturalMarket | null;
  _count?: { alerts: number };
}

export interface MarketAlert {
  id: string;
  cropId: string;
  marketId: string | null;
  type: 'TARGET_PRICE_REACHED' | 'PRICE_MOVEMENT' | 'DATA_DELAYED';
  status: MarketAlertStatus;
  title: string;
  message: string;
  triggerPrice: string | null;
  thresholdPrice: string | null;
  currency: string;
  unit: MarketPriceUnit;
  priceDate: string | null;
  acknowledgedAt: string | null;
  crop: Crop;
  market: AgriculturalMarket | null;
}
