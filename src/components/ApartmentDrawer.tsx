import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, X } from 'lucide-react';
import {
  BHK_OPTIONS,
  findEnclosingMicroMarket,
  STATUS_OPTIONS,
  WATER_SOURCE_OPTIONS,
} from '../data/bengaluruData';
import {
  maxPossessionYear,
  MIN_POSSESSION_YEAR,
  OC_STATUS_OPTIONS,
  UNMAPPED_MARKET_ID,
  validateOc,
} from '../lib/domain';
import { microMarketAt } from '../lib/data';
import { useMicroMarkets } from '../lib/markets';
import { RERA_COMPLETED_LIST_URL } from '../lib/rera';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  DrawerPrefill,
  ApartmentFormInput,
  ApartmentStatus,
  BhkOption,
  OcStatus,
  TrackedApartment,
  WaterSourceOption,
} from '../types/flatscout';

interface ApartmentDrawerProps {
  open: boolean;
  /**
   * Incremented by the parent each time the drawer is opened fresh (add or
   * edit). The form resets only when this changes, so closing the drawer to
   * pick a location on the map and coming back keeps what was typed.
   */
  session: number;
  editingApartment: TrackedApartment | null;
  initialMarketId?: string | null;
  /** Starting values for a new entry, e.g. from a RERA project. */
  prefill?: DrawerPrefill | null;
  pickedCoords: [number, number] | null;
  onStartPickOnMap: () => void;
  onClose: () => void;
  onSubmit: (input: ApartmentFormInput, editingId?: string) => Promise<void>;
}

export function ApartmentDrawer({
  open,
  session,
  editingApartment,
  initialMarketId,
  prefill,
  pickedCoords,
  onStartPickOnMap,
  onClose,
  onSubmit,
}: ApartmentDrawerProps) {
  const markets = useMicroMarkets();
  const defaultMarket = markets.find((m) => m.id === initialMarketId) || markets[0];

  const [name, setName] = useState('');
  const [builder, setBuilder] = useState('');
  const [lat, setLat] = useState(defaultMarket.center[0].toFixed(5));
  const [lng, setLng] = useState(defaultMarket.center[1].toFixed(5));
  const [priceCr, setPriceCr] = useState('');
  const [sqft, setSqft] = useState('');
  const [bhk, setBhk] = useState<BhkOption>('3 BHK');
  const [possessionYear, setPossessionYear] = useState('');
  const [reraId, setReraId] = useState('');
  const [ocStatus, setOcStatus] = useState<OcStatus>('unknown');
  const [ocEvidenceUrl, setOcEvidenceUrl] = useState('');
  const [ocCheckedOn, setOcCheckedOn] = useState('');
  const [waterSource, setWaterSource] = useState<WaterSourceOption>('Unknown');
  const [status, setStatus] = useState<ApartmentStatus>('Shortlisted');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingApartment) {
      setName(editingApartment.name);
      setBuilder(editingApartment.builder);
      setLat(editingApartment.lat.toFixed(5));
      setLng(editingApartment.lng.toFixed(5));
      setPriceCr(editingApartment.priceCr?.toString() ?? '');
      setSqft(editingApartment.sqft?.toString() ?? '');
      setBhk(editingApartment.bhk);
      setPossessionYear(editingApartment.possessionYear.toString());
      setReraId(editingApartment.reraId);
      setOcStatus(editingApartment.ocStatus);
      setOcEvidenceUrl(editingApartment.ocEvidenceUrl);
      setOcCheckedOn(editingApartment.ocCheckedOn);
      setWaterSource(editingApartment.waterSource);
      setStatus(editingApartment.status);
      setNotes(editingApartment.notes);
    } else {
      const m = markets.find((x) => x.id === initialMarketId) || markets[0];
      setName(prefill?.name ?? '');
      setBuilder(prefill?.builder ?? '');
      setLat((prefill?.lat ?? m.center[0]).toFixed(5));
      setLng((prefill?.lng ?? m.center[1]).toFixed(5));
      setPriceCr('');
      setSqft('');
      setBhk('3 BHK');
      setPossessionYear(prefill?.ocDate ? prefill.ocDate.slice(0, 4) : '');
      setReraId(prefill?.reraId ?? '');
      // An OC listed on RERA counts as received, with the RERA list as
      // evidence and today as the date it was checked.
      const ocFromRera = prefill?.ocReceived === true;
      setOcStatus(ocFromRera ? 'received' : 'unknown');
      setOcEvidenceUrl(ocFromRera ? RERA_COMPLETED_LIST_URL : '');
      setOcCheckedOn(ocFromRera ? new Date().toISOString().slice(0, 10) : '');
      setWaterSource('Unknown');
      setStatus('Shortlisted');
      setNotes('');
    }
    // Reset only on a fresh open (session change), never when returning from
    // a map pick, which toggles `open` but keeps the same session.
  }, [session]);

  useEffect(() => {
    if (pickedCoords) {
      setLat(pickedCoords[0].toFixed(5));
      setLng(pickedCoords[1].toFixed(5));
    }
  }, [pickedCoords]);

  // The micro-market always follows the coordinates. With Supabase, PostGIS
  // answers (micro_market_at: the same ST_Covers check the save trigger
  // uses); without it, the client-side check on the loaded polygons does.
  // `undefined` while a lookup is in flight.
  const [detectedMarketId, setDetectedMarketId] = useState<string | null | undefined>(
    undefined
  );

  useEffect(() => {
    const la = Number(lat);
    const ln = Number(lng);
    if (lat === '' || lng === '' || !Number.isFinite(la) || !Number.isFinite(ln)) {
      setDetectedMarketId(null);
      return;
    }
    const clientSide = () => findEnclosingMicroMarket(la, ln, markets)?.id ?? null;
    if (!isSupabaseConfigured) {
      setDetectedMarketId(clientSide());
      return;
    }
    let cancelled = false;
    setDetectedMarketId(undefined);
    // Debounced: typing coordinates shouldn't fire a request per keystroke.
    const timer = setTimeout(() => {
      microMarketAt(la, ln).then(
        (id) => !cancelled && setDetectedMarketId(id),
        () => !cancelled && setDetectedMarketId(clientSide())
      );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lat, lng, markets]);

  const detectedMarket =
    detectedMarketId ? markets.find((m) => m.id === detectedMarketId) ?? null : null;
  const checkingMarket = detectedMarketId === undefined;

  // Dialog behaviour: Escape closes, and focus moves into the panel on open
  // so keyboard and screen-reader users land in the form, not behind it.
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => opener?.focus?.();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const maxYear = maxPossessionYear();

  const handleMarketSelect = (nextMarketId: string) => {
    const m = markets.find((x) => x.id === nextMarketId);
    if (m) {
      setLat(m.center[0].toFixed(5));
      setLng(m.center[1].toFixed(5));
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    // Blank = not known yet (RERA publishes neither); fill in later.
    const parsedPrice = priceCr.trim() === '' ? null : Number(priceCr);
    const parsedSqft = sqft.trim() === '' ? null : Number(sqft);
    const parsedYear = Number(possessionYear);

    if (name.trim().length < 2) {
      setError('Apartment or society name must be at least 2 characters.');
      return;
    }
    if (builder.trim().length < 2) {
      setError('Builder name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(parsedLat) || parsedLat < 12.7 || parsedLat > 13.4) {
      setError('Latitude must fall inside the Bengaluru region (12.70 to 13.40).');
      return;
    }
    if (!Number.isFinite(parsedLng) || parsedLng < 77.35 || parsedLng > 77.95) {
      setError('Longitude must fall inside the Bengaluru region (77.35 to 77.95).');
      return;
    }
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0.2 || parsedPrice > 50)) {
      setError('Asking price must be between ₹0.20 Cr and ₹50.00 Cr.');
      return;
    }
    if (parsedSqft !== null && (!Number.isFinite(parsedSqft) || parsedSqft < 300 || parsedSqft > 15000)) {
      setError('Area must be between 300 and 15,000 sq ft.');
      return;
    }
    if (
      !Number.isFinite(parsedYear) ||
      parsedYear < MIN_POSSESSION_YEAR ||
      parsedYear > maxYear
    ) {
      setError(`Possession year must be between ${MIN_POSSESSION_YEAR} and ${maxYear}.`);
      return;
    }
    const ocError = validateOc(ocStatus, ocEvidenceUrl.trim(), ocCheckedOn);
    if (ocError) {
      setError(ocError);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        {
          name: name.trim(),
          builder: builder.trim(),
          microMarketId: detectedMarket?.id ?? UNMAPPED_MARKET_ID,
          lat: parsedLat,
          lng: parsedLng,
          priceCr: parsedPrice,
          sqft: parsedSqft === null ? null : Math.round(parsedSqft),
          bhk,
          possessionYear: Math.round(parsedYear),
          reraId: reraId.trim(),
          ocStatus,
          ocEvidenceUrl: ocEvidenceUrl.trim(),
          ocCheckedOn,
          waterSource,
          status,
          notes: notes.trim(),
        },
        editingApartment?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save apartment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] flex justify-end bg-slate-900/35 backdrop-blur-[1px]">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="apartment-drawer-title"
        tabIndex={-1}
        className="w-full max-w-md bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col focus:outline-none"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="apartment-drawer-title" className="text-base font-semibold text-slate-900">
              {editingApartment ? 'Edit Shortlisted Flat' : 'Add a Flat to Your Shortlist'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bengaluru coordinates auto-match enclosing micro-market
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="flex-1 min-h-0 overflow-y-auto px-6 pt-5 space-y-4">
          {error && (
            <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4">
            <div>
              <label htmlFor="apt-name" className="block text-xs font-medium text-slate-700 mb-1">
                Society / Project Name
              </label>
              <input
                id="apt-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Prestige Falcon City"
                className="w-full h-9 px-3 text-sm text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="apt-builder" className="block text-xs font-medium text-slate-700 mb-1">
                  Builder
                </label>
                <input
                  id="apt-builder"
                  type="text"
                  required
                  maxLength={80}
                  value={builder}
                  onChange={(e) => setBuilder(e.target.value)}
                  placeholder="e.g. Prestige Group"
                  className="w-full h-9 px-3 text-sm text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label htmlFor="apt-market" className="block text-xs font-medium text-slate-700 mb-1">
                  Micro-Market
                </label>
                <select
                  id="apt-market"
                  value={detectedMarket?.id ?? UNMAPPED_MARKET_ID}
                  onChange={(e) => handleMarketSelect(e.target.value)}
                  title="Set from the location. Choosing a market moves the pin to its centre."
                  className="w-full h-9 px-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  {!detectedMarket && (
                    <option value={UNMAPPED_MARKET_ID} disabled>
                      {checkingMarket ? 'Checking…' : 'Outside covered markets'}
                    </option>
                  )}
                  {markets.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Coordinates + Pick on Map */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Location Coordinates (WGS84)
                </span>
                <button
                  type="button"
                  onClick={onStartPickOnMap}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-800 bg-white border border-teal-200 hover:bg-teal-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Pick on Map</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="apt-lat" className="block text-xs text-slate-500 mb-1">
                    Latitude
                  </label>
                  <input
                    id="apt-lat"
                    type="number"
                    step="0.00001"
                    required
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    className="w-full h-8 px-2.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="apt-lng" className="block text-xs text-slate-500 mb-1">
                    Longitude
                  </label>
                  <input
                    id="apt-lng"
                    type="number"
                    step="0.00001"
                    required
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    className="w-full h-8 px-2.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-md"
                  />
                </div>
              </div>
              {checkingMarket ? (
                <p className="text-xs text-slate-500">Checking which micro-market this is in…</p>
              ) : detectedMarket ? (
                <p className="text-xs text-slate-500">
                  Inside <span className="font-medium text-slate-700">{detectedMarket.name}</span>.
                  The micro-market follows the pin.
                </p>
              ) : (
                <p className="text-xs text-amber-800">
                  This point is outside every covered micro-market. It will be saved as
                  unmapped and won't get a livability score.
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="apt-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Price (₹ Cr) <span className="font-normal text-slate-500">optional</span>
                </label>
                <input
                  id="apt-price"
                  type="number"
                  step="0.01"
                  min="0.2"
                  max="50"
                  placeholder="e.g. 1.85"
                  value={priceCr}
                  onChange={(e) => setPriceCr(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono tabular-nums text-slate-900 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="apt-sqft" className="block text-xs font-medium text-slate-700 mb-1">
                  Area (sq ft) <span className="font-normal text-slate-500">optional</span>
                </label>
                <input
                  id="apt-sqft"
                  type="number"
                  min="300"
                  max="15000"
                  placeholder="e.g. 1620"
                  value={sqft}
                  onChange={(e) => setSqft(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono tabular-nums text-slate-900 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="apt-bhk" className="block text-xs font-medium text-slate-700 mb-1">
                  Config
                </label>
                <select
                  id="apt-bhk"
                  value={bhk}
                  onChange={(e) => setBhk(e.target.value as BhkOption)}
                  className="w-full h-9 px-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg"
                >
                  {BHK_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="apt-water" className="block text-xs font-medium text-slate-700 mb-1">
                  Water Source
                </label>
                <select
                  id="apt-water"
                  value={waterSource}
                  onChange={(e) => setWaterSource(e.target.value as WaterSourceOption)}
                  className="w-full h-9 px-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg"
                >
                  {WATER_SOURCE_OPTIONS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="apt-year" className="block text-xs font-medium text-slate-700 mb-1">
                  Possession Year
                </label>
                <input
                  id="apt-year"
                  type="number"
                  min={MIN_POSSESSION_YEAR}
                  max={maxYear}
                  required
                  placeholder="e.g. 2019"
                  value={possessionYear}
                  onChange={(e) => setPossessionYear(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono tabular-nums text-slate-900 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="apt-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Stage
                </label>
                <select
                  id="apt-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ApartmentStatus)}
                  className="w-full h-9 px-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="apt-rera" className="block text-xs font-medium text-slate-700 mb-1">
                  RERA / OC Ref
                </label>
                <input
                  id="apt-rera"
                  type="text"
                  maxLength={64}
                  value={reraId}
                  onChange={(e) => setReraId(e.target.value)}
                  placeholder="Optional RERA ID"
                  className="w-full h-9 px-2.5 text-xs font-mono text-slate-900 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <fieldset className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <legend className="px-1 text-xs font-medium text-slate-700">
                Occupancy Certificate (OC)
              </legend>
              <select
                id="apt-oc-status"
                aria-label="OC status"
                value={ocStatus}
                onChange={(e) => setOcStatus(e.target.value as OcStatus)}
                className="w-full h-9 px-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                {OC_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {ocStatus !== 'unknown' && (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="apt-oc-date" className="block text-xs text-slate-500 mb-1">
                      Checked on
                    </label>
                    <input
                      id="apt-oc-date"
                      type="date"
                      required
                      value={ocCheckedOn}
                      onChange={(e) => setOcCheckedOn(e.target.value)}
                      className="w-full h-8 px-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                  <div className="col-span-2">
                    <label htmlFor="apt-oc-url" className="block text-xs text-slate-500 mb-1">
                      Evidence link {ocStatus === 'received' ? '(required)' : '(optional)'}
                    </label>
                    <input
                      id="apt-oc-url"
                      type="url"
                      required={ocStatus === 'received'}
                      maxLength={500}
                      value={ocEvidenceUrl}
                      onChange={(e) => setOcEvidenceUrl(e.target.value)}
                      placeholder="https:// OC document or RERA page"
                      className="w-full h-8 px-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                </div>
              )}
              <p className="text-xs text-slate-500">
                Khata type is checked separately; this records OC only.
              </p>
            </fieldset>

            <div>
              <label htmlFor="apt-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Scouting Notes
              </label>
              <textarea
                id="apt-notes"
                rows={3}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Floor facing, RWA maintenance, water tanker frequency, metro walkability..."
                className="w-full p-2.5 text-xs text-slate-800 border border-slate-200 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="sticky bottom-0 -mx-6 px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting
                ? 'Saving...'
                : editingApartment
                ? 'Save Changes'
                : 'Add to Shortlist'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
