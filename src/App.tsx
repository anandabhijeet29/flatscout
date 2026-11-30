import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { LogIn, LogOut } from 'lucide-react';
import { ApartmentDrawer } from './components/ApartmentDrawer';
import { ApartmentsTableView } from './components/ApartmentsTableView';
import { BengaluruMap } from './components/BengaluruMap';
import { InspectorPanel } from './components/InspectorPanel';
import { MicroMarketsView } from './components/MicroMarketsView';
import { ProjectsView } from './components/ProjectsView';
import { DEFAULT_WEIGHTS, STARTER_APARTMENTS } from './data/bengaluruData';
import { GroundedMapPin } from './lib/mapsGrounding';
import {
  createApartment,
  deleteApartment,
  onAuthChange,
  saveLivabilityWeights,
  saveMarketNote,
  seedSampleApartments,
  sendSignInLink,
  signOutUser,
  subscribeApartments,
  subscribeLivabilityWeights,
  subscribeMarketNotes,
  loadProjects,
  updateApartment,
  updateApartmentStatusAndNotes,
} from './lib/data';
import { useMicroMarkets } from './lib/markets';
import { projectToPrefill } from './lib/rera';
import { isSupabaseConfigured } from './lib/supabase';
import {
  ApartmentFormInput,
  ApartmentStatus,
  DrawerPrefill,
  LivabilityWeights,
  MapLayerMode,
  MarketVerdict,
  MicroMarketNote,
  ReraProject,
  TrackedApartment,
  WorkspaceView,
} from './types/flatscout';

function buildLocalStarterApartments(): TrackedApartment[] {
  return STARTER_APARTMENTS.map((a) => ({
    ...a,
    ownerId: 'local-preview',
  }));
}

export default function App() {
  const markets = useMicroMarkets();
  const [activeView, setActiveView] = useState<WorkspaceView>('map');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [signInEmail, setSignInEmail] = useState('');
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  // Data effects key on the id, not the User object: token refreshes produce
  // a new object for the same user and shouldn't trigger a reload.
  const userId = user?.id ?? null;

  // Domain state (Supabase-backed when signed in, local preview otherwise)
  const [apartments, setApartments] = useState<TrackedApartment[]>(() =>
    buildLocalStarterApartments()
  );
  const [loadingApartments, setLoadingApartments] = useState(false);

  const [weights, setWeights] = useState<LivabilityWeights>(DEFAULT_WEIGHTS);
  const [savedWeights, setSavedWeights] = useState<LivabilityWeights>(DEFAULT_WEIGHTS);
  const [marketNotes, setMarketNotes] = useState<Record<string, MicroMarketNote>>({});

  // Map & selection state
  const [layerMode, setLayerMode] = useState<MapLayerMode>('composite');
  const [selectedMarketId, setSelectedMarketId] = useState<string | null>('indiranagar');
  const [selectedApartmentId, setSelectedApartmentId] = useState<string | null>(null);
  const [groundedPins, setGroundedPins] = useState<GroundedMapPin[]>([]);
  const [groundedSourceLabel, setGroundedSourceLabel] = useState<string | null>(null);

  // Add / Edit Apartment Drawer & Map Picking state
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Bumped on every fresh open so the drawer resets its form only then.
  const [drawerSession, setDrawerSession] = useState(0);
  const [editingApartment, setEditingApartment] = useState<TrackedApartment | null>(null);
  const [drawerInitialMarketId, setDrawerInitialMarketId] = useState<string | null>(null);
  const [drawerPrefill, setDrawerPrefill] = useState<DrawerPrefill | null>(null);

  // Karnataka RERA projects (signed-in only)
  const [projects, setProjects] = useState<ReraProject[]>([]);
  // A request to show one project on the map; the nonce lets the same
  // project be focused again.
  const [projectFocus, setProjectFocus] = useState<{ reraId: string; nonce: number } | null>(null);
  const [isPickingLocation, setIsPickingLocation] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<[number, number] | null>(null);

  const weightsDirty = useMemo(
    () =>
      weights.waterCivic !== savedWeights.waterCivic ||
      weights.commute !== savedWeights.commute ||
      weights.socialInfra !== savedWeights.socialInfra ||
      weights.greenAqi !== savedWeights.greenAqi ||
      weights.safety !== savedWeights.safety,
    [weights, savedWeights]
  );

  // Observe Supabase auth state
  useEffect(() => {
    return onAuthChange((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) setLinkSentTo(null);
    });
  }, []);

  // Load the signed-in user's data; reset to local preview on sign out
  useEffect(() => {
    if (!authReady) return;

    if (!userId) {
      setApartments(buildLocalStarterApartments());
      setWeights(DEFAULT_WEIGHTS);
      setSavedWeights(DEFAULT_WEIGHTS);
      setMarketNotes({});
      setLoadingApartments(false);
      return;
    }

    setLoadingApartments(true);
    setBannerError(null);
    setApartments([]);

    const unsubApts = subscribeApartments(
      (rows) => {
        setApartments(rows);
        setLoadingApartments(false);
      },
      (err) => {
        setBannerError(err.message);
        setLoadingApartments(false);
      }
    );

    const unsubWeights = subscribeLivabilityWeights(
      (w) => {
        const next = w ?? DEFAULT_WEIGHTS;
        setWeights(next);
        setSavedWeights(next);
      },
      (err) => setBannerError(err.message)
    );

    const unsubNotes = subscribeMarketNotes(
      (notesMap) => setMarketNotes(notesMap),
      (err) => setBannerError(err.message)
    );

    let projectsActive = true;
    loadProjects().then(
      (rows) => projectsActive && setProjects(rows),
      (err) => projectsActive && setBannerError(err.message)
    );

    return () => {
      unsubApts();
      unsubWeights();
      unsubNotes();
      projectsActive = false;
      setProjects([]);
    };
  }, [authReady, userId]);

  const selectedMarket = useMemo(
    () => markets.find((m) => m.id === selectedMarketId) ?? null,
    [markets, selectedMarketId]
  );

  const selectedApartment = useMemo(
    () => apartments.find((a) => a.id === selectedApartmentId) ?? null,
    [apartments, selectedApartmentId]
  );

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = signInEmail.trim();
    if (!email) return;
    setAuthBusy(true);
    setBannerError(null);
    try {
      await sendSignInLink(email);
      setLinkSentTo(email);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not send the sign-in link.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectMarket = useCallback((marketId: string) => {
    setSelectedApartmentId(null);
    setSelectedMarketId(marketId);
  }, []);

  const handleSelectApartment = useCallback((apartmentId: string) => {
    setSelectedApartmentId(apartmentId);
    setApartments((prev) => {
      const found = prev.find((a) => a.id === apartmentId);
      if (found) setSelectedMarketId(found.microMarketId);
      return prev;
    });
  }, []);

  const handleGroundedPinsChange = useCallback(
    (pins: GroundedMapPin[], sourceLabel: string) => {
      setGroundedPins(pins);
      setGroundedSourceLabel(sourceLabel);
    },
    []
  );

  const handleOpenAddDrawer = (marketId?: string, prefill?: DrawerPrefill) => {
    setEditingApartment(null);
    setDrawerInitialMarketId(marketId ?? selectedMarketId ?? 'indiranagar');
    setDrawerPrefill(prefill ?? null);
    setPickedCoords(null);
    setDrawerSession((n) => n + 1);
    setDrawerOpen(true);
  };

  // The map keeps this in a ref, so a new function each render is fine.
  const handleTrackProject = (project: ReraProject) => {
    handleOpenAddDrawer(project.microMarketId ?? undefined, projectToPrefill(project));
  };

  const handleFocusProject = useCallback((reraId: string) => {
    setActiveView('map');
    setProjectFocus((prev) => ({ reraId, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  const handleOpenEditDrawer = (apartment: TrackedApartment) => {
    setEditingApartment(apartment);
    setPickedCoords(null);
    setDrawerSession((n) => n + 1);
    setDrawerOpen(true);
  };

  const handleStartPickOnMap = () => {
    setActiveView('map');
    setDrawerOpen(false);
    setIsPickingLocation(true);
  };

  const handlePickLocation = useCallback((lat: number, lng: number) => {
    // The drawer derives the micro-market from these coordinates.
    setPickedCoords([lat, lng]);
    setIsPickingLocation(false);
    setDrawerOpen(true);
  }, []);

  const handleCancelPickLocation = useCallback(() => {
    setIsPickingLocation(false);
    setDrawerOpen(true);
  }, []);

  const handleSubmitApartment = async (
    input: ApartmentFormInput,
    editingId?: string
  ) => {
    if (user) {
      if (editingId) {
        await updateApartment(editingId, input);
        setSelectedApartmentId(editingId);
      } else {
        const newId = await createApartment(input);
        setSelectedApartmentId(newId);
        setSelectedMarketId(input.microMarketId);
      }
      return;
    }

    // Local preview update
    if (editingId) {
      setApartments((prev) =>
        prev.map((a) => (a.id === editingId ? { ...a, ...input } : a))
      );
      setSelectedApartmentId(editingId);
    } else {
      const newApt: TrackedApartment = {
        ...input,
        id: `local_${Date.now()}`,
        ownerId: 'local-preview',
      };
      setApartments((prev) => [newApt, ...prev]);
      setSelectedApartmentId(newApt.id);
      setSelectedMarketId(input.microMarketId);
    }
  };

  const handleQuickUpdateApartment = async (
    apartmentId: string,
    status: ApartmentStatus,
    notes: string
  ) => {
    if (user) {
      await updateApartmentStatusAndNotes(apartmentId, status, notes);
      return;
    }
    setApartments((prev) =>
      prev.map((a) => (a.id === apartmentId ? { ...a, status, notes } : a))
    );
  };

  const handleDeleteApartment = async (apartmentId: string) => {
    if (user) {
      await deleteApartment(apartmentId);
    } else {
      setApartments((prev) => prev.filter((a) => a.id !== apartmentId));
    }
    if (selectedApartmentId === apartmentId) {
      setSelectedApartmentId(null);
    }
  };

  const handleSaveWeights = async () => {
    if (user) {
      await saveLivabilityWeights(user.id, weights);
      setSavedWeights(weights);
    } else {
      setSavedWeights(weights);
    }
  };

  const handleSaveMarketNote = async (
    marketId: string,
    verdict: MarketVerdict,
    note: string
  ) => {
    if (user) {
      await saveMarketNote(user.id, marketId, verdict, note);
      return;
    }
    setMarketNotes((prev) => ({
      ...prev,
      [marketId]: {
        marketId,
        ownerId: 'local-preview',
        verdict,
        note,
      },
    }));
  };

  const handleSeedStarter = async () => {
    if (user) {
      await seedSampleApartments();
    } else {
      setApartments(buildLocalStarterApartments());
    }
  };

  // Short labels keep all four tabs on one row on phones.
  const navItems: { id: WorkspaceView; label: string; short: string }[] = [
    { id: 'map', label: 'Explore Map', short: 'Map' },
    { id: 'projects', label: 'RERA Projects', short: 'Projects' },
    { id: 'apartments', label: 'My Shortlist', short: 'Shortlist' },
    { id: 'markets', label: 'Micro-Markets', short: 'Areas' },
  ];

  return (
    <div className="min-h-screen md:h-dvh flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="min-h-14 md:h-14 px-4 md:px-6 pt-3 md:pt-0 bg-white border-b border-slate-200 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-8 shrink-0 z-30">
        {/* Zone 1: Single-line wordmark */}
        <button
          type="button"
          onClick={() => setActiveView('map')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          FlatScout
        </button>

        {/* Zone 2: section tabs. Below md they get their own full-width row
            so all three stay visible instead of scrolling behind the CTA. */}
        <nav
          className="order-last md:order-none w-full md:w-auto mt-1 md:mt-0 flex items-center justify-around md:justify-start gap-6"
          aria-label="Primary workspace navigation"
        >
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`relative py-3 md:py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.short}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-teal-700" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => handleOpenAddDrawer()}
            className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add to Shortlist
          </button>
        </div>
      </header>

      {/* Secondary Workspace Context & Account Strip */}
      <div className="px-6 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 shrink-0">
        <div className="flex items-center gap-2 tabular-nums">
          <span className="font-medium text-slate-800">Bengaluru Metro</span>
          <span aria-hidden="true">·</span>
          <span>{markets.length} Micro-Markets</span>
          <span aria-hidden="true">·</span>
          {user && (
            <>
              <span>{projects.length} RERA Projects</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{apartments.length} Shortlisted</span>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <span className="text-slate-700 truncate max-w-[200px]">{user.email}</span>
              <span aria-hidden="true" className="text-slate-300">
                /
              </span>
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </>
          ) : !isSupabaseConfigured ? (
            <span className="text-slate-500">Preview mode: sign-in isn't configured here</span>
          ) : linkSentTo ? (
            <span className="text-slate-700">
              Check <span className="font-medium">{linkSentTo}</span> for your sign-in link
              <button
                type="button"
                onClick={() => setLinkSentTo(null)}
                className="ml-2 font-medium text-teal-800 underline"
              >
                Use another email
              </button>
            </span>
          ) : (
            <form onSubmit={handleSignIn} className="flex items-center gap-2">
              <label htmlFor="signin-email" className="sr-only">
                Email
              </label>
              <input
                id="signin-email"
                type="email"
                required
                autoComplete="email"
                value={signInEmail}
                onChange={(e) => setSignInEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-7 w-48 px-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:text-teal-950 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{authBusy ? 'Sending...' : 'Email me a sign-in link'}</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Inline Error Banner (if any auth/sync error occurs) */}
      {bannerError && (
        <div className="px-6 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-4 text-xs text-rose-800">
          <span className="truncate">{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Workspace Viewport */}
      <main className="flex-1 flex flex-col min-h-0">
        {activeView === 'map' && (
          <div className="flex-1 flex flex-col md:flex-row md:min-h-0">
            <BengaluruMap
              apartments={apartments}
              projects={projects}
              projectFocus={projectFocus}
              onTrackProject={handleTrackProject}
              groundedPins={groundedPins}
              groundedSourceLabel={groundedSourceLabel}
              weights={weights}
              layerMode={layerMode}
              onLayerModeChange={setLayerMode}
              selectedMarketId={selectedMarketId}
              selectedApartmentId={selectedApartmentId}
              onSelectMarket={handleSelectMarket}
              onSelectApartment={handleSelectApartment}
              isPickingLocation={isPickingLocation}
              pickedCoords={pickedCoords}
              onPickLocation={handlePickLocation}
              onCancelPickLocation={handleCancelPickLocation}
            />
            <InspectorPanel
              projects={projects}
              onFocusProject={handleFocusProject}
              selectedMarket={selectedMarket}
              selectedApartment={selectedApartment}
              apartments={apartments}
              weights={weights}
              onChangeWeights={setWeights}
              onSaveWeights={handleSaveWeights}
              weightsDirty={weightsDirty}
              marketNotes={marketNotes}
              onSaveMarketNote={handleSaveMarketNote}
              onSelectMarket={handleSelectMarket}
              onSelectApartment={handleSelectApartment}
              onQuickUpdateApartment={handleQuickUpdateApartment}
              onEditApartment={handleOpenEditDrawer}
              onDeleteApartment={handleDeleteApartment}
              onOpenAddForMarket={(mId) => handleOpenAddDrawer(mId)}
              onGroundedPinsChange={handleGroundedPinsChange}
              isSignedIn={Boolean(user)}
            />
          </div>
        )}

        {activeView === 'projects' && (
          <div className="flex-1 overflow-y-auto">
            <ProjectsView
              projects={projects}
              isSignedIn={Boolean(user)}
              onShowOnMap={handleFocusProject}
              onShortlist={handleTrackProject}
            />
          </div>
        )}

        {activeView === 'apartments' && (
          <div className="flex-1 overflow-y-auto">
            <ApartmentsTableView
              apartments={apartments}
              weights={weights}
              loading={loadingApartments}
              onInspectOnMap={(aptId) => {
                handleSelectApartment(aptId);
                setActiveView('map');
              }}
              onEditApartment={handleOpenEditDrawer}
              onOpenAdd={() => handleOpenAddDrawer()}
              onSeedStarter={handleSeedStarter}
              canSeedStarter={Boolean(user)}
            />
          </div>
        )}

        {activeView === 'markets' && (
          <div className="flex-1 overflow-y-auto">
            <MicroMarketsView
              apartments={apartments}
              weights={weights}
              onChangeWeights={setWeights}
              onSaveWeights={handleSaveWeights}
              weightsDirty={weightsDirty}
              isSignedIn={Boolean(user)}
              marketNotes={marketNotes}
              onOpenMarketOnMap={(mId) => {
                handleSelectMarket(mId);
                setActiveView('map');
              }}
            />
          </div>
        )}
      </main>

      {/* Slide-Over Add/Edit Apartment Drawer */}
      <ApartmentDrawer
        open={drawerOpen}
        session={drawerSession}
        editingApartment={editingApartment}
        prefill={drawerPrefill}
        initialMarketId={drawerInitialMarketId}
        pickedCoords={pickedCoords}
        onStartPickOnMap={handleStartPickOnMap}
        onClose={() => {
          setDrawerOpen(false);
          setEditingApartment(null);
        }}
        onSubmit={handleSubmitApartment}
      />
    </div>
  );
}
