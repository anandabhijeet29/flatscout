import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Layers, RotateCcw } from 'lucide-react';
import {
  computeCompositeScore,
  getScoreBand,
  PILLAR_KEYS,
  PILLAR_META,
} from '../data/bengaluruData';
import { useMicroMarkets } from '../lib/markets';
import { GroundedMapPin, GroundingCategory } from '../lib/mapsGrounding';
import {
  LivabilityWeights,
  MapLayerMode,
  MicroMarket,
  ReraProject,
  TrackedApartment,
} from '../types/flatscout';
import { formatConfig, formatInr, formatOrDash, formatPct } from '../lib/format';
import { formatIsoDate, RERA_COMPLETED_LIST_URL, titleCase } from '../lib/rera';

interface BengaluruMapProps {
  apartments: TrackedApartment[];
  /** Karnataka RERA projects (empty when signed out). */
  projects: ReraProject[];
  /** Show this project: fly to it and open its popup. */
  projectFocus: { reraId: string; nonce: number } | null;
  onTrackProject: (project: ReraProject) => void;
  groundedPins: GroundedMapPin[];
  groundedSourceLabel: string | null;
  weights: LivabilityWeights;
  layerMode: MapLayerMode;
  onLayerModeChange: (mode: MapLayerMode) => void;
  selectedMarketId: string | null;
  selectedApartmentId: string | null;
  onSelectMarket: (marketId: string) => void;
  onSelectApartment: (apartmentId: string) => void;
  isPickingLocation: boolean;
  pickedCoords: [number, number] | null;
  onPickLocation: (lat: number, lng: number) => void;
  onCancelPickLocation: () => void;
}

type BasemapStyle = 'streets' | 'minimal' | 'osm';

interface BasemapSpec {
  label: string;
  url: string;
  attribution: string;
  maxZoom: number;
  provider: 'stadia' | 'osm';
}

// Stadia Maps authenticates browser traffic by domain: localhost works with no
// setup, and a deployed origin must be registered in the Stadia dashboard.
// VITE_STADIA_API_KEY is optional (only for hosts that can't use domain auth);
// it ships in the public bundle, so keep it domain-restricted.
const STADIA_API_KEY =
  (import.meta.env.VITE_STADIA_API_KEY as string | undefined)?.trim() || undefined;

function stadiaTileUrl(style: string, tile = '{z}/{x}/{y}{r}'): string {
  const key = STADIA_API_KEY ? `?api_key=${encodeURIComponent(STADIA_API_KEY)}` : '';
  return `https://tiles.stadiamaps.com/tiles/${style}/${tile}.png${key}`;
}

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
const STADIA_ATTRIBUTION =
  '&copy; <a href="https://stadiamaps.com/" target="_blank" rel="noopener">Stadia Maps</a> ' +
  '&copy; <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ' +
  OSM_ATTRIBUTION;

const BASEMAP_TILES: Record<BasemapStyle, BasemapSpec> = {
  streets: {
    label: 'Streets',
    url: stadiaTileUrl('osm_bright'),
    attribution: STADIA_ATTRIBUTION,
    maxZoom: 20,
    provider: 'stadia',
  },
  minimal: {
    label: 'Minimal',
    url: stadiaTileUrl('alidade_smooth'),
    attribution: STADIA_ATTRIBUTION,
    maxZoom: 20,
    provider: 'stadia',
  },
  osm: {
    label: 'Detailed',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
    provider: 'osm',
  },
};

// Stadia answers unauthorised requests with an HTTP 401 *image*, which Leaflet
// renders without firing `tileerror`. Probe one tile per session (Stadia sends
// CORS headers) so an unregistered domain falls back to the keyless OSM layer.
// `no-store` matters: tiles are cached for a long time without `Vary: Origin`,
// so a 200 cached from another origin (e.g. localhost) would mask a 401 here.
let stadiaProbe: Promise<boolean> | null = null;
function isStadiaAvailable(): Promise<boolean> {
  stadiaProbe ??= fetch(stadiaTileUrl('osm_bright', '0/0/0'), { cache: 'no-store' })
    .then((res) => res.ok)
    .catch(() => false);
  return stadiaProbe;
}

const BENGALURU_CENTER: [number, number] = [12.978, 77.632];
const DEFAULT_ZOOM = 11;
// Below this zoom, apartments render as small dots so the micro-market
// name + score labels stay readable; price pills appear once zoomed in.
const PRICE_PIN_MIN_ZOOM = 13;

const NAMMA_METRO_PURPLE: [number, number][] = [
  [12.9212, 77.4982],
  [12.9467, 77.5295],
  [12.9756, 77.5728],
  [12.9756, 77.6066],
  [12.9784, 77.6386],
  [12.9908, 77.6524],
  [12.9996, 77.6951],
  [12.9905, 77.716],
  [12.9896, 77.7365],
  [12.9958, 77.7576],
];

const NAMMA_METRO_GREEN: [number, number][] = [
  [13.0485, 77.5132],
  [13.0235, 77.5504],
  [13.0005, 77.5685],
  [12.9756, 77.5728],
  [12.9488, 77.5748],
  [12.9296, 77.5801],
  [12.9154, 77.5736],
  [12.8891, 77.5529],
];

const ORR_EAST_CORRIDOR: [number, number][] = [
  [13.0358, 77.597],
  [13.0442, 77.6215],
  [13.0095, 77.6845],
  [12.9695, 77.701],
  [12.9275, 77.6762],
  [12.9218, 77.6645],
  [12.9177, 77.6238],
];

function getMarketScoreForMode(
  market: MicroMarket,
  mode: MapLayerMode,
  weights: LivabilityWeights
): number {
  if (mode === 'composite') {
    return computeCompositeScore(market.scores, weights);
  }
  return market.scores[mode];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getPoiStyle(category: GroundingCategory): {
  letter: string;
  bg: string;
  label: string;
} {
  switch (category) {
    case 'transit':
      return { letter: 'M', bg: '#6d28d9', label: 'Transit' };
    case 'hospitals':
      return { letter: 'H', bg: '#be123c', label: 'Hospital' };
    case 'parks':
      return { letter: 'P', bg: '#15803d', label: 'Park / Lake' };
    case 'schools':
      return { letter: 'S', bg: '#b45309', label: 'School' };
    default:
      return { letter: 'G', bg: '#0369a1', label: 'Google Maps' };
  }
}

function isSafeHttpsUrl(uri?: string): boolean {
  if (!uri) return false;
  try {
    const parsed = new URL(uri);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function BengaluruMap({
  apartments,
  projects,
  projectFocus,
  onTrackProject,
  groundedPins,
  groundedSourceLabel,
  weights,
  layerMode,
  onLayerModeChange,
  selectedMarketId,
  selectedApartmentId,
  onSelectMarket,
  onSelectApartment,
  isPickingLocation,
  pickedCoords,
  onPickLocation,
  onCancelPickLocation,
}: BengaluruMapProps) {
  const markets = useMicroMarkets();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const transitLayerRef = useRef<L.LayerGroup | null>(null);
  const polygonLayerRef = useRef<L.LayerGroup | null>(null);
  const poiLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const projectLayerRef = useRef<L.LayerGroup | null>(null);
  const projectMarkersRef = useRef(new Map<string, L.Marker>());
  const onTrackProjectRef = useRef(onTrackProject);
  const pickMarkerRef = useRef<L.CircleMarker | null>(null);
  const hasMountedSelectionRef = useRef(false);
  // Set when a project marker selects its area, so the map stays on the
  // marker instead of flying to the area's centre.
  const skipNextPanRef = useRef(false);

  const [basemap, setBasemap] = useState<BasemapStyle>('minimal');
  const [showPricePins, setShowPricePins] = useState(DEFAULT_ZOOM >= PRICE_PIN_MIN_ZOOM);
  const [showZones, setShowZones] = useState(true);
  const [showTransit, setShowTransit] = useState(true);
  const [showGroundedPois, setShowGroundedPois] = useState(true);
  const [showProjects, setShowProjects] = useState(true);
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  // Leaflet handlers are bound once, so they read the latest props via refs.
  const isPickingRef = useRef(isPickingLocation);
  const onPickRef = useRef(onPickLocation);
  const onSelectMarketRef = useRef(onSelectMarket);
  const selectedMarketIdRef = useRef(selectedMarketId);
  useLayoutEffect(() => {
    isPickingRef.current = isPickingLocation;
    onPickRef.current = onPickLocation;
    onTrackProjectRef.current = onTrackProject;
    onSelectMarketRef.current = onSelectMarket;
    selectedMarketIdRef.current = selectedMarketId;
  });

  // Initialize Leaflet map once + observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: BENGALURU_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      minZoom: 10,
      maxZoom: 18,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    transitLayerRef.current = L.layerGroup().addTo(map);
    polygonLayerRef.current = L.layerGroup().addTo(map);
    poiLayerRef.current = L.layerGroup().addTo(map);
    projectLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);

    map.on('zoomend', () => {
      setShowPricePins(map.getZoom() >= PRICE_PIN_MIN_ZOOM);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (isPickingRef.current) {
        onPickRef.current(
          Number(e.latlng.lat.toFixed(5)),
          Number(e.latlng.lng.toFixed(5))
        );
      }
    });

    mapRef.current = map;

    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });
    const timerId = window.setTimeout(() => {
      map.invalidateSize();
    }, 250);

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(el);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      transitLayerRef.current = null;
      polygonLayerRef.current = null;
      poiLayerRef.current = null;
      projectLayerRef.current = null;
      projectMarkersRef.current.clear();
      markerLayerRef.current = null;
      pickMarkerRef.current = null;
    };
  }, []);

  // Manage active basemap tile layer with automatic OSM fallback
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const spec = BASEMAP_TILES[basemap];
    const layer = L.tileLayer(spec.url, {
      attribution: spec.attribution,
      maxZoom: spec.maxZoom,
    }).addTo(map);

    let cancelled = false;
    let tileErrors = 0;
    if (spec.provider !== 'osm') {
      layer.on('tileerror', () => {
        tileErrors += 1;
        if (tileErrors >= 3) {
          setBasemap('osm');
        }
      });
    }
    if (spec.provider === 'stadia') {
      void isStadiaAvailable().then((ok) => {
        if (ok || cancelled) return;
        console.warn(
          'Stadia Maps tiles are unavailable for this origin; using OpenStreetMap. ' +
            'Register the domain in the Stadia Maps dashboard or set VITE_STADIA_API_KEY.'
        );
        setBasemap('osm');
      });
    }

    tileLayerRef.current = layer;
    return () => {
      cancelled = true;
    };
  }, [basemap]);

  // Render Namma Metro & ORR transit overlay
  useEffect(() => {
    const group = transitLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showTransit) return;

    L.polyline(ORR_EAST_CORRIDOR, {
      color: '#475569',
      weight: 2.5,
      opacity: 0.65,
      dashArray: '6 4',
      interactive: false,
    }).addTo(group);

    L.polyline(NAMMA_METRO_PURPLE, {
      color: '#7e22ce',
      weight: 2.5,
      opacity: 0.65,
      interactive: false,
    }).addTo(group);

    L.polyline(NAMMA_METRO_GREEN, {
      color: '#15803d',
      weight: 2.5,
      opacity: 0.65,
      interactive: false,
    }).addTo(group);
  }, [showTransit]);

  // Update crosshair cursor during location picking
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.style.cursor = isPickingLocation ? 'crosshair' : '';
  }, [isPickingLocation]);

  // Render picked location preview marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickMarkerRef.current) {
      pickMarkerRef.current.remove();
      pickMarkerRef.current = null;
    }

    if (pickedCoords && isPickingLocation) {
      pickMarkerRef.current = L.circleMarker(pickedCoords, {
        radius: 8,
        color: '#0f766e',
        weight: 3,
        fillColor: '#ffffff',
        fillOpacity: 1,
      }).addTo(map);
    }
  }, [pickedCoords, isPickingLocation]);

  // Render Micro-Market Choropleth Polygons (translucent so real streets stay crisp)
  useEffect(() => {
    const group = polygonLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showZones) return;

    const activeLabel =
      layerMode === 'composite'
        ? 'Composite Livability'
        : PILLAR_META[layerMode].shortLabel;

    markets.forEach((market) => {
      const score = getMarketScoreForMode(market, layerMode, weights);
      const band = getScoreBand(score);
      const isSelected = market.id === selectedMarketId;
      const baseOpacity = 0.16;

      const poly = L.polygon(market.polygon, {
        color: isSelected ? '#0f172a' : band.hex,
        weight: isSelected ? 2.5 : 1.5,
        dashArray: isSelected ? undefined : '4 3',
        fillColor: band.hex,
        fillOpacity: isSelected ? 0.25 : baseOpacity,
      });

      const tooltipHtml = `
        <div style="min-width:170px">
          <div style="font-weight:600;font-size:12px;margin-bottom:2px">${escapeHtml(market.name)}</div>
          <div style="font-family:'IBM Plex Mono',monospace;font-size:12px;color:#cbd5e1">
            ${escapeHtml(activeLabel)}: <strong style="color:#ffffff">${score.toFixed(1)} / 10</strong> (${band.label})
          </div>
          <div style="font-size:12px;color:#94a3b8;margin-top:2px">
            Cauvery ${formatPct(market.bwssbCauveryPct)} · AQI ${formatOrDash(market.avgAqi)} · ${formatInr(market.medianPricePerSqft)}/sqft
          </div>
        </div>
      `;

      poly.bindTooltip(tooltipHtml, {
        sticky: true,
        direction: 'top',
        className: 'flatscout-tooltip',
        opacity: 0.98,
      });

      poly.on('click', (e) => {
        if (isPickingRef.current) {
          onPickRef.current(
            Number(e.latlng.lat.toFixed(5)),
            Number(e.latlng.lng.toFixed(5))
          );
          return;
        }
        L.DomEvent.stopPropagation(e);
        onSelectMarket(market.id);
      });

      poly.on('mouseover', () => {
        if (!isSelected) {
          poly.setStyle({ weight: 2.2, fillOpacity: 0.24 });
        }
      });

      poly.on('mouseout', () => {
        if (!isSelected) {
          poly.setStyle({ weight: 1.5, fillOpacity: baseOpacity });
        }
      });

      poly.addTo(group);

      // Clean floating micro-market score label
      const shortName = market.name.split(' (')[0].split(' /')[0];
      const labelIcon = L.divIcon({
        className: 'flatscout-zone-label',
        iconSize: [200, 30],
        iconAnchor: [100, 15],
        html: `
          <div style="display:flex;justify-content:center;align-items:center;height:30px;pointer-events:none"><div style="
            display:inline-flex;
            align-items:center;
            gap:5px;
            padding:2px 7px;
            border-radius:4px;
            background:rgba(255,255,255,0.88);
            border:1px solid ${isSelected ? '#0f172a' : 'rgba(15,23,42,0.16)'};
            box-shadow:0 1px 3px rgba(15,23,42,0.12);
            pointer-events:none;
            white-space:nowrap;
          ">
            <span style="
              font-family:'Plus Jakarta Sans',sans-serif;
              font-size:12px;
              font-weight:700;
              color:#0f172a;
            ">${escapeHtml(shortName)}</span>
            <span style="
              font-family:'IBM Plex Mono',monospace;
              font-size:12px;
              font-weight:600;
              color:${band.hex};
            ">${score.toFixed(1)}</span>
          </div></div>
        `,
      });

      // Above unselected apartment markers (100) so names stay readable;
      // non-interactive, so clicks still reach the markers underneath.
      L.marker(market.center, {
        icon: labelIcon,
        interactive: false,
        zIndexOffset: 300,
      }).addTo(group);
    });
  }, [markets, showZones, layerMode, weights, selectedMarketId, onSelectMarket]);

  // Render Live Grounded Google Maps POIs on the map
  useEffect(() => {
    const group = poiLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showGroundedPois || groundedPins.length === 0) return;

    groundedPins.forEach((pin) => {
      const style = getPoiStyle(pin.category);
      const icon = L.divIcon({
        className: 'flatscout-poi-pin',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `
          <div style="
            width:24px;
            height:24px;
            border-radius:9999px;
            background:${style.bg};
            color:#ffffff;
            border:2px solid #ffffff;
            display:flex;
            align-items:center;
            justify-content:center;
            font-family:'IBM Plex Mono',monospace;
            font-size:10px;
            font-weight:700;
            box-shadow:0 2px 6px rgba(15,23,42,0.3);
          ">
            ${style.letter}
          </div>
        `,
      });

      const marker = L.marker([pin.lat, pin.lng], {
        icon,
        zIndexOffset: 250,
      });

      marker.bindTooltip(
        `<div style="font-weight:600;font-size:12px">${escapeHtml(pin.name)}</div>
         <div style="font-size:12px;color:#cbd5e1">${escapeHtml(style.label)}${pin.detail ? ` · ${escapeHtml(pin.detail.slice(0, 90))}` : ''}</div>`,
        {
          direction: 'top',
          offset: [0, -10],
          className: 'flatscout-tooltip',
        }
      );

      const safeLink = isSafeHttpsUrl(pin.uri)
        ? `<div style="margin-top:6px"><a href="${escapeHtml(pin.uri!)}" target="_blank" rel="noopener noreferrer" style="color:#0f766e;font-weight:600;text-decoration:underline;font-size:11px">Open in Google Maps &rarr;</a></div>`
        : '';

      marker.bindPopup(
        `<div style="max-width:220px;font-family:'DM Sans',sans-serif">
           <div style="font-weight:700;font-size:12px;color:#0f172a">${escapeHtml(pin.name)}</div>
           <div style="font-size:12px;color:#475569;margin-top:3px;line-height:1.4">${escapeHtml(pin.detail || style.label)}</div>
           ${safeLink}
         </div>`
      );

      marker.addTo(group);
    });
  }, [groundedPins, showGroundedPois]);

  // Render Karnataka RERA projects (signed-in only; empty otherwise)
  useEffect(() => {
    const group = projectLayerRef.current;
    if (!group) return;
    group.clearLayers();
    projectMarkersRef.current.clear();
    if (!showProjects) return;

    projects.forEach((project) => {
      const hasOc = project.ocReceived === true;
      const icon = L.divIcon({
        className: 'flatscout-rera-pin',
        iconSize: [12, 12],
        iconAnchor: [6, 6],
        html: `<div style="
            width:10px;height:10px;margin:1px;transform:rotate(45deg);
            background:${hasOc ? '#4f46e5' : '#ffffff'};
            border:2px solid ${hasOc ? '#ffffff' : '#4f46e5'};
            box-shadow:0 1px 3px rgba(15,23,42,0.4);
          "></div>`,
      });
      const name = titleCase(project.name);
      const ocLine = hasOc
        ? `OC received ${formatIsoDate(project.ocDate)}`
        : project.ocReceived === false
        ? 'OC not received (per RERA)'
        : 'OC status not listed';
      const marker = L.marker([project.lat, project.lng], { icon, zIndexOffset: 50 });
      marker.bindTooltip(
        `<div style="font-weight:600;font-size:12px">${escapeHtml(name)}</div>
         <div style="font-size:12px;color:#cbd5e1">${project.totalUnits ?? '?'} units · ${escapeHtml(ocLine)}</div>`,
        { direction: 'top', offset: [0, -8], className: 'flatscout-tooltip' }
      );
      marker.bindPopup(
        `<div style="max-width:260px;font-family:'DM Sans',sans-serif;font-size:12px;color:#334155;line-height:1.45">
           <div style="font-weight:700;font-size:14px;color:#0f172a">${escapeHtml(name)}</div>
           <div>${escapeHtml(titleCase(project.promoter))}</div>
           <div style="margin-top:6px"><b>${project.totalUnits ?? '?'}</b> units · ${escapeHtml(ocLine)}</div>
           <div>Applied for completion ${formatIsoDate(project.completionAppliedOn)}</div>
           <div style="margin-top:6px;color:#64748b">Location as filed with RERA: ${escapeHtml(project.address || '—')}${project.pinCode ? ` (PIN ${project.pinCode})` : ''}</div>
           <div style="margin-top:6px;font-family:'IBM Plex Mono',monospace;font-size:12px;color:#475569">${escapeHtml(project.reraId)}</div>
           <div style="margin-top:8px;display:flex;gap:10px;align-items:center">
             <button type="button" data-track-project style="background:#0f766e;color:#fff;border-radius:6px;padding:4px 10px;font-weight:600;font-size:12px;cursor:pointer">Shortlist a flat here</button>
             <a href="${RERA_COMPLETED_LIST_URL}" target="_blank" rel="noopener noreferrer" style="color:#0f766e;text-decoration:underline">RERA list</a>
           </div>
         </div>`
      );
      marker.on('popupopen', (e: L.PopupEvent) => {
        const button = e.popup.getElement()?.querySelector<HTMLButtonElement>('[data-track-project]');
        if (button) button.onclick = () => onTrackProjectRef.current(project);
      });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        // Show the project's area in the inspector, keeping the map here.
        const marketId = project.microMarketId;
        if (marketId && marketId !== selectedMarketIdRef.current) {
          skipNextPanRef.current = true;
          onSelectMarketRef.current(marketId);
        }
      });
      marker.addTo(group);
      projectMarkersRef.current.set(project.reraId, marker);
    });
  }, [projects, showProjects]);

  // Show a project picked elsewhere (e.g. the inspector list). Runs after
  // the render effect above, so the markers already exist.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !projectFocus) return;
    const marker = projectMarkersRef.current.get(projectFocus.reraId);
    if (!marker) return;
    map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 14), { duration: 0.45 });
    map.once('moveend', () => marker.openPopup());
  }, [projectFocus]);

  // Render Apartment Markers
  useEffect(() => {
    const group = markerLayerRef.current;
    if (!group) return;
    group.clearLayers();

    apartments.forEach((apt) => {
      const isSelected = apt.id === selectedApartmentId;
      const isArchived = apt.status === 'Archived';
      const isNegotiating = apt.status === 'Negotiating';
      const isShortlisted = apt.status === 'Shortlisted' || apt.status === 'Site Visit';

      const bg = isSelected
        ? '#0f172a'
        : isArchived
        ? '#64748b'
        : isNegotiating
        ? '#0f766e'
        : isShortlisted
        ? '#115e59'
        : '#ffffff';

      const textColor =
        isSelected || isArchived || isNegotiating || isShortlisted
          ? '#ffffff'
          : '#0f172a';

      const borderColor = isSelected ? '#0f766e' : '#0f172a';
      const priceLabel = apt.priceCr === null ? 'No price' : `₹${apt.priceCr.toFixed(2)}Cr`;

      const icon = !showPricePins && !isSelected
        ? L.divIcon({
            className: 'flatscout-apt-dot',
            iconSize: [14, 14],
            iconAnchor: [7, 7],
            html: `
              <div style="
                width:14px;
                height:14px;
                border-radius:9999px;
                background:${bg};
                border:2px solid ${bg === '#ffffff' ? '#0f172a' : '#ffffff'};
                box-shadow:0 1px 4px rgba(15,23,42,0.35);
              "></div>
            `,
          })
        : L.divIcon({
        className: 'flatscout-apt-pin',
        iconSize: [84, 28],
        iconAnchor: [42, 14],
        html: `
          <div style="
            display:inline-flex;
            align-items:center;
            justify-content:center;
            height:26px;
            padding:0 8px;
            border-radius:6px;
            background:${bg};
            color:${textColor};
            border:${isSelected ? '2px' : '1.5px'} solid ${borderColor};
            font-family:'IBM Plex Mono',monospace;
            font-size:12px;
            font-weight:600;
            white-space:nowrap;
            box-shadow:${isSelected ? '0 4px 12px rgba(15,23,42,0.32)' : '0 2px 6px rgba(15,23,42,0.16)'};
            transform:${isSelected ? 'scale(1.08)' : 'scale(1)'};
            transition:transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
          ">
            ${priceLabel}
          </div>
        `,
          });

      const marker = L.marker([apt.lat, apt.lng], {
        icon,
        zIndexOffset: isSelected ? 1000 : 100,
      });

      marker.bindTooltip(
        `<div style="font-weight:600;font-size:12px">${escapeHtml(apt.name)}</div>
         <div style="font-size:12px;color:#cbd5e1">${priceLabel} · ${escapeHtml(formatConfig(apt.bhk, apt.sqft))} · ${escapeHtml(apt.status)}</div>`,
        {
          direction: 'top',
          offset: [0, -10],
          className: 'flatscout-tooltip',
        }
      );

      marker.on('click', (e) => {
        if (isPickingRef.current) return;
        L.DomEvent.stopPropagation(e);
        onSelectApartment(apt.id);
      });

      marker.addTo(group);
    });
  }, [apartments, selectedApartmentId, onSelectApartment, showPricePins]);

  // Smoothly pan to selected apartment or micro-market on user interaction
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isPickingLocation) return;

    // On the map's first render (page load, or arriving from "Open on map"
    // in another view) jump only if the selection is off-screen, without
    // animation; after that, fly to each new selection.
    const firstRender = !hasMountedSelectionRef.current;
    hasMountedSelectionRef.current = true;
    if (skipNextPanRef.current) {
      skipNextPanRef.current = false;
      return;
    }
    const goTo = (target: [number, number], zoom: number) => {
      if (firstRender) {
        if (!map.getBounds().contains(target)) map.setView(target, zoom);
        return;
      }
      map.flyTo(target, zoom, { duration: 0.45 });
    };

    if (selectedApartmentId) {
      const apt = apartments.find((a) => a.id === selectedApartmentId);
      if (apt) {
        goTo([apt.lat, apt.lng], Math.max(map.getZoom(), 13));
        return;
      }
    }

    if (selectedMarketId) {
      const market = markets.find((m) => m.id === selectedMarketId);
      if (market) goTo(market.center, Math.max(map.getZoom(), 12));
    }
  }, [markets, selectedApartmentId, selectedMarketId, apartments, isPickingLocation]);

  const handleResetView = () => {
    mapRef.current?.flyTo(BENGALURU_CENTER, DEFAULT_ZOOM, { duration: 0.4 });
  };

  return (
    <div className="relative flex-1 w-full h-[540px] md:h-full min-h-[540px] bg-slate-100 overflow-hidden">
      <div ref={containerRef} className="absolute inset-0 w-full h-full" />

      {/* Pick Location Banner */}
      {isPickingLocation && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[450] flex items-center gap-4 px-4 py-2.5 bg-slate-900 text-white rounded-lg shadow-lg border border-slate-700">
          <div className="flex items-center gap-2 text-xs font-medium whitespace-nowrap">
            <Crosshair className="w-4 h-4 text-teal-400 shrink-0" />
            <span>Click anywhere on Bengaluru to drop the apartment pin</span>
          </div>
          <button
            type="button"
            onClick={onCancelPickLocation}
            className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Top-Left Choropleth Layer Switcher */}
      {!isPickingLocation && (
        <div className="absolute top-4 left-4 z-[400] max-w-[calc(100%-8rem)]">
          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg shadow-sm"
            role="tablist"
            aria-label="Map livability layer"
          >
            <button
              type="button"
              role="tab"
              aria-selected={layerMode === 'composite'}
              onClick={() => onLayerModeChange('composite')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                layerMode === 'composite'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              Composite
            </button>
            {PILLAR_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={layerMode === key}
                onClick={() => onLayerModeChange(key)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  layerMode === key
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {PILLAR_META[key].shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Top-Right Basemap & Readability Layers Control */}
      {!isPickingLocation && (
        <div className="absolute top-4 right-4 z-[400] flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            className="h-9 px-3 inline-flex items-center gap-1.5 bg-white/95 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 shadow-sm transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-teal-700" />
            <span>Map Style</span>
          </button>

          {showLayerMenu && (
            <div className="w-52 p-3 bg-white/98 border border-slate-200 rounded-lg shadow-lg space-y-3 text-xs">
              <div>
                <div className="font-semibold text-slate-900 mb-1.5">Basemap</div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
                  {(Object.keys(BASEMAP_TILES) as BasemapStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setBasemap(style)}
                      className={`py-1 text-xs font-medium rounded transition-colors ${
                        basemap === style
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {BASEMAP_TILES[style].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="font-semibold text-slate-900">Overlays</div>
                <label className="flex items-center justify-between text-slate-700 cursor-pointer">
                  <span>Micro-Market Zones</span>
                  <input
                    type="checkbox"
                    checked={showZones}
                    onChange={(e) => setShowZones(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                </label>
                <label className="flex items-center justify-between text-slate-700 cursor-pointer">
                  <span>Namma Metro &amp; ORR</span>
                  <input
                    type="checkbox"
                    checked={showTransit}
                    onChange={(e) => setShowTransit(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                </label>
                {projects.length > 0 && (
                  <label className="flex items-center justify-between text-slate-700 cursor-pointer">
                    <span>RERA projects ({projects.length})</span>
                    <input
                      type="checkbox"
                      checked={showProjects}
                      onChange={(e) => setShowProjects(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                  </label>
                )}
                <label className="flex items-center justify-between text-slate-700 cursor-pointer">
                  <span>Google Maps Places ({groundedPins.length})</span>
                  <input
                    type="checkbox"
                    checked={showGroundedPois}
                    onChange={(e) => setShowGroundedPois(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom-Left Cartographic Legend + Reset View */}
      <div className="absolute bottom-5 left-4 z-[400] flex items-end gap-2 max-w-[calc(100%-5rem)]">
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-1.5">
            <span className="text-xs font-semibold text-slate-800">
              {layerMode === 'composite'
                ? 'Weighted Livability (0–10)'
                : `${PILLAR_META[layerMode].label} (0–10)`}
            </span>
            {showGroundedPois && groundedPins.length > 0 && groundedSourceLabel && (
              <span className="text-xs font-medium text-teal-800">
                {groundedPins.length} Google Maps pins · {groundedSourceLabel}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-700/75 border border-emerald-700" />
              <span>8.2+ High</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-teal-700/70 border border-teal-700" />
              <span>7.2–8.1 Strong</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-700/70 border border-amber-700" />
              <span>6.0–7.1 Moderate</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-700/75 border border-rose-700" />
              <span>&lt;6.0 Stressed</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetView}
          title="Reset Bengaluru viewport"
          className="h-9 px-3 inline-flex items-center gap-1.5 bg-white/95 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
}
