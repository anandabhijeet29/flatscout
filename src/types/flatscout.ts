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

/** Where a pillar score came from. Pillars without one are placeholders. */
export interface ScoreProvenance {
  source: string;
  /** YYYY-MM-DD: the date of the underlying data. */
  asOf: string;
}

export type FloodRiskTier = 'Low' | 'Moderate' | 'Elevated';

export interface MicroMarket {
  id: string;
  name: string;
  zone: 'Central-East' | 'South' | 'South-East' | 'East' | 'North' | 'North-West';
  /** Null until sourced: the app shows "—", never an invented figure. */
  medianPricePerSqft: number | null;
  bwssbCauveryPct: number | null;
  avgAqi: number | null;
  metroAccess: string;
  floodRisk: FloodRiskTier | null;
  scores: LivabilityScores;
  /** Sourced pillars only; a missing pillar is still a placeholder. */
  scoreProvenance?: Partial<Record<LivabilityPillarKey, ScoreProvenance>>;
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
  | 'Unknown'
  | 'Cauvery + Borewell'
  | 'Cauvery Only'
  | 'Borewell + Tanker'
  | 'Tanker Dependent';

/**
 * Occupancy Certificate status. 'received' requires an evidence link and a
 * checked-on date; 'not_found' requires a checked-on date. 'unknown' is the
 * default: a tracked flat is never treated as OC-verified without evidence.
 */
export type OcStatus = 'unknown' | 'received' | 'not_found';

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
  /** null until known (RERA publishes no prices) */
  priceCr: number | null;
  /** null until known */
  sqft: number | null;
  bhk: BhkOption;
  possessionYear: number;
  reraId: string;
  ocStatus: OcStatus;
  /** https:// link to the OC document or RERA page; '' when none */
  ocEvidenceUrl: string;
  /** YYYY-MM-DD the OC check was made; '' when never checked */
  ocCheckedOn: string;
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

export type WorkspaceView = 'map' | 'projects' | 'apartments' | 'markets';

export interface ApartmentFormInput {
  name: string;
  builder: string;
  microMarketId: string;
  lat: number;
  lng: number;
  /** null until known (RERA publishes no prices) */
  priceCr: number | null;
  /** null until known */
  sqft: number | null;
  bhk: BhkOption;
  possessionYear: number;
  reraId: string;
  ocStatus: OcStatus;
  ocEvidenceUrl: string;
  ocCheckedOn: string;
  waterSource: WaterSourceOption;
  status: ApartmentStatus;
  notes: string;
}

/** A Karnataka RERA project that has applied for completion (signed-in only). */
export interface ReraProject {
  reraId: string;
  name: string;
  promoter: string;
  projectType: string;
  taluk: string;
  /** As filed with RERA by the promoter (self-reported). */
  address: string;
  pinCode: string | null;
  lat: number;
  lng: number;
  microMarketId: string | null;
  approvingAuthority: string;
  totalUnits: number | null;
  proposedCompletion: string | null;
  completionAppliedOn: string | null;
  ocReceived: boolean | null;
  ocDate: string | null;
  asOf: string;
}

/** Values to pre-fill the Track drawer with (e.g. from a RERA project). */
export interface DrawerPrefill {
  name: string;
  builder: string;
  lat: number;
  lng: number;
  reraId: string;
  ocReceived: boolean | null;
  ocDate: string | null;
}
