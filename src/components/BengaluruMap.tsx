import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Crosshair, RotateCcw } from 'lucide-react';
import {
  BENGALURU_MICRO_MARKETS,
  computeCompositeScore,
  getScoreBand,
  PILLAR_KEYS,
  PILLAR_META,
} from '../data/bengaluruData';
import {
  LivabilityWeights,
  MapLayerMode,
  MicroMarket,
  TrackedApartment,
} from '../types/flatscout';

interface BengaluruMapProps {
  apartments: TrackedApartment[];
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

const BENGALURU_CENTER: [number, number] = [12.978, 77.628];
const DEFAULT_ZOOM = 11;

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

export function BengaluruMap({
  apartments,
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const polygonLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const pickMarkerRef = useRef<L.CircleMarker | null>(null);

  const isPickingRef = useRef(isPickingLocation);
  isPickingRef.current = isPickingLocation;

  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: BENGALURU_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      minZoom: 10,
      maxZoom: 18,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 19,
      }
    ).addTo(map);

    polygonLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (isPickingRef.current) {
        onPickRef.current(
          Number(e.latlng.lat.toFixed(5)),
          Number(e.latlng.lng.toFixed(5))
        );
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      polygonLayerRef.current = null;
      markerLayerRef.current = null;
      pickMarkerRef.current = null;
    };
  }, []);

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

  // Render Micro-Market Choropleth Polygons
  useEffect(() => {
    const group = polygonLayerRef.current;
    if (!group) return;
    group.clearLayers();

    const activeLabel =
      layerMode === 'composite'
        ? 'Composite Livability'
        : PILLAR_META[layerMode].shortLabel;

    BENGALURU_MICRO_MARKETS.forEach((market) => {
      const score = getMarketScoreForMode(market, layerMode, weights);
      const band = getScoreBand(score);
      const isSelected = market.id === selectedMarketId;

      const poly = L.polygon(market.polygon, {
        color: isSelected ? '#0f172a' : band.hex,
        weight: isSelected ? 2.5 : 1.5,
        dashArray: isSelected ? undefined : '4 3',
        fillColor: band.hex,
        fillOpacity: isSelected ? Math.min(band.fillOpacity + 0.14, 0.5) : band.fillOpacity,
      });

      const tooltipHtml = `
        <div style="min-width:170px">
          <div style="font-weight:600;font-size:12px;margin-bottom:2px">${escapeHtml(market.name)}</div>
          <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#cbd5e1">
            ${escapeHtml(activeLabel)}: <strong style="color:#ffffff">${score.toFixed(1)} / 10</strong> (${band.label})
          </div>
          <div style="font-size:11px;color:#94a3b8;margin-top:2px">
            Cauvery ${market.bwssbCauveryPct}% · AQI ${market.avgAqi} · ₹${market.medianPricePerSqft.toLocaleString('en-IN')}/sqft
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
          poly.setStyle({ weight: 2.2, fillOpacity: band.fillOpacity + 0.1 });
        }
      });

      poly.on('mouseout', () => {
        if (!isSelected) {
          poly.setStyle({ weight: 1.5, fillOpacity: band.fillOpacity });
        }
      });

      poly.addTo(group);
    });
  }, [layerMode, weights, selectedMarketId, onSelectMarket]);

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

      const icon = L.divIcon({
        className: 'flatscout-apt-pin',
        iconSize: [74, 28],
        iconAnchor: [37, 14],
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
            font-size:11px;
            font-weight:600;
            white-space:nowrap;
            box-shadow:${isSelected ? '0 4px 12px rgba(15,23,42,0.32)' : '0 2px 6px rgba(15,23,42,0.16)'};
            transform:${isSelected ? 'scale(1.08)' : 'scale(1)'};
            transition:transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
          ">
            ₹${apt.priceCr.toFixed(2)}Cr
          </div>
        `,
      });

      const marker = L.marker([apt.lat, apt.lng], {
        icon,
        zIndexOffset: isSelected ? 1000 : 100,
      });

      marker.bindTooltip(
        `<div style="font-weight:600;font-size:12px">${escapeHtml(apt.name)}</div>
         <div style="font-size:11px;color:#cbd5e1">${escapeHtml(apt.bhk)} · ${apt.sqft.toLocaleString('en-IN')} sq ft · ${escapeHtml(apt.status)}</div>`,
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
  }, [apartments, selectedApartmentId, onSelectApartment]);

  // Smoothly pan to selected apartment or micro-market
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isPickingLocation) return;

    if (selectedApartmentId) {
      const apt = apartments.find((a) => a.id === selectedApartmentId);
      if (apt) {
        map.flyTo([apt.lat, apt.lng], Math.max(map.getZoom(), 13), {
          duration: 0.45,
        });
        return;
      }
    }

    if (selectedMarketId) {
      const market = BENGALURU_MICRO_MARKETS.find((m) => m.id === selectedMarketId);
      if (market) {
        map.flyTo(market.center, Math.max(map.getZoom(), 12), {
          duration: 0.45,
        });
      }
    }
  }, [selectedApartmentId, selectedMarketId, apartments, isPickingLocation]);

  const handleResetView = () => {
    mapRef.current?.flyTo(BENGALURU_CENTER, DEFAULT_ZOOM, { duration: 0.4 });
  };

  return (
    <div className="relative flex-1 h-full min-h-[540px] bg-slate-100 overflow-hidden">
      {/* Absolutely fill the wrapper: `h-full` resolved to 0px here because the
          wrapper's height comes from min-height/flex, not a definite height. */}
      <div ref={containerRef} className="absolute inset-0" />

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
        <div className="absolute top-4 left-4 z-[400] max-w-[calc(100%-2rem)]">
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
              Composite Score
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

      {/* Bottom-Left Cartographic Legend + Reset View */}
      <div className="absolute bottom-5 left-4 z-[400] flex items-end gap-2">
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-800 mb-1.5">
            {layerMode === 'composite'
              ? 'Weighted Livability Index (0–10)'
              : `${PILLAR_META[layerMode].label} (0–10)`}
          </div>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-slate-600 tabular-nums">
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
