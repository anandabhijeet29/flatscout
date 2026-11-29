import React, { useEffect, useState } from 'react';
import { Crosshair, X } from 'lucide-react';
import {
  BENGALURU_MICRO_MARKETS,
  BHK_OPTIONS,
  STATUS_OPTIONS,
  WATER_SOURCE_OPTIONS,
} from '../data/bengaluruData';
import {
  ApartmentFormInput,
  ApartmentStatus,
  BhkOption,
  TrackedApartment,
  WaterSourceOption,
} from '../types/flatscout';

interface ApartmentDrawerProps {
  open: boolean;
  editingApartment: TrackedApartment | null;
  initialMarketId?: string | null;
  pickedCoords: [number, number] | null;
  pickedMarketId: string | null;
  onStartPickOnMap: () => void;
  onClose: () => void;
  onSubmit: (input: ApartmentFormInput, editingId?: string) => Promise<void>;
}

export function ApartmentDrawer({
  open,
  editingApartment,
  initialMarketId,
  pickedCoords,
  pickedMarketId,
  onStartPickOnMap,
  onClose,
  onSubmit,
}: ApartmentDrawerProps) {
  const defaultMarket =
    BENGALURU_MICRO_MARKETS.find((m) => m.id === initialMarketId) ||
    BENGALURU_MICRO_MARKETS[0];

  const [name, setName] = useState('');
  const [builder, setBuilder] = useState('');
  const [microMarketId, setMicroMarketId] = useState(defaultMarket.id);
  const [lat, setLat] = useState(defaultMarket.center[0].toFixed(5));
  const [lng, setLng] = useState(defaultMarket.center[1].toFixed(5));
  const [priceCr, setPriceCr] = useState('1.85');
  const [sqft, setSqft] = useState('1620');
  const [bhk, setBhk] = useState<BhkOption>('3 BHK');
  const [possessionYear, setPossessionYear] = useState('2021');
  const [reraId, setReraId] = useState('');
  const [ocReceived, setOcReceived] = useState(true);
  const [waterSource, setWaterSource] = useState<WaterSourceOption>('Cauvery + Borewell');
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
      setMicroMarketId(editingApartment.microMarketId);
      setLat(editingApartment.lat.toFixed(5));
      setLng(editingApartment.lng.toFixed(5));
      setPriceCr(editingApartment.priceCr.toString());
      setSqft(editingApartment.sqft.toString());
      setBhk(editingApartment.bhk);
      setPossessionYear(editingApartment.possessionYear.toString());
      setReraId(editingApartment.reraId);
      setOcReceived(editingApartment.ocReceived);
      setWaterSource(editingApartment.waterSource);
      setStatus(editingApartment.status);
      setNotes(editingApartment.notes);
    } else {
      const m =
        BENGALURU_MICRO_MARKETS.find((x) => x.id === initialMarketId) ||
        BENGALURU_MICRO_MARKETS[0];
      setName('');
      setBuilder('');
      setMicroMarketId(m.id);
      setLat(m.center[0].toFixed(5));
      setLng(m.center[1].toFixed(5));
      setPriceCr('1.85');
      setSqft('1620');
      setBhk('3 BHK');
      setPossessionYear('2021');
      setReraId('');
      setOcReceived(true);
      setWaterSource('Cauvery + Borewell');
      setStatus('Shortlisted');
      setNotes('');
    }
  }, [open, editingApartment, initialMarketId]);

  useEffect(() => {
    if (pickedCoords) {
      setLat(pickedCoords[0].toFixed(5));
      setLng(pickedCoords[1].toFixed(5));
    }
    if (pickedMarketId) {
      setMicroMarketId(pickedMarketId);
    }
  }, [pickedCoords, pickedMarketId]);

  if (!open) return null;

  const handleMarketSelect = (nextMarketId: string) => {
    setMicroMarketId(nextMarketId);
    const m = BENGALURU_MICRO_MARKETS.find((x) => x.id === nextMarketId);
    if (m && !editingApartment) {
      setLat(m.center[0].toFixed(5));
      setLng(m.center[1].toFixed(5));
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    const parsedPrice = Number(priceCr);
    const parsedSqft = Number(sqft);
    const parsedYear = Number(possessionYear);

    if (name.trim().length < 2) {
      setError('Apartment or society name must be at least 2 characters.');
      return;
    }
    if (builder.trim().length < 2) {
      setError('Builder name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(parsedLat) || parsedLat < 12.7 || parsedLat > 13.25) {
      setError('Latitude must fall inside Bengaluru bounds (12.70 to 13.25).');
      return;
    }
    if (!Number.isFinite(parsedLng) || parsedLng < 77.35 || parsedLng > 77.85) {
      setError('Longitude must fall inside Bengaluru bounds (77.35 to 77.85).');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0.2 || parsedPrice > 50) {
      setError('Asking price must be between ₹0.20 Cr and ₹50.00 Cr.');
      return;
    }
    if (!Number.isFinite(parsedSqft) || parsedSqft < 300 || parsedSqft > 15000) {
      setError('Area must be between 300 and 15,000 sq ft.');
      return;
    }
    if (!Number.isFinite(parsedYear) || parsedYear < 1995 || parsedYear > 2027) {
      setError('Possession year must be between 1995 and 2027.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        {
          name: name.trim(),
          builder: builder.trim(),
          microMarketId,
          lat: parsedLat,
          lng: parsedLng,
          priceCr: parsedPrice,
          sqft: Math.round(parsedSqft),
          bhk,
          possessionYear: Math.round(parsedYear),
          reraId: reraId.trim(),
          ocReceived,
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
      <div className="w-full max-w-md bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingApartment ? 'Edit Tracked Apartment' : 'Track Ready-to-Move Apartment'}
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

        <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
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
                  value={microMarketId}
                  onChange={(e) => handleMarketSelect(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  {BENGALURU_MICRO_MARKETS.map((m) => (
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
                  <label htmlFor="apt-lat" className="block text-[11px] text-slate-500 mb-1">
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
                  <label htmlFor="apt-lng" className="block text-[11px] text-slate-500 mb-1">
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
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="apt-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Price (₹ Cr)
                </label>
                <input
                  id="apt-price"
                  type="number"
                  step="0.01"
                  min="0.2"
                  max="50"
                  required
                  value={priceCr}
                  onChange={(e) => setPriceCr(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono tabular-nums text-slate-900 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="apt-sqft" className="block text-xs font-medium text-slate-700 mb-1">
                  Area (sq ft)
                </label>
                <input
                  id="apt-sqft"
                  type="number"
                  min="300"
                  max="15000"
                  required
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
                  min="1995"
                  max="2027"
                  required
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

            <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={ocReceived}
                onChange={(e) => setOcReceived(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Occupancy Certificate (OC) &amp; A-Khata verified</span>
            </label>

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

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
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
                ? 'Update Apartment'
                : 'Add to Tracker'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
