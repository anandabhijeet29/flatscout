import {
  ApartmentStatus,
  BhkOption,
  LivabilityPillarKey,
  LivabilityScores,
  LivabilityWeights,
  MicroMarket,
  TrackedApartment,
  WaterSourceOption,
} from '../types/flatscout';

export const PILLAR_META: Record<
  LivabilityPillarKey,
  { label: string; shortLabel: string; description: string }
> = {
  waterCivic: {
    label: 'Water & Civic Reliability',
    shortLabel: 'Water / Civic',
    description: 'BWSSB Cauvery pipeline reach, groundwater stability, drainage, and BESCOM uptime',
  },
  commute: {
    label: 'Commute & Transit',
    shortLabel: 'Commute',
    description: 'Namma Metro proximity, ORR/CBD peak drive times, and airport corridor access',
  },
  socialInfra: {
    label: 'Social Infrastructure',
    shortLabel: 'Social Infra',
    description: 'Tier-1 hospitals, established schools, walkable groceries, and dining',
  },
  greenAqi: {
    label: 'Green Cover & AQI',
    shortLabel: 'Green / AQI',
    description: 'Mature tree canopy, lake/park access, and annual PM2.5 air quality average',
  },
  safety: {
    label: 'Safety & Streetscape',
    shortLabel: 'Safety',
    description: 'Nighttime walkability, street lighting, footpaths, and residential cohesion',
  },
};

export const PILLAR_KEYS: LivabilityPillarKey[] = [
  'waterCivic',
  'commute',
  'socialInfra',
  'greenAqi',
  'safety',
];

export const DEFAULT_WEIGHTS: LivabilityWeights = {
  waterCivic: 25,
  commute: 25,
  socialInfra: 20,
  greenAqi: 15,
  safety: 15,
};

export const WEIGHT_PRESETS: {
  id: string;
  label: string;
  weights: LivabilityWeights;
}[] = [
  {
    id: 'balanced',
    label: 'Balanced Family',
    weights: { waterCivic: 25, commute: 25, socialInfra: 20, greenAqi: 15, safety: 15 },
  },
  {
    id: 'civic-first',
    label: 'Water & Civic First',
    weights: { waterCivic: 40, commute: 15, socialInfra: 15, greenAqi: 15, safety: 15 },
  },
  {
    id: 'orr-commute',
    label: 'Tech Commuter',
    weights: { waterCivic: 15, commute: 40, socialInfra: 20, greenAqi: 10, safety: 15 },
  },
  {
    id: 'green-quiet',
    label: 'Green & Quiet',
    weights: { waterCivic: 20, commute: 10, socialInfra: 15, greenAqi: 35, safety: 20 },
  },
];

export const BHK_OPTIONS: BhkOption[] = [
  '1 BHK',
  '2 BHK',
  '2.5 BHK',
  '3 BHK',
  '3.5 BHK',
  '4 BHK',
  '4+ BHK',
];

export const WATER_SOURCE_OPTIONS: WaterSourceOption[] = [
  'Cauvery + Borewell',
  'Cauvery Only',
  'Borewell + Tanker',
  'Tanker Dependent',
];

export const STATUS_OPTIONS: ApartmentStatus[] = [
  'Watching',
  'Shortlisted',
  'Site Visit',
  'Negotiating',
  'Archived',
];

export const BENGALURU_MICRO_MARKETS: MicroMarket[] = [
  {
    id: 'jayanagar',
    name: 'Jayanagar',
    zone: 'South',
    medianPricePerSqft: 14800,
    bwssbCauveryPct: 96,
    avgAqi: 61,
    metroAccess: 'Green Line (Jayanagar / RV Road)',
    floodRisk: 'Low',
    scores: {
      waterCivic: 9.2,
      commute: 7.9,
      socialInfra: 9.1,
      greenAqi: 8.8,
      safety: 9.3,
    },
    summary: 'Grid-planned South Bengaluru benchmark with mature rain trees, reliable Cauvery supply, and walkable civic amenities.',
    civicNotes: 'Near-universal BWSSB Cauvery connections; strong storm-water drainage; older builder floors dominate over mega-townships.',
    center: [12.9279, 77.5838],
    polygon: [
      [12.9445, 77.5715],
      [12.9445, 77.5965],
      [12.9125, 77.5975],
      [12.9115, 77.5720],
    ],
  },
  {
    id: 'malleshwaram',
    name: 'Malleshwaram',
    zone: 'North-West',
    medianPricePerSqft: 15200,
    bwssbCauveryPct: 95,
    avgAqi: 64,
    metroAccess: 'Green Line (Mantri Sq / Mahalakshmi)',
    floodRisk: 'Low',
    scores: {
      waterCivic: 9.0,
      commute: 7.6,
      socialInfra: 8.8,
      greenAqi: 8.6,
      safety: 9.2,
    },
    summary: 'Heritage residential neighbourhood anchored by Sankey Tank, IISc green belt, and dependable municipal utilities.',
    civicNotes: 'Elevated topography limits waterlogging; minimal summer tanker reliance; longer cross-city drive to ORR East.',
    center: [13.0031, 77.5693],
    polygon: [
      [13.0165, 77.5565],
      [13.0175, 77.5815],
      [12.9890, 77.5810],
      [12.9895, 77.5570],
    ],
  },
  {
    id: 'indiranagar',
    name: 'Indiranagar',
    zone: 'Central-East',
    medianPricePerSqft: 17400,
    bwssbCauveryPct: 91,
    avgAqi: 72,
    metroAccess: 'Purple Line (Indiranagar / Halasuru)',
    floodRisk: 'Low',
    scores: {
      waterCivic: 8.4,
      commute: 8.8,
      socialInfra: 9.5,
      greenAqi: 7.6,
      safety: 8.5,
    },
    summary: 'Prime Central-East hub linking CBD and Whitefield via Purple Line with dense healthcare, dining, and tree-lined residential blocks.',
    civicNotes: 'Strong Cauvery supply in Defence Colony & HAL 2nd Stage; localized noise near 100ft Road commercial stretches.',
    center: [12.9784, 77.6408],
    polygon: [
      [12.9905, 77.6265],
      [12.9910, 77.6540],
      [12.9635, 77.6545],
      [12.9640, 77.6260],
    ],
  },
  {
    id: 'koramangala',
    name: 'Koramangala (Blocks 1–6)',
    zone: 'South-East',
    medianPricePerSqft: 15600,
    bwssbCauveryPct: 86,
    avgAqi: 78,
    metroAccess: 'Upcoming Blue/Red Links (15 min to Indiranagar)',
    floodRisk: 'Moderate',
    scores: {
      waterCivic: 7.5,
      commute: 7.8,
      socialInfra: 9.3,
      greenAqi: 7.4,
      safety: 8.4,
    },
    summary: 'Established South-East neighbourhood with top-tier hospitals, cafes, and startup proximity; block-level elevation matters.',
    civicNotes: '3rd & 6th Blocks offer calmer residential streets; low-lying pockets near ST Bed require flood-history verification.',
    center: [12.9345, 77.6266],
    polygon: [
      [12.9485, 77.6115],
      [12.9480, 77.6410],
      [12.9210, 77.6415],
      [12.9215, 77.6115],
    ],
  },
  {
    id: 'hsr-layout',
    name: 'HSR Layout',
    zone: 'South-East',
    medianPricePerSqft: 11800,
    bwssbCauveryPct: 82,
    avgAqi: 81,
    metroAccess: 'Blue Line ORR Corridor (Under Construction)',
    floodRisk: 'Moderate',
    scores: {
      waterCivic: 7.4,
      commute: 8.1,
      socialInfra: 8.6,
      greenAqi: 7.5,
      safety: 8.3,
    },
    summary: 'Wide BDA-planned sector grid offering quick access to ORR tech parks, Agara Lake, and vibrant everyday walkability.',
    civicNotes: 'Sectors 1–3 have stronger Cauvery uptime; Sector 6/7 border pockets experienced monsoon ponding historically.',
    center: [12.9121, 77.6446],
    polygon: [
      [12.9235, 77.6295],
      [12.9230, 77.6590],
      [12.8990, 77.6595],
      [12.8995, 77.6290],
    ],
  },
  {
    id: 'hebbal-sahakarnagar',
    name: 'Hebbal / Sahakarnagar',
    zone: 'North',
    medianPricePerSqft: 11200,
    bwssbCauveryPct: 78,
    avgAqi: 71,
    metroAccess: 'Airport Blue Line Interchange (Upcoming)',
    floodRisk: 'Low',
    scores: {
      waterCivic: 7.9,
      commute: 7.8,
      socialInfra: 8.1,
      greenAqi: 8.2,
      safety: 8.4,
    },
    summary: 'North Bengaluru gateway combining Manyata Tech Park and KIA airport proximity with lake views and calmer residential sectors.',
    civicNotes: 'Sahakarnagar BDA blocks have steady civic infrastructure; Hebbal flyover peak-hour bottlenecks easing with expansion.',
    center: [13.0505, 77.5920],
    polygon: [
      [13.0680, 77.5720],
      [13.0685, 77.6120],
      [13.0330, 77.6130],
      [13.0325, 77.5715],
    ],
  },
  {
    id: 'yelahanka',
    name: 'Yelahanka New Town',
    zone: 'North',
    medianPricePerSqft: 8900,
    bwssbCauveryPct: 74,
    avgAqi: 57,
    metroAccess: 'Airport Corridor / Peripheral Rail',
    floodRisk: 'Low',
    scores: {
      waterCivic: 7.8,
      commute: 6.4,
      socialInfra: 7.6,
      greenAqi: 9.1,
      safety: 8.7,
    },
    summary: 'Low-density, cleanest-air micro-market in North Bengaluru surrounded by GKVK green reserve and Yelahanka Lake.',
    civicNotes: 'Spacious avenues and low construction dust; best suited for hybrid/airport-side commuters rather than daily ORR trips.',
    center: [13.1007, 77.5963],
    polygon: [
      [13.1180, 77.5730],
      [13.1185, 77.6210],
      [13.0815, 77.6215],
      [13.0810, 77.5735],
    ],
  },
  {
    id: 'whitefield',
    name: 'Whitefield (ITPL / Hoodi)',
    zone: 'East',
    medianPricePerSqft: 10900,
    bwssbCauveryPct: 58,
    avgAqi: 89,
    metroAccess: 'Purple Line (Kadugodi / Pattandur / Hoodi)',
    floodRisk: 'Moderate',
    scores: {
      waterCivic: 5.9,
      commute: 8.4,
      socialInfra: 8.5,
      greenAqi: 6.6,
      safety: 7.9,
    },
    summary: 'Purple Line Metro transformed East Bengaluru connectivity; deep inventory of ready-to-move gated communities and malls.',
    civicNotes: 'Verify Cauvery Phase V pipe activation vs summer tanker surcharge per society; STP greywater recycling is critical.',
    center: [12.9795, 77.7340],
    polygon: [
      [13.0010, 77.7050],
      [13.0015, 77.7640],
      [12.9560, 77.7645],
      [12.9555, 77.7055],
    ],
  },
  {
    id: 'bellandur-orr',
    name: 'Bellandur / ORR Corridor',
    zone: 'South-East',
    medianPricePerSqft: 11400,
    bwssbCauveryPct: 48,
    avgAqi: 96,
    metroAccess: 'Blue Line ORR (Under Construction)',
    floodRisk: 'Elevated',
    scores: {
      waterCivic: 5.1,
      commute: 8.6,
      socialInfra: 8.0,
      greenAqi: 5.6,
      safety: 7.3,
    },
    summary: 'Walk-to-work proximity for EcoSpace, Cessna, and Embassy TechVillage campuses with strong rental yields.',
    civicNotes: 'High summer water-tanker exposure and severe monsoon bottlenecking near EcoSpace/Iblur; check society OC & STP capacity.',
    center: [12.9295, 77.6765],
    polygon: [
      [12.9445, 77.6585],
      [12.9450, 77.6960],
      [12.9155, 77.6965],
      [12.9150, 77.6580],
    ],
  },
  {
    id: 'sarjapur-road',
    name: 'Sarjapur Road (Kasavanahalli)',
    zone: 'South-East',
    medianPricePerSqft: 9800,
    bwssbCauveryPct: 42,
    avgAqi: 92,
    metroAccess: 'Proposed Red Line (Long Horizon)',
    floodRisk: 'Moderate',
    scores: {
      waterCivic: 5.2,
      commute: 6.7,
      socialInfra: 7.9,
      greenAqi: 6.4,
      safety: 7.5,
    },
    summary: 'Large-format gated communities with international schools and newer clubhouses at lower per-sq-ft entry points.',
    civicNotes: 'Most societies rely on borewells plus private tankers in March–May; check rainwater harvesting and narrow interior feeder roads.',
    center: [12.9055, 77.6880],
    polygon: [
      [12.9150, 77.6650],
      [12.9155, 77.7160],
      [12.8855, 77.7165],
      [12.8850, 77.6655],
    ],
  },
];

export const STARTER_APARTMENTS: Omit<TrackedApartment, 'ownerId' | 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'apt-sobha-indraprastha',
    name: 'Sobha Indraprastha',
    builder: 'Sobha Ltd',
    microMarketId: 'malleshwaram',
    lat: 12.9924,
    lng: 77.5642,
    priceCr: 3.15,
    sqft: 1950,
    bhk: '3 BHK',
    possessionYear: 2019,
    reraId: 'PRM/KA/RERA/1251/309/PR/170915/000246',
    ocReceived: true,
    waterSource: 'Cauvery + Borewell',
    status: 'Shortlisted',
    notes: 'High-floor unit overlooking Rajajinagar; metro station within 900m, zero tanker bills reported by RWA.',
  },
  {
    id: 'apt-brigade-metropolis',
    name: 'Brigade Metropolis',
    builder: 'Brigade Group',
    microMarketId: 'whitefield',
    lat: 12.9905,
    lng: 77.7024,
    priceCr: 2.05,
    sqft: 1680,
    bhk: '3 BHK',
    possessionYear: 2014,
    reraId: 'PRE-RERA-OC-2014',
    ocReceived: true,
    waterSource: 'Cauvery + Borewell',
    status: 'Site Visit',
    notes: 'Walkable to Garudacharapalya Purple Line Metro; mature landscaping and strong resale liquidity.',
  },
  {
    id: 'apt-prestige-shantiniketan',
    name: 'Prestige Shantiniketan',
    builder: 'Prestige Group',
    microMarketId: 'whitefield',
    lat: 12.9896,
    lng: 77.7283,
    priceCr: 2.45,
    sqft: 2065,
    bhk: '3.5 BHK',
    possessionYear: 2012,
    reraId: 'PRE-RERA-OC-2012',
    ocReceived: true,
    waterSource: 'Borewell + Tanker',
    status: 'Watching',
    notes: 'Integrated township with Forum Mall and Hoodi metro access; check tower-specific lift wait times and summer water levy.',
  },
  {
    id: 'apt-embassy-pristine',
    name: 'Embassy Pristine',
    builder: 'Embassy Group',
    microMarketId: 'bellandur-orr',
    lat: 12.9278,
    lng: 77.6695,
    priceCr: 4.10,
    sqft: 2740,
    bhk: '3.5 BHK',
    possessionYear: 2016,
    reraId: 'PRE-RERA-OC-2016',
    ocReceived: true,
    waterSource: 'Borewell + Tanker',
    status: 'Watching',
    notes: 'IGBC Platinum lake-facing enclave near Iblur; strong internal STP, verify morning ORR exit congestion.',
  },
  {
    id: 'apt-salarpuria-greenage',
    name: 'Sattva Greenage',
    builder: 'Sattva Group',
    microMarketId: 'hsr-layout',
    lat: 12.9052,
    lng: 77.6328,
    priceCr: 2.15,
    sqft: 1610,
    bhk: '3 BHK',
    possessionYear: 2015,
    reraId: 'PRE-RERA-OC-2015',
    ocReceived: true,
    waterSource: 'Cauvery + Borewell',
    status: 'Shortlisted',
    notes: 'Hosur Road edge of HSR; active Cauvery line, solid clubhouse upkeep, easy drive to Silk Board & Koramangala.',
  },
  {
    id: 'apt-purva-riviera',
    name: 'Purva Riviera',
    builder: 'Puravankara',
    microMarketId: 'bellandur-orr',
    lat: 12.9565,
    lng: 77.7105,
    priceCr: 1.72,
    sqft: 1585,
    bhk: '3 BHK',
    possessionYear: 2010,
    reraId: 'PRE-RERA-OC-2010',
    ocReceived: true,
    waterSource: 'Borewell + Tanker',
    status: 'Watching',
    notes: 'Spacious older carpet ratio near Marathahalli bridge; inspect plumbing stack age before making an offer.',
  },
  {
    id: 'apt-lnt-raintree',
    name: 'L&T Raintree Boulevard',
    builder: 'L&T Realty',
    microMarketId: 'hebbal-sahakarnagar',
    lat: 13.0631,
    lng: 77.5934,
    priceCr: 2.35,
    sqft: 1655,
    bhk: '3 BHK',
    possessionYear: 2021,
    reraId: 'PRM/KA/RERA/1251/309/PR/171014/000399',
    ocReceived: true,
    waterSource: 'Cauvery + Borewell',
    status: 'Negotiating',
    notes: '65-acre master layout across from Phoenix Mall of Asia; 25 min to KIA airport, strong construction finish.',
  },
  {
    id: 'apt-prestige-misty-waters',
    name: 'Prestige Misty Waters',
    builder: 'Prestige Group',
    microMarketId: 'hebbal-sahakarnagar',
    lat: 13.0462,
    lng: 77.6048,
    priceCr: 1.98,
    sqft: 1690,
    bhk: '3 BHK',
    possessionYear: 2020,
    reraId: 'PRM/KA/RERA/1251/309/PR/171015/000438',
    ocReceived: true,
    waterSource: 'Cauvery + Borewell',
    status: 'Site Visit',
    notes: 'Overlooks Nagavara Lake; 8 min to Manyata Tech Park; check balcony noise facing ORR service road.',
  },
  {
    id: 'apt-sjr-blue-waters',
    name: 'SJR Blue Waters',
    builder: 'SJR Primecorp',
    microMarketId: 'sarjapur-road',
    lat: 12.9016,
    lng: 77.6691,
    priceCr: 1.48,
    sqft: 1475,
    bhk: '2.5 BHK',
    possessionYear: 2021,
    reraId: 'PRM/KA/RERA/1251/446/PR/171015/000701',
    ocReceived: true,
    waterSource: 'Tanker Dependent',
    status: 'Watching',
    notes: 'Haralur-Sarjapur link near Jail Road; spacious open central court, confirm April–May tanker cost per flat.',
  },
  {
    id: 'apt-assetz-63-east',
    name: 'Assetz 63 Degree East',
    builder: 'Assetz Property',
    microMarketId: 'sarjapur-road',
    lat: 12.8935,
    lng: 77.7042,
    priceCr: 1.54,
    sqft: 1420,
    bhk: '3 BHK',
    possessionYear: 2023,
    reraId: 'PRM/KA/RERA/1251/446/PR/190329/002514',
    ocReceived: true,
    waterSource: 'Borewell + Tanker',
    status: 'Shortlisted',
    notes: 'Off Sarjapur Road with strong rainwater recharge pits and large balconies; newer Phase 2 OC received.',
  },
  {
    id: 'apt-sobha-sapphire',
    name: 'Sobha Sapphire Boutique',
    builder: 'Sobha Ltd',
    microMarketId: 'indiranagar',
    lat: 12.9762,
    lng: 77.6435,
    priceCr: 3.65,
    sqft: 1920,
    bhk: '3 BHK',
    possessionYear: 2018,
    reraId: 'PRM/KA/RERA/1251/446/PR/171015/000512',
    ocReceived: true,
    waterSource: 'Cauvery Only',
    status: 'Shortlisted',
    notes: 'Quiet Defence Colony cross lane; 7-minute walk to Indiranagar Metro; low-density 24-unit building.',
  },
  {
    id: 'apt-purva-venezia',
    name: 'Purva Venezia',
    builder: 'Puravankara',
    microMarketId: 'yelahanka',
    lat: 13.0955,
    lng: 77.5861,
    priceCr: 1.42,
    sqft: 1614,
    bhk: '3 BHK',
    possessionYear: 2015,
    reraId: 'PRE-RERA-OC-2015',
    ocReceived: true,
    waterSource: 'Cauvery + Borewell',
    status: 'Watching',
    notes: 'Quiet Yelahanka New Town avenue; clean air index, strong value per sq ft for remote/hybrid work.',
  },
];

export function computeCompositeScore(
  scores: LivabilityScores,
  weights: LivabilityWeights
): number {
  const totalWeight =
    weights.waterCivic +
    weights.commute +
    weights.socialInfra +
    weights.greenAqi +
    weights.safety;

  if (totalWeight <= 0) return 0;

  const weighted =
    (scores.waterCivic * weights.waterCivic +
      scores.commute * weights.commute +
      scores.socialInfra * weights.socialInfra +
      scores.greenAqi * weights.greenAqi +
      scores.safety * weights.safety) /
    totalWeight;

  return Math.round(weighted * 10) / 10;
}

export function getScoreBand(score: number): {
  label: string;
  hex: string;
  fillOpacity: number;
  textClass: string;
  barClass: string;
} {
  if (score >= 8.2) {
    return {
      label: 'High',
      hex: '#15803d',
      fillOpacity: 0.34,
      textClass: 'text-emerald-700',
      barClass: 'bg-emerald-600',
    };
  }
  if (score >= 7.2) {
    return {
      label: 'Strong',
      hex: '#0f766e',
      fillOpacity: 0.3,
      textClass: 'text-teal-700',
      barClass: 'bg-teal-600',
    };
  }
  if (score >= 6.0) {
    return {
      label: 'Moderate',
      hex: '#b45309',
      fillOpacity: 0.3,
      textClass: 'text-amber-700',
      barClass: 'bg-amber-600',
    };
  }
  return {
    label: 'Stressed',
    hex: '#be123c',
    fillOpacity: 0.34,
    textClass: 'text-rose-700',
    barClass: 'bg-rose-600',
  };
}

/**
 * Ray-casting point-in-polygon check (client equivalent of PostGIS ST_Contains)
 * with nearest micro-market centroid fallback.
 */
export function findEnclosingMicroMarket(lat: number, lng: number): MicroMarket {
  for (const market of BENGALURU_MICRO_MARKETS) {
    const poly = market.polygon;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];

      const intersect =
        yi > lng !== yj > lng &&
        lat < ((xj - xi) * (lng - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    if (inside) return market;
  }

  // Fallback to closest centroid
  let closest = BENGALURU_MICRO_MARKETS[0];
  let bestDist = Infinity;
  for (const market of BENGALURU_MICRO_MARKETS) {
    const dLat = market.center[0] - lat;
    const dLng = market.center[1] - lng;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      closest = market;
    }
  }
  return closest;
}

export function formatPricePerSqft(priceCr: number, sqft: number): number {
  if (!sqft || sqft <= 0) return 0;
  return Math.round((priceCr * 10_000_000) / sqft);
}

export function normalizeWeights(
  weights: LivabilityWeights,
  changedKey: LivabilityPillarKey,
  newValue: number
): LivabilityWeights {
  const clamped = Math.max(0, Math.min(100, Math.round(newValue)));
  const otherKeys = PILLAR_KEYS.filter((k) => k !== changedKey);
  const remainingTarget = 100 - clamped;
  const currentOtherSum = otherKeys.reduce((acc, k) => acc + weights[k], 0);

  const next: LivabilityWeights = { ...weights, [changedKey]: clamped };

  if (currentOtherSum === 0) {
    const base = Math.floor(remainingTarget / otherKeys.length);
    let remainder = remainingTarget - base * otherKeys.length;
    for (const k of otherKeys) {
      next[k] = base + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
    }
    return next;
  }

  let assigned = clamped;
  otherKeys.forEach((k, idx) => {
    if (idx === otherKeys.length - 1) {
      next[k] = Math.max(0, 100 - assigned);
    } else {
      const proportional = Math.round((weights[k] / currentOtherSum) * remainingTarget);
      next[k] = Math.max(0, Math.min(100 - assigned, proportional));
      assigned += next[k];
    }
  });

  return next;
}
