export type UserRole = 'admin' | 'customer';
export type UserStatus = 'active' | 'suspended';
export type RipenessLevel = 'Mentah' | 'Setengah Matang' | 'Matang Optimal' | 'Terlalu Matang';
export type PhysicalCondition = 'Prima' | 'Baik' | 'Sedikit Memar' | 'Rentan Rusak';
export type DistributionStatus = 'Direncanakan' | 'Dalam Perjalanan' | 'Terkirim' | 'Berisiko' | 'Dibatalkan';
export type DeliveryPriority = 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
export type QualityRiskLevel = 'Rendah' | 'Sedang' | 'Tinggi';
export type SubscriptionStatus = 'active' | 'pending' | 'expired' | 'cancelled';
export type PaymentStatus = 'pending' | 'verified' | 'rejected';

export interface SubscriptionPlan {
  id: number;
  slug: string;
  name: string;
  description: string;
  priceMonthly: number;
  monthlyShipmentQuota: number | null; // null = unlimited
  historyRetentionDays: number;
  allowsMultiStop: boolean;
  allowsAdvancedAi: boolean;
  allowsExport: boolean;
  allowsMultiUser: boolean;
  allowsApiAccess: boolean;
  isActive: boolean;
}

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  companyName: string;
  phone: string;
  address: string;
  status: UserStatus;
  createdAt: string;
}

export interface Subscription {
  id: string;
  userId: string;
  planId: number;
  planSlug: string;
  planName: string;
  status: SubscriptionStatus;
  startsAt: string;
  endsAt: string | null;
}

export interface UsageQuota {
  periodYm: string;
  shipmentsUsed: number;
  aiRequestsUsed: number;
  limit: number | null;
}

export interface ProductConditionRecord {
  id: string;
  recordedAt: string;
  ripenessLevel: RipenessLevel;
  physicalCondition: PhysicalCondition;
  storageTempC: number | null;
  remainingShelfLifeHours: number;
  remarks: string;
}

export interface Product {
  id: string;
  userId: string;
  ownerName?: string;
  name: string;
  commodityType: string;
  variety: string;
  quantity: number;
  unit: string;
  harvestedAt: string;
  ripenessLevel: RipenessLevel;
  physicalCondition: PhysicalCondition;
  storageTempC: number | null;
  estimatedShelfLifeHours: number;
  notes: string;
  conditions: ProductConditionRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface GeoPoint {
  address: string;
  lat: number;
  lng: number;
}

export interface RouteCandidateInput {
  label: string;
  distanceKm: number;
  durationMinutes: number;
  encodedPolyline?: string;
  summaryNotes?: string;
}

export interface RouteRecommendation {
  selectedRouteIndex: number;
  recommendedRouteLabel: string;
  distanceKm: number;
  estimatedDurationMinutes: number;
  remainingFreshnessHours: number;
  deliveryPriority: DeliveryPriority;
  qualityRiskLevel: QualityRiskLevel;
  ripenessAssessment: string;
  recommendedActions: string[];
  aiReasoning: string;
  analysisSource: string;
  encodedPolyline?: string;
  createdAt: string;
}

export interface Distribution {
  id: string;
  shipmentCode: string;
  userId: string;
  ownerName?: string;
  productId: string | null;
  productName: string;
  commodityType: string;
  quantity: number;
  unit: string;
  harvestedAt: string;
  ripenessLevel: RipenessLevel;
  physicalCondition: PhysicalCondition;
  storageTempC: number | null;
  estimatedShelfLifeHours: number;
  origin: GeoPoint;
  destination: GeoPoint;
  waypoints: GeoPoint[];
  departureAt: string;
  deadlineAt: string | null;
  status: DistributionStatus;
  recommendation: RouteRecommendation;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  planId: number;
  planName: string;
  invoiceCode: string;
  amount: number;
  paymentMethod: string;
  referenceNote: string;
  status: PaymentStatus;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  userId: string | null;
  userName: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface AppSettings {
  siteName: string;
  tagline: string;
  freshnessBufferHours: number;
  highRiskThresholdHours: number;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  defaultAiModel: string;
}

export interface AuthSessionPayload {
  token: string;
  user: SafeUser;
  subscription: Subscription;
  plan: SubscriptionPlan;
  quota: UsageQuota;
}
