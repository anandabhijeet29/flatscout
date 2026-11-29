export type LivabilityPillarKey =
  | 'waterCivic'
  | 'commute'
  | 'socialInfra'
  | 'greenAqi'
  | 'safety';

export interface LivabilityWeights {
  waterCivic: number;
  commute: number;
  socialInfra: number;
  greenAqi: number;
  safety: number;
}

export type LivabilityScores = Record<LivabilityPillarKey, number>;

export type FloodRiskTier = 'Low' | 'Moderate' | 'Elevated';

export interface MicroMarket {
  id: string;
  name: string;
  zone: 'Central-East' | 'South' | 'South-East' | 'East' | 'North' | 'North-West';
  medianPricePerSqft: number;
  bwssbCauveryPct: number;
  avgAqi: number;
  metroAccess: string;
  floodRisk: FloodRiskTier;
  scores: LivabilityScores;
  summary: string;
  civicNotes: string;
  center: [number, number];
  /** Polygon ring of [lat, lng] coordinates for Leaflet & PostGIS export */
  polygon: [number, number][];
}

export type BhkOption =
  | '1 BHK'
  | '2 BHK'
  | '2.5 BHK'
  | '3 BHK'
  | '3.5 BHK'
  | '4 BHK'
  | '4+ BHK';

export type WaterSourceOption =
  | 'Cauvery + Borewell'
  | 'Cauvery Only'
  | 'Borewell + Tanker'
  | 'Tanker Dependent';

export type ApartmentStatus =
  | 'Watching'
  | 'Shortlisted'
  | 'Site Visit'
  | 'Negotiating'
  | 'Archived';

export interface TrackedApartment {
  id: string;
  ownerId: string;
  name: string;
  builder: string;
  microMarketId: string;
  lat: number;
  lng: number;
  priceCr: number;
  sqft: number;
  bhk: BhkOption;
  possessionYear: number;
  reraId: string;
  ocReceived: boolean;
  waterSource: WaterSourceOption;
  status: ApartmentStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type MarketVerdict = 'Top Pick' | 'Consider' | 'Watchlist' | 'Avoid';

export interface MicroMarketNote {
  marketId: string;
  ownerId: string;
  verdict: MarketVerdict;
  note: string;
  updatedAt?: string;
}

export type MapLayerMode = 'composite' | LivabilityPillarKey;

export type WorkspaceView = 'map' | 'apartments' | 'markets' | 'schema';

export interface ApartmentFormInput {
  name: string;
  builder: string;
  microMarketId: string;
  lat: number;
  lng: number;
  priceCr: number;
  sqft: number;
  bhk: BhkOption;
  possessionYear: number;
  reraId: string;
  ocReceived: boolean;
  waterSource: WaterSourceOption;
  status: ApartmentStatus;
  notes: string;
}
