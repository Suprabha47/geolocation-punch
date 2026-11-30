'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Crosshair,
  Download,
  ListChecks,
  LogIn,
  LogOut,
  MapPin,
  Maximize2,
  Menu,
  Navigation,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  AttendanceRecord,
  LocationSource,
  PunchAction,
  STORAGE_KEYS,
  createSeedRecords,
  exportAttendanceCsv,
  formatDateTimeFull,
  formatTimeShort,
} from '@/lib/attendance';
import {
  Coordinates,
  OfficeSite,
  PRESET_SITES,
  formatCoords,
  formatDistance,
  haversineDistanceMeters,
  offsetCoordinatesMeters,
  reverseGeocode,
} from '@/lib/geo';
import type { MapTileStyle } from './GeofenceMap';

const GeofenceMap = dynamic(() => import('./GeofenceMap'), {
  ssr: false,
  loading: () => (
    <div
      className="map-stage"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#5d5f60',
        fontSize: '13px',
      }}
    >
      Loading interactive map…
    </div>
  ),
});

type NavView = 'overview' | 'log' | 'settings';
type LogFilter = 'All' | 'Approved' | 'Blocked';

interface GpsReading extends Coordinates {
  accuracy: number;
}

function getBrowserPosition(): Promise<GpsReading> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(
            new Error(
              'Location permission denied. Allow browser location access or use Simulate Remote.'
            )
          );
        } else if (err.code === 2) {
          reject(new Error('GPS signal unavailable on this device.'));
        } else if (err.code === 3) {
          reject(new Error('Location request timed out. Try again.'));
        } else {
          reject(new Error('Unable to read GPS coordinates.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
}

function PerimeterLogo() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="#1b6c80"
        strokeWidth="1.75"
        strokeDasharray="3.5 2.5"
      />
      <circle cx="12" cy="12" r="4" fill="#1b6c80" />
    </svg>
  );
}

export default function PerimeterApp() {
  const [hydrated, setHydrated] = useState(false);
  const [activeView, setActiveView] = useState<NavView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [office, setOffice] = useState<OfficeSite>(PRESET_SITES[0]);
  const [employeeName, setEmployeeName] = useState('Ananya Rao');
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

  const [employeeCoords, setEmployeeCoords] = useState<Coordinates | null>(null);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(
    null
  );
  const [isLiveWatching, setIsLiveWatching] = useState(false);
  const [locationSource, setLocationSource] =
    useState<LocationSource>('Live GPS');
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const [lastPunchFeedback, setLastPunchFeedback] = useState<{
    status: 'Approved' | 'Blocked';
    action: PunchAction;
    message: string;
    timestamp: string;
  } | null>(null);

  const [tileStyle, setTileStyle] = useState<MapTileStyle>('osm');
  const [fitTrigger, setFitTrigger] = useState(0);
  const [logFilter, setLogFilter] = useState<LogFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Settings form draft
  const [siteNameDraft, setSiteNameDraft] = useState(PRESET_SITES[0].name);
  const [siteLatDraft, setSiteLatDraft] = useState(
    String(PRESET_SITES[0].lat)
  );
  const [siteLngDraft, setSiteLngDraft] = useState(
    String(PRESET_SITES[0].lng)
  );
  const [siteRadiusDraft, setSiteRadiusDraft] = useState(
    String(PRESET_SITES[0].radiusMeters)
  );
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const geocodeAbortRef = useRef<AbortController | null>(null);

  const runReverseGeocode = useCallback(async (coords: Coordinates) => {
    if (geocodeAbortRef.current) {
      geocodeAbortRef.current.abort();
    }
    const controller = new AbortController();
    geocodeAbortRef.current = controller;
    setIsGeocoding(true);
    try {
      const addr = await reverseGeocode(
        coords.lat,
        coords.lng,
        controller.signal
      );
      if (!controller.signal.aborted) {
        setResolvedAddress(addr);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsGeocoding(false);
      }
    }
  }, []);

  // Load persisted data from localStorage
  useEffect(() => {
    try {
      const savedSite = localStorage.getItem(STORAGE_KEYS.site);
      if (savedSite) {
        const parsed = JSON.parse(savedSite) as OfficeSite;
        if (parsed && typeof parsed.lat === 'number') {
          setOffice(parsed);
          setSiteNameDraft(parsed.name);
          setSiteLatDraft(String(parsed.lat));
          setSiteLngDraft(String(parsed.lng));
          setSiteRadiusDraft(String(parsed.radiusMeters));
        }
      }

      const savedEmployee = localStorage.getItem(STORAGE_KEYS.employee);
      if (savedEmployee) {
        setEmployeeName(savedEmployee);
      }

      const savedLogs = localStorage.getItem(STORAGE_KEYS.logs);
      if (savedLogs !== null) {
        setRecords(JSON.parse(savedLogs) as AttendanceRecord[]);
      } else {
        const seed = createSeedRecords();
        setRecords(seed);
        localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(seed));
      }
    } catch {
      setRecords(createSeedRecords());
    }
    setHydrated(true);
  }, []);

  // Save changes to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.site, JSON.stringify(office));
    } catch {
      // ignore storage quota issues
    }
  }, [office, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(records));
    } catch {
      // ignore
    }
  }, [records, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.employee, employeeName);
    } catch {
      // ignore
    }
  }, [employeeName, hydrated]);

  // If browser geolocation permission is already granted, read position on load
  useEffect(() => {
    if (!hydrated || typeof navigator === 'undefined' || !navigator.permissions) {
      return;
    }
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (status.state === 'granted') {
          setIsLocating(true);
          getBrowserPosition()
            .then((reading) => {
              setEmployeeCoords({ lat: reading.lat, lng: reading.lng });
              setGpsAccuracyMeters(reading.accuracy);
              setLocationSource('Live GPS');
              setLastUpdated(new Date().toISOString());
              setGpsError(null);
              void runReverseGeocode(reading);
            })
            .catch(() => {
              // ignore silent auto-locate errors
            })
            .finally(() => setIsLocating(false));
        }
      })
      .catch(() => {
        // ignore unsupported permissions API
      });
  }, [hydrated, runReverseGeocode]);

  // Continuous live GPS watch when enabled
  const lastWatchGeoRef = useRef<Coordinates | null>(null);
  useEffect(() => {
    if (
      !isLiveWatching ||
      typeof navigator === 'undefined' ||
      !navigator.geolocation
    ) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const next: Coordinates = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setEmployeeCoords(next);
        setGpsAccuracyMeters(Math.round(pos.coords.accuracy));
        setLocationSource('Live GPS');
        setLastUpdated(new Date().toISOString());
        setGpsError(null);

        const prevGeo = lastWatchGeoRef.current;
        if (!prevGeo || haversineDistanceMeters(prevGeo, next) >= 25) {
          lastWatchGeoRef.current = next;
          void runReverseGeocode(next);
        }
      },
      (err) => {
        setGpsError(err.message || 'Live GPS tracking interrupted.');
        setIsLiveWatching(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 2000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isLiveWatching, runReverseGeocode]);

  // Keep settings draft synced when office updates via demo button
  useEffect(() => {
    setSiteNameDraft(office.name);
    setSiteLatDraft(String(office.lat));
    setSiteLngDraft(String(office.lng));
    setSiteRadiusDraft(String(office.radiusMeters));
  }, [office]);

  // Derived geofence math
  const distanceMeters = useMemo(() => {
    if (!employeeCoords) return null;
    return haversineDistanceMeters(employeeCoords, office);
  }, [employeeCoords, office]);

  const isInside = useMemo(() => {
    if (distanceMeters === null) return null;
    return distanceMeters <= office.radiusMeters;
  }, [distanceMeters, office.radiusMeters]);

  const counts = useMemo(() => {
    let approved = 0;
    let blocked = 0;
    for (const r of records) {
      if (r.status === 'Approved') approved += 1;
      else blocked += 1;
    }
    return { total: records.length, approved, blocked };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (logFilter !== 'All' && r.status !== logFilter) return false;
      if (!q) return true;
      return (
        r.employeeName.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q) ||
        r.siteName.toLowerCase().includes(q) ||
        r.action.toLowerCase().includes(q)
      );
    });
  }, [records, logFilter, searchQuery]);

  // Locate live GPS
  const handleLocateMe = useCallback(async () => {
    setIsLocating(true);
    setGpsError(null);
    setLastPunchFeedback(null);
    try {
      const reading = await getBrowserPosition();
      const coords = { lat: reading.lat, lng: reading.lng };
      setEmployeeCoords(coords);
      setGpsAccuracyMeters(reading.accuracy);
      setLocationSource('Live GPS');
      setLastUpdated(new Date().toISOString());
      setFitTrigger((n) => n + 1);
      await runReverseGeocode(coords);
      return coords;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to read GPS location.';
      setGpsError(msg);
      return null;
    } finally {
      setIsLocating(false);
    }
  }, [runReverseGeocode]);

  // Primary Check In / Check Out flow
  const handlePunch = useCallback(
    async (action: PunchAction) => {
      setGpsError(null);
      setIsLocating(true);

      let activeCoords = employeeCoords;
      let activeSource: LocationSource = locationSource;
      let activeAddress = resolvedAddress;

      try {
        if (locationSource !== 'Simulated Remote' || !activeCoords) {
          const reading = await getBrowserPosition();
          activeCoords = { lat: reading.lat, lng: reading.lng };
          activeSource = 'Live GPS';
          setEmployeeCoords(activeCoords);
          setGpsAccuracyMeters(reading.accuracy);
          setLocationSource('Live GPS');
          setLastUpdated(new Date().toISOString());
          setFitTrigger((n) => n + 1);
        }

        if (!activeCoords) return;

        // Ensure readable street/locality address is resolved
        setIsGeocoding(true);
        const freshAddress = await reverseGeocode(
          activeCoords.lat,
          activeCoords.lng
        );
        activeAddress = freshAddress;
        setResolvedAddress(freshAddress);
        setIsGeocoding(false);

        const dist = haversineDistanceMeters(activeCoords, office);
        const approved = dist <= office.radiusMeters;
        const status = approved ? 'Approved' : 'Blocked';
        const nowIso = new Date().toISOString();

        const newRecord: AttendanceRecord = {
          id: `att-${Date.now()}`,
          timestamp: nowIso,
          employeeName: employeeName.trim() || 'Employee',
          siteName: office.name,
          action,
          status,
          distanceMeters: dist,
          radiusMeters: office.radiusMeters,
          address: activeAddress,
          lat: activeCoords.lat,
          lng: activeCoords.lng,
          source: activeSource,
        };

        setRecords((prev) => [newRecord, ...prev]);

        if (approved) {
          setLastPunchFeedback({
            status: 'Approved',
            action,
            timestamp: nowIso,
            message: `${action} approved at ${formatDistance(
              dist
            )} from ${office.name} (within ${office.radiusMeters} m geofence).`,
          });
        } else {
          setLastPunchFeedback({
            status: 'Blocked',
            action,
            timestamp: nowIso,
            message: `${action} blocked — ${formatDistance(
              dist
            )} away from ${office.name}. Must be within ${
              office.radiusMeters
            } m.`,
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to complete punch.';
        setGpsError(msg);
      } finally {
        setIsLocating(false);
        setIsGeocoding(false);
      }
    },
    [employeeCoords, employeeName, locationSource, office, resolvedAddress]
  );

  // Demo button 1: Set Office Here (tests approved check-in from desk)
  const handleSetOfficeHere = useCallback(async () => {
    setGpsError(null);
    setLastPunchFeedback(null);
    setIsLocating(true);
    setIsGeocoding(true);
    try {
      const reading = await getBrowserPosition();
      const coords = { lat: reading.lat, lng: reading.lng };
      const addr = await reverseGeocode(coords.lat, coords.lng);
      setResolvedAddress(addr);

      const isPresetName = PRESET_SITES.some((p) => p.name === office.name);
      const localLabel =
        addr && !addr.includes('(coordinates)')
          ? `${addr.split(',').slice(0, 2).join(',').trim()} Office`
          : 'My Office Location';

      setOffice((prev) => ({
        ...prev,
        name: isPresetName ? localLabel : prev.name,
        lat: coords.lat,
        lng: coords.lng,
      }));
      setEmployeeCoords(coords);
      setGpsAccuracyMeters(reading.accuracy);
      setLocationSource('Live GPS');
      setLastUpdated(new Date().toISOString());
      setFitTrigger((n) => n + 1);
      setSettingsSavedMsg(
        `Office moved to your current GPS (${formatCoords(coords)}).`
      );
      setTimeout(() => setSettingsSavedMsg(null), 4000);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not read GPS to set office location.';
      setGpsError(msg);
    } finally {
      setIsLocating(false);
      setIsGeocoding(false);
    }
  }, [office.name]);

  // Demo button 2: Simulate Remote Location (~1 km outside perimeter)
  const handleSimulateRemote = useCallback(async () => {
    setIsLiveWatching(false);
    setGpsError(null);
    setLastPunchFeedback(null);
    const remoteCoords = offsetCoordinatesMeters(office, 750, 661);
    setEmployeeCoords(remoteCoords);
    setGpsAccuracyMeters(null);
    setLocationSource('Simulated Remote');
    setLastUpdated(new Date().toISOString());
    setFitTrigger((n) => n + 1);
    await runReverseGeocode(remoteCoords);
  }, [office, runReverseGeocode]);

  const handleRadiusChange = (radiusMeters: number) => {
    setOffice((prev) => ({ ...prev, radiusMeters }));
  };

  const handleClearLog = () => {
    setRecords([]);
    setLastPunchFeedback(null);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(siteLatDraft);
    const lng = Number(siteLngDraft);
    const rad = Number(siteRadiusDraft);
    if (
      !siteNameDraft.trim() ||
      Number.isNaN(lat) ||
      Number.isNaN(lng) ||
      Number.isNaN(rad) ||
      rad < 25 ||
      rad > 5000
    ) {
      setSettingsSavedMsg(
        'Enter valid coordinates and a radius between 25 m and 5,000 m.'
      );
      return;
    }

    setOffice({
      id: office.id,
      name: siteNameDraft.trim(),
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      radiusMeters: Math.round(rad),
    });
    setSettingsSavedMsg('Site geofence updated.');
    setTimeout(() => setSettingsSavedMsg(null), 3000);
  };

  // Proximity meter ratio (capped visually so threshold line sits at 50% of bar)
  const meterDisplay = useMemo(() => {
    if (distanceMeters === null) {
      return { fillPct: 0, thresholdPct: 50, fillColor: '#1b6c80' };
    }
    const maxScale = office.radiusMeters * 2;
    const fillPct = Math.min(100, Math.round((distanceMeters / maxScale) * 100));
    const fillColor =
      distanceMeters <= office.radiusMeters ? '#1e7b4f' : '#c4242a';
    return { fillPct, thresholdPct: 50, fillColor };
  }, [distanceMeters, office.radiusMeters]);

  const overviewRows = filteredRecords.slice(0, 6);

  return (
    <div className="app-shell">
      {/* Top Bar (48px, #f9fbfc chrome, no rule) */}
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="menu-toggle"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
          <a
            href="#top"
            className="brand-link"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('overview');
            }}
          >
            <PerimeterLogo />
            <span>Perimeter</span>
          </a>
          <span className="topbar-divider" aria-hidden="true" />
          <span className="topbar-scope">
            <MapPin size={14} />
            <span>
              {office.name} · {office.radiusMeters} m radius
            </span>
          </span>
        </div>

        <div className="topbar-right">
          {locationSource === 'Simulated Remote' ? (
            <span className="pill pill-warning">Simulated 1 km remote</span>
          ) : employeeCoords ? (
            <span
              className={`pill ${
                isInside ? 'pill-positive' : 'pill-negative'
              }`}
            >
              {isInside ? 'Inside geofence' : 'Outside geofence'}
            </span>
          ) : (
            <span className="pill pill-neutral">GPS idle</span>
          )}
        </div>
      </header>

      {/* Mobile backdrop */}
      <div
        className={`mobile-backdrop ${mobileMenuOpen ? 'open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar (228px, #f9fbfc chrome) */}
      <aside
        className={`sidebar ${mobileMenuOpen ? 'open' : ''}`}
        aria-label="Primary navigation"
      >
        <div>
          <div className="nav-group-label">Attendance</div>
          <nav className="nav-list">
            <button
              type="button"
              className={`nav-item ${
                activeView === 'overview' ? 'active' : ''
              }`}
              onClick={() => {
                setActiveView('overview');
                setMobileMenuOpen(false);
              }}
            >
              <span className="nav-item-main">
                <Compass size={16} strokeWidth={1.6} />
                <span>Check-In &amp; Map</span>
              </span>
            </button>

            <button
              type="button"
              className={`nav-item ${activeView === 'log' ? 'active' : ''}`}
              onClick={() => {
                setActiveView('log');
                setMobileMenuOpen(false);
              }}
            >
              <span className="nav-item-main">
                <ListChecks size={16} strokeWidth={1.6} />
                <span>Attendance Log</span>
              </span>
              <span className="nav-count">{counts.total}</span>
            </button>

            <button
              type="button"
              className={`nav-item ${
                activeView === 'settings' ? 'active' : ''
              }`}
              onClick={() => {
                setActiveView('settings');
                setMobileMenuOpen(false);
              }}
            >
              <span className="nav-item-main">
                <Settings size={16} strokeWidth={1.6} />
                <span>Site &amp; Geofence</span>
              </span>
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-footer-title">Active perimeter</div>
          <div className="sidebar-footer-meta">
            {office.name}
            <br />
            <span className="mono">{formatCoords(office)}</span>
            <br />
            Max distance: <strong className="num">{office.radiusMeters} m</strong>
          </div>
        </div>
      </aside>

      {/* Main White Sheet */}
      <main className="sheet-wrap">
        <div className="sheet">
          {activeView === 'overview' && (
            <>
              {/* Title Row */}
              <div className="page-header">
                <div>
                  <h1 className="page-title">Live Check-In &amp; Geofence</h1>
                  <p className="page-subtitle">
                    Employees can punch in or out only inside the{' '}
                    <span className="num">{office.radiusMeters} m</span> boundary
                    around {office.name}.
                  </p>
                </div>

                <div className="header-actions">
                  {lastUpdated && (
                    <span className="card-meta num">
                      GPS {formatTimeShort(lastUpdated)}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`btn ${isLiveWatching ? 'btn-accent' : ''}`}
                    onClick={() => setIsLiveWatching((v) => !v)}
                    aria-pressed={isLiveWatching}
                    title="Continuously stream browser GPS updates via watchPosition"
                  >
                    <Navigation size={14} />
                    <span>{isLiveWatching ? 'Live GPS: On' : 'Live GPS'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={handleLocateMe}
                    disabled={isLocating}
                  >
                    <Crosshair size={14} />
                    <span>{isLocating ? 'Locating…' : 'Locate Me'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => exportAttendanceCsv(records)}
                    disabled={records.length === 0}
                  >
                    <Download size={14} />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* Divided KPI Strip */}
              <section
                className="kpi-strip"
                aria-label="Current geofence status"
              >
                <div className="kpi-cell">
                  <span className="kpi-label">Perimeter status</span>
                  <span
                    className={`kpi-value ${
                      isInside === null
                        ? ''
                        : isInside
                        ? 'positive'
                        : 'negative'
                    }`}
                  >
                    {isInside === null
                      ? 'Awaiting GPS'
                      : isInside
                      ? 'Inside zone'
                      : 'Outside zone'}
                  </span>
                  <span className="kpi-sub">
                    {isInside === null
                      ? 'Press Locate Me or Check In'
                      : isInside
                      ? 'Punch in & out permitted'
                      : 'Punches blocked until inside'}
                  </span>
                </div>

                <div className="kpi-cell">
                  <span className="kpi-label">Distance to site</span>
                  <span className="kpi-value">
                    {distanceMeters !== null
                      ? formatDistance(distanceMeters)
                      : '—'}
                  </span>
                  <span className="kpi-sub">
                    {locationSource === 'Simulated Remote'
                      ? 'Simulated remote offset'
                      : 'Haversine great-circle'}
                  </span>
                </div>

                <div className="kpi-cell">
                  <span className="kpi-label">Allowed radius</span>
                  <span className="kpi-value">{office.radiusMeters} m</span>
                  <span className="kpi-sub">{office.name}</span>
                </div>

                <div className="kpi-cell">
                  <span className="kpi-label">Attendance punches</span>
                  <span className="kpi-value">{counts.total}</span>
                  <span className="kpi-sub num">
                    {counts.approved} approved · {counts.blocked} blocked
                  </span>
                </div>
              </section>

              {/* Split Layout: Map on Left, Check-In Control Panel + Log Table on Right */}
              <div className="split-grid">
                {/* Left: Interactive Leaflet Map */}
                <section className="card" aria-label="Interactive geofence map">
                  <div className="card-header">
                    <div className="card-title-group">
                      <h2 className="card-title">Geofence Boundary Map</h2>
                      <span className="card-meta mono">
                        Site: {formatCoords(office)} · r = {office.radiusMeters} m
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div
                        className="segmented"
                        role="group"
                        aria-label="Map tile theme"
                      >
                        <button
                          type="button"
                          className={`seg-btn ${
                            tileStyle === 'osm' ? 'active' : ''
                          }`}
                          onClick={() => setTileStyle('osm')}
                        >
                          Street
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${
                            tileStyle === 'light' ? 'active' : ''
                          }`}
                          onClick={() => setTileStyle('light')}
                        >
                          Light
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${
                            tileStyle === 'dark' ? 'active' : ''
                          }`}
                          onClick={() => setTileStyle('dark')}
                        >
                          Dark
                        </button>
                      </div>

                      <button
                        type="button"
                        className="btn"
                        onClick={() => setFitTrigger((n) => n + 1)}
                        title="Fit map to geofence and employee pin"
                      >
                        <Maximize2 size={13} />
                        <span>Fit</span>
                      </button>
                    </div>
                  </div>

                  <GeofenceMap
                    office={office}
                    employeeCoords={employeeCoords}
                    distanceMeters={distanceMeters}
                    isInside={isInside}
                    tileStyle={tileStyle}
                    fitTrigger={fitTrigger}
                  />

                  <div className="map-footer-bar">
                    <div className="map-legend">
                      <span className="legend-item">
                        <span
                          className="legend-dot"
                          style={{ background: '#131416', borderRadius: 2 }}
                        />
                        Office pin
                      </span>
                      <span className="legend-item">
                        <span
                          className="legend-dot"
                          style={{ background: '#1e7b4f' }}
                        />
                        Inside ({office.radiusMeters} m)
                      </span>
                      <span className="legend-item">
                        <span
                          className="legend-dot"
                          style={{ background: '#c4242a' }}
                        />
                        Outside radius
                      </span>
                    </div>
                    <span>OpenStreetMap / CARTO · No API key</span>
                  </div>
                </section>

                {/* Right: Control Panel + Attendance Log */}
                <div className="right-stack">
                  {/* Check-In Control Panel */}
                  <section
                    className="card"
                    aria-label="Employee check-in controls"
                  >
                    <div className="card-header">
                      <div className="card-title-group">
                        <h2 className="card-title">Punch Control Panel</h2>
                        <span className="card-meta">
                          Verifies GPS coordinates before logging attendance
                        </span>
                      </div>

                      <select
                        aria-label="Geofence radius presets"
                        className="select"
                        value={office.radiusMeters}
                        onChange={(e) =>
                          handleRadiusChange(Number(e.target.value))
                        }
                      >
                        {![100, 200, 500, 1000, 2000].includes(
                          office.radiusMeters
                        ) && (
                          <option value={office.radiusMeters}>
                            {office.radiusMeters} m (custom)
                          </option>
                        )}
                        <option value={100}>100 m radius</option>
                        <option value={200}>200 m radius</option>
                        <option value={500}>500 m radius</option>
                        <option value={1000}>1,000 m radius</option>
                        <option value={2000}>2,000 m radius</option>
                      </select>
                    </div>

                    <div
                      className="card-body"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '14px',
                      }}
                    >
                      <div className="field-group">
                        <label
                          htmlFor="radius-slider-input"
                          className="field-label"
                        >
                          Live geofence radius
                        </label>
                        <div className="radius-slider-row">
                          <input
                            id="radius-slider-input"
                            type="range"
                            min={50}
                            max={2000}
                            step={25}
                            className="radius-slider"
                            value={Math.min(2000, Math.max(50, office.radiusMeters))}
                            onChange={(e) =>
                              handleRadiusChange(Number(e.target.value))
                            }
                          />
                          <span className="radius-value-badge mono">
                            {office.radiusMeters} m
                          </span>
                        </div>
                      </div>

                      <div className="field-group">
                        <label
                          htmlFor="employee-name-input"
                          className="field-label"
                        >
                          Employee name
                        </label>
                        <input
                          id="employee-name-input"
                          type="text"
                          className="input"
                          value={employeeName}
                          onChange={(e) => setEmployeeName(e.target.value)}
                          placeholder="Enter employee full name"
                        />
                      </div>

                      {/* Signature Proximity Meter + Address Readout */}
                      <div className="proximity-box">
                        <div className="proximity-header">
                          <span className="field-label">
                            Detected location
                          </span>
                          <span className="proximity-coords mono">
                            {employeeCoords
                              ? `${formatCoords(employeeCoords)}${
                                  gpsAccuracyMeters !== null
                                    ? ` · ±${gpsAccuracyMeters} m`
                                    : ''
                                }`
                              : 'No GPS reading yet'}
                          </span>
                        </div>

                        <div className="proximity-address">
                          {isGeocoding
                            ? 'Resolving street / locality address…'
                            : resolvedAddress ||
                              'Click Locate Me or Check In to capture GPS and street address.'}
                        </div>

                        <div
                          className="meter-track"
                          aria-label="Distance vs allowed radius meter"
                        >
                          <div
                            className="meter-fill"
                            style={{
                              width: `${meterDisplay.fillPct}%`,
                              backgroundColor: meterDisplay.fillColor,
                            }}
                          />
                          <div
                            className="meter-threshold"
                            style={{ left: `${meterDisplay.thresholdPct}%` }}
                            title={`Allowed threshold: ${office.radiusMeters} m`}
                          />
                        </div>

                        <div className="meter-labels num">
                          <span>0 m (Office center)</span>
                          <span>Threshold: {office.radiusMeters} m</span>
                          <span>
                            {distanceMeters !== null
                              ? `Current: ${formatDistance(distanceMeters)}`
                              : `${office.radiusMeters * 2} m+`}
                          </span>
                        </div>
                      </div>

                      {/* Errors or Punch Feedback */}
                      {gpsError && (
                        <div className="feedback-banner blocked" role="alert">
                          <AlertCircle
                            size={16}
                            style={{ flexShrink: 0, marginTop: 2 }}
                          />
                          <span>{gpsError}</span>
                        </div>
                      )}

                      {lastPunchFeedback && (
                        <div
                          className={`feedback-banner ${
                            lastPunchFeedback.status === 'Approved'
                              ? 'approved'
                              : 'blocked'
                          }`}
                          role="status"
                        >
                          {lastPunchFeedback.status === 'Approved' ? (
                            <CheckCircle2
                              size={16}
                              style={{ flexShrink: 0, marginTop: 2 }}
                            />
                          ) : (
                            <AlertCircle
                              size={16}
                              style={{ flexShrink: 0, marginTop: 2 }}
                            />
                          )}
                          <div>
                            <div>{lastPunchFeedback.message}</div>
                          </div>
                        </div>
                      )}

                      {/* Primary Check In & Check Out Actions */}
                      <div className="control-grid-two">
                        <button
                          type="button"
                          className="btn btn-primary btn-lg"
                          onClick={() => handlePunch('Check In')}
                          disabled={isLocating}
                        >
                          <LogIn size={16} />
                          <span>
                            {isLocating ? 'Checking GPS…' : 'Check In'}
                          </span>
                        </button>

                        <button
                          type="button"
                          className="btn btn-lg"
                          onClick={() => handlePunch('Check Out')}
                          disabled={isLocating}
                        >
                          <LogOut size={16} />
                          <span>Check Out</span>
                        </button>
                      </div>

                      {/* Demo Controls requested in build plan */}
                      <div className="demo-bar">
                        <span className="demo-bar-label">Demo controls</span>
                        <div className="demo-actions">
                          <button
                            type="button"
                            className="btn"
                            onClick={handleSetOfficeHere}
                            disabled={isLocating}
                            title="Move the office pin to your current GPS desk coordinates"
                          >
                            <MapPin size={13} />
                            <span>Set Office Here</span>
                          </button>

                          <button
                            type="button"
                            className="btn"
                            onClick={handleSimulateRemote}
                            title="Shift employee pin 1 km outside the geofence to test a blocked punch"
                          >
                            <Navigation size={13} />
                            <span>Simulate Remote Location</span>
                          </button>

                          {locationSource === 'Simulated Remote' && (
                            <button
                              type="button"
                              className="btn btn-accent"
                              onClick={handleLocateMe}
                              disabled={isLocating}
                            >
                              <Crosshair size={13} />
                              <span>Use Live GPS</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Attendance Log Card */}
                  <section className="card" aria-label="Recent attendance log">
                    <div className="card-header">
                      <div className="card-title-group">
                        <h2 className="card-title">Attendance Log</h2>
                        <span className="card-meta num">
                          Showing {overviewRows.length} of {filteredRecords.length}{' '}
                          entries
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <button
                          type="button"
                          className="btn"
                          onClick={() => exportAttendanceCsv(records)}
                          disabled={records.length === 0}
                        >
                          <Download size={13} />
                          <span>CSV</span>
                        </button>
                        {records.length > 0 && (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => setActiveView('log')}
                          >
                            <span>View all</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Filter underline tabs + live search */}
                    <div className="tabs-row">
                      <div className="tabs-list" role="tablist">
                        {(['All', 'Approved', 'Blocked'] as LogFilter[]).map(
                          (tab) => {
                            const tabCount =
                              tab === 'All'
                                ? counts.total
                                : tab === 'Approved'
                                ? counts.approved
                                : counts.blocked;
                            return (
                              <button
                                key={tab}
                                type="button"
                                role="tab"
                                aria-selected={logFilter === tab}
                                className={`tab-btn ${
                                  logFilter === tab ? 'active' : ''
                                }`}
                                onClick={() => setLogFilter(tab)}
                              >
                                <span>{tab}</span>
                                <span className="nav-count">{tabCount}</span>
                              </button>
                            );
                          }
                        )}
                      </div>

                      <input
                        type="search"
                        className="input"
                        style={{ width: '180px', height: '28px' }}
                        placeholder="Filter log live…"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Filter recent attendance log"
                      />
                    </div>

                    {overviewRows.length === 0 ? (
                      <div className="empty-state">
                        No {logFilter === 'All' ? '' : logFilter.toLowerCase()}{' '}
                        punches logged yet. Click Check In to record one.
                      </div>
                    ) : (
                      <div className="table-scroll">
                        <table className="att-table">
                          <thead>
                            <tr>
                              <th>Time</th>
                              <th>Employee</th>
                              <th>Status</th>
                              <th className="num">Distance</th>
                              <th>Address</th>
                            </tr>
                          </thead>
                          <tbody>
                            {overviewRows.map((row) => (
                              <tr key={row.id}>
                                <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                                  <div>{formatTimeShort(row.timestamp)}</div>
                                  <div className="cell-secondary">
                                    {row.action}
                                  </div>
                                </td>
                                <td>
                                  <div className="cell-primary">
                                    {row.employeeName}
                                  </div>
                                  <div className="cell-secondary">
                                    {row.siteName}
                                  </div>
                                </td>
                                <td>
                                  <span
                                    className={`pill ${
                                      row.status === 'Approved'
                                        ? 'pill-positive'
                                        : 'pill-negative'
                                    }`}
                                  >
                                    {row.status}
                                  </span>
                                </td>
                                <td
                                  className="num mono"
                                  style={{ whiteSpace: 'nowrap' }}
                                >
                                  {formatDistance(row.distanceMeters)}
                                </td>
                                <td>
                                  <div
                                    style={{
                                      maxWidth: '210px',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                    title={row.address}
                                  >
                                    {row.address}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </>
          )}

          {/* Full Attendance Log View */}
          {activeView === 'log' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Attendance Audit Log</h1>
                  <p className="page-subtitle">
                    Complete timestamped check-in and blocked attempt history
                    stored locally in this browser.
                  </p>
                </div>

                <div className="header-actions">
                  <button
                    type="button"
                    className="btn btn-danger-outline"
                    onClick={handleClearLog}
                    disabled={records.length === 0}
                  >
                    <Trash2 size={14} />
                    <span>Clear log</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => exportAttendanceCsv(records)}
                    disabled={records.length === 0}
                  >
                    <Download size={14} />
                    <span>Export CSV ({records.length})</span>
                  </button>
                </div>
              </div>

              <div className="card">
                <div
                  className="tabs-row"
                  style={{ paddingTop: '4px', paddingBottom: '4px' }}
                >
                  <div className="tabs-list" role="tablist">
                    {(['All', 'Approved', 'Blocked'] as LogFilter[]).map(
                      (tab) => {
                        const tabCount =
                          tab === 'All'
                            ? counts.total
                            : tab === 'Approved'
                            ? counts.approved
                            : counts.blocked;
                        return (
                          <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={logFilter === tab}
                            className={`tab-btn ${
                              logFilter === tab ? 'active' : ''
                            }`}
                            onClick={() => setLogFilter(tab)}
                          >
                            <span>{tab}</span>
                            <span className="nav-count">{tabCount}</span>
                          </button>
                        );
                      }
                    )}
                  </div>

                  <input
                    type="search"
                    className="input"
                    style={{ width: '250px' }}
                    placeholder="Filter by employee, site, or street…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Filter attendance records"
                  />
                </div>

                {filteredRecords.length === 0 ? (
                  <div className="empty-state">
                    No matching attendance records found.
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="att-table">
                      <thead>
                        <tr>
                          <th>Timestamp</th>
                          <th>Employee</th>
                          <th>Site</th>
                          <th>Action</th>
                          <th>Status</th>
                          <th className="num">Distance</th>
                          <th className="num">Max radius</th>
                          <th>Street / Locality</th>
                          <th>Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRecords.map((row) => (
                          <tr key={row.id}>
                            <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                              {formatDateTimeFull(row.timestamp)}
                            </td>
                            <td className="cell-primary">{row.employeeName}</td>
                            <td>{row.siteName}</td>
                            <td>{row.action}</td>
                            <td>
                              <span
                                className={`pill ${
                                  row.status === 'Approved'
                                    ? 'pill-positive'
                                    : 'pill-negative'
                                }`}
                              >
                                {row.status}
                              </span>
                            </td>
                            <td className="num mono">
                              {formatDistance(row.distanceMeters)}
                            </td>
                            <td className="num mono cell-secondary">
                              {row.radiusMeters} m
                            </td>
                            <td>{row.address}</td>
                            <td className="cell-secondary">{row.source}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Site & Geofence Configuration View */}
          {activeView === 'settings' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Site &amp; Geofence</h1>
                  <p className="page-subtitle">
                    Configure the active office coordinates, allowed radius, or
                    pick a preset work site.
                  </p>
                </div>
              </div>

              <div className="settings-grid">
                <div>
                  <h2 className="card-title">Preset Locations</h2>
                  <p
                    className="page-subtitle"
                    style={{ marginBottom: '12px' }}
                  >
                    Switch between sample sites or snap the geofence to your
                    current desk.
                  </p>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    {PRESET_SITES.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="btn"
                        style={{
                          justifyContent: 'space-between',
                          height: '40px',
                        }}
                        onClick={() => {
                          setOffice(preset);
                          setLastPunchFeedback(null);
                          setSettingsSavedMsg(`Switched site to ${preset.name}.`);
                          setTimeout(() => setSettingsSavedMsg(null), 3000);
                        }}
                      >
                        <span>{preset.name}</span>
                        <span className="cell-secondary num">
                          {preset.radiusMeters} m
                        </span>
                      </button>
                    ))}

                    <button
                      type="button"
                      className="btn btn-accent"
                      style={{ marginTop: '6px', height: '38px' }}
                      onClick={handleSetOfficeHere}
                      disabled={isLocating}
                    >
                      <MapPin size={14} />
                      <span>Set Office to My Current GPS</span>
                    </button>
                  </div>
                </div>

                <form className="settings-panel" onSubmit={handleSaveSettings}>
                  <div className="field-group">
                    <label htmlFor="site-name" className="field-label">
                      Site name
                    </label>
                    <input
                      id="site-name"
                      type="text"
                      className="input"
                      value={siteNameDraft}
                      onChange={(e) => setSiteNameDraft(e.target.value)}
                    />
                  </div>

                  <div className="control-grid-two">
                    <div className="field-group">
                      <label htmlFor="site-lat" className="field-label">
                        Latitude
                      </label>
                      <input
                        id="site-lat"
                        type="text"
                        className="input mono"
                        value={siteLatDraft}
                        onChange={(e) => setSiteLatDraft(e.target.value)}
                      />
                    </div>

                    <div className="field-group">
                      <label htmlFor="site-lng" className="field-label">
                        Longitude
                      </label>
                      <input
                        id="site-lng"
                        type="text"
                        className="input mono"
                        value={siteLngDraft}
                        onChange={(e) => setSiteLngDraft(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="field-group">
                    <label htmlFor="site-radius" className="field-label">
                      Allowed geofence radius (meters)
                    </label>
                    <input
                      id="site-radius"
                      type="number"
                      min={25}
                      max={5000}
                      step={25}
                      className="input num"
                      value={siteRadiusDraft}
                      onChange={(e) => setSiteRadiusDraft(e.target.value)}
                    />
                  </div>

                  {settingsSavedMsg && (
                    <div className="feedback-banner approved" role="status">
                      <CheckCircle2 size={16} />
                      <span>{settingsSavedMsg}</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="btn btn-primary btn-lg">
                      Save Site Geofence
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
