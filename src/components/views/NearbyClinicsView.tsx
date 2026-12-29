import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  MapPin,
  LocateFixed,
  Phone,
  Clock,
  MessageSquare,
  Plus,
  Trash2,
  Pencil,
  X,
  CheckCircle2,
  AlertCircle,
  Navigation,
  Search,
  Camera
} from 'lucide-react';
import {
  NearbyClinic,
  fetchNearbyClinics,
  getCachedClinics,
  upsertNearbyClinic,
  deleteNearbyClinic
} from '../../lib/supabase';
import { ClinicMap, MapPoint } from './ClinicMap';
import { SmartImage } from '../ui/SmartImage';
import { useLang } from '../../lib/i18n';

interface NearbyClinicsViewProps {
  isAdmin?: boolean;
  onOpenAdminChat?: (clinicName: string) => void;
}

const DEFAULT_CLINIC_PHOTO =
  'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=600&q=80';
const NEAREST_COUNT = 3;

const distanceKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`);

type Coords = { lat: number; lng: number; accuracy?: number };

export const NearbyClinicsView: React.FC<NearbyClinicsViewProps> = ({ isAdmin = false, onOpenAdminChat }) => {
  const { t } = useLang();
  const [clinics, setClinics] = useState<NearbyClinic[]>(getCachedClinics);
  const [user, setUser] = useState<Coords | null>(null);
  const [placeName, setPlaceName] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Admin form
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<NearbyClinic | null>(null);
  const [fName, setFName] = useState('');
  const [fAddress, setFAddress] = useState('');
  const [fCity, setFCity] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fHours, setFHours] = useState('');
  const [fPin, setFPin] = useState<{ lat: number; lng: number } | null>(null);
  const [fPhoto, setFPhoto] = useState('');
  const [fPhotoFile, setFPhotoFile] = useState<File | null>(null);
  const [fPreview, setFPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  const flash = (kind: 'ok' | 'error', text: string) => {
    setNotice({ kind, text });
    setTimeout(() => setNotice(null), kind === 'error' ? 6000 : 3000);
  };

  useEffect(() => {
    fetchNearbyClinics().then(setClinics);
  }, []);

  useEffect(() => {
    if (!fPhotoFile) return setFPreview(null);
    const url = URL.createObjectURL(fPhotoFile);
    setFPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [fPhotoFile]);

  // Name of the area the person is in (e.g. "Ntinda, Kampala")
  const lookupPlace = useCallback(async (lat: number, lng: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&lat=${lat}&lon=${lng}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) return;
      const a = (await res.json())?.address || {};
      const area = a.suburb || a.neighbourhood || a.quarter || a.village || a.town || a.road;
      const city = a.city || a.town || a.county || a.state;
      setPlaceName([area, city].filter((x, i, arr) => x && arr.indexOf(x) === i).join(', ') || null);
    } catch {
      /* the map still shows the location */
    }
  }, []);

  const watchRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const lastLookupRef = useRef<{ lat: number; lng: number } | null>(null);
  const [pickingMe, setPickingMe] = useState(false);

  const stopWatching = useCallback(() => {
    if (watchRef.current !== null) navigator.geolocation?.clearWatch(watchRef.current);
    if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
    watchRef.current = null;
    stopTimerRef.current = null;
    setLocating(false);
  }, []);

  const placeLookup = useCallback(
    (lat: number, lng: number) => {
      const last = lastLookupRef.current;
      // Only look the area name up again if the position moved noticeably
      if (last && distanceKm(last.lat, last.lng, lat, lng) < 0.15) return;
      lastLookupRef.current = { lat, lng };
      lookupPlace(lat, lng);
    },
    [lookupPlace]
  );

  // Live position: keep listening the whole time this screen is open, so the blue dot
  // moves as the person moves. Phones give a rough fix first (Wi-Fi / mobile network)
  // and a precise GPS fix a few seconds later.
  const [recenterKey, setRecenterKey] = useState(0);
  const lastFixRef = useRef<{ acc: number; at: number } | null>(null);
  const locate = useCallback(
    (silent = false) => {
      if (!silent) setRecenterKey((k) => k + 1);
      if (!navigator.geolocation) {
        if (!silent) setGeoError(t('nc.locationOff'));
        return;
      }
      setPickingMe(false);
      if (watchRef.current !== null) return; // already following
      setLocating(true);
      setGeoError(null);
      watchRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = pos.coords.accuracy || 9999;
          const now = Date.now();
          const last = lastFixRef.current;
          // Ignore a much rougher reading that arrives right after a precise one
          if (last && acc > last.acc * 3 && acc > 100 && now - last.at < 20000) return;
          lastFixRef.current = { acc, at: now };
          const c = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: acc };
          setUser(c);
          setLocating(false);
          setGeoError(null);
          placeLookup(c.lat, c.lng);
        },
        (err) => {
          // Timeouts just mean "no new reading yet"; keep listening
          if (err.code === err.TIMEOUT) return;
          stopWatching();
          if (!silent || err.code === err.PERMISSION_DENIED) setGeoError(t('nc.locationOff'));
        },
        { enableHighAccuracy: true, timeout: 30000, maximumAge: 5000 }
      );
    },
    [placeLookup, stopWatching, t]
  );

  useEffect(() => {
    locate(true);
    return stopWatching;
  }, [locate, stopWatching]);

  // Let the person correct their spot by tapping the map
  const setMyPlace = useCallback(
    (lat: number, lng: number) => {
      stopWatching();
      setPickingMe(false);
      setUser({ lat, lng });
      lastLookupRef.current = null;
      placeLookup(lat, lng);
    },
    [placeLookup, stopWatching]
  );

  const withDistance = useMemo(() => {
    const list = clinics.map((c) => ({
      ...c,
      distanceKm: user ? distanceKm(user.lat, user.lng, c.latitude, c.longitude) : undefined
    }));
    if (user) list.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
    return list;
  }, [clinics, user]);

  const nearestIds = useMemo(
    () => new Set(user ? withDistance.slice(0, NEAREST_COUNT).map((c) => c.id) : []),
    [withDistance, user]
  );

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return withDistance;
    return withDistance.filter((c) => [c.name, c.address, c.city || ''].some((v) => v.toLowerCase().includes(q)));
  }, [withDistance, search]);

  const points: MapPoint[] = useMemo(
    () =>
      clinics
        .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
        .map((c) => ({ id: c.id, lat: c.latitude, lng: c.longitude, label: c.name, highlight: nearestIds.has(c.id) })),
    [clinics, nearestIds]
  );

  const scrollToClinic = useCallback((id: string) => {
    setFocusId(id);
    cardRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => setFocusId(null), 2000);
  }, []);

  // ── Admin ────────────────────────────────────────────────────────────
  const openForm = (c?: NearbyClinic) => {
    setEditing(c || null);
    setFName(c?.name || '');
    setFAddress(c?.address || '');
    setFCity(c?.city || 'Kampala');
    setFPhone(c?.phone || '+256 ');
    setFHours(c?.operatingHours || '24 hours');
    setFPin(c ? { lat: c.latitude, lng: c.longitude } : user ? { lat: user.lat, lng: user.lng } : null);
    setFPhoto(c?.imageUrl || '');
    setFPhotoFile(null);
    setFormOpen(true);
  };

  const useMyLocationForPin = () => {
    if (user) return setFPin({ lat: user.lat, lng: user.lng });
    navigator.geolocation?.getCurrentPosition(
      (pos) => setFPin({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => flash('error', 'Could not get your location. Tap the map to place the clinic instead.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const saveClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim() || !fAddress.trim()) return flash('error', 'Name and address are needed.');
    if (!fPin) return flash('error', 'Tap the map to place the clinic, or use your location.');
    setSaving(true);
    const { clinic, error } = await upsertNearbyClinic(
      {
        id: editing?.id || `clinic_${Date.now().toString(36)}`,
        name: fName.trim(),
        address: fAddress.trim(),
        city: fCity.trim(),
        latitude: fPin.lat,
        longitude: fPin.lng,
        imageUrl: fPhoto || DEFAULT_CLINIC_PHOTO,
        phone: fPhone.trim(),
        operatingHours: fHours.trim(),
        services: editing?.services || []
      },
      fPhotoFile
    );
    setSaving(false);
    if (error) return flash('error', `Could not save: ${error}`);
    setClinics((prev) => {
      const i = prev.findIndex((c) => c.id === clinic.id);
      return i >= 0 ? prev.map((c) => (c.id === clinic.id ? clinic : c)) : [clinic, ...prev];
    });
    setFormOpen(false);
    flash('ok', editing ? 'Clinic updated' : 'Clinic added');
  };

  const removeClinic = async (c: NearbyClinic) => {
    if (!window.confirm(`Remove ${c.name}?`)) return;
    const error = await deleteNearbyClinic(c.id);
    if (error) return flash('error', `Could not remove: ${error}`);
    setClinics((prev) => prev.filter((x) => x.id !== c.id));
    flash('ok', 'Clinic removed');
  };

  const input =
    'w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/40';

  return (
    <div className="space-y-4 pb-28 text-slate-900">
      {notice && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[1200] px-4 py-2.5 rounded-full text-sm font-semibold flex items-center gap-2 shadow-lg text-white ${
            notice.kind === 'ok' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          {notice.kind === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {notice.text}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{t('nc.title')}</h1>
        {isAdmin && (
          <button
            onClick={() => openForm()}
            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add clinic
          </button>
        )}
      </div>

      {/* Map: you + WonaHealth clinics */}
      <div className="relative">
        <ClinicMap
          user={user}
          points={points}
          onPointClick={scrollToClinic}
          onPick={pickingMe ? setMyPlace : undefined}
          recenterKey={recenterKey}
          className="w-full h-64 sm:h-80 rounded-2xl overflow-hidden border border-slate-200 z-0"
        />
        <button
          onClick={() => locate()}
          className="absolute bottom-3 right-3 z-[500] w-11 h-11 rounded-full bg-white shadow-md border border-slate-200 flex items-center justify-center text-blue-600"
          title={t('nc.showLocation')}
        >
          <LocateFixed className={`w-5 h-5 ${locating ? 'animate-pulse' : ''}`} />
        </button>
      </div>

      {/* Where you are */}
      {pickingMe ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-800">
          <span>{t('nc.tapMap')}</span>
          <button onClick={() => setPickingMe(false)} className="font-semibold">
            {t('common.cancel')}
          </button>
        </div>
      ) : user ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm">
            <span className="w-3 h-3 rounded-full bg-blue-600 ring-4 ring-blue-100 shrink-0" />
            <span className="text-slate-700 flex-1 min-w-0">
              {t('nc.youAreIn')} <span className="font-semibold text-slate-900">{placeName || t('nc.yourArea')}</span>
              {user.accuracy !== undefined && (
                <span className="text-slate-500">
                  {' '}
                  · ±{user.accuracy < 1000 ? `${Math.round(user.accuracy)} m` : `${(user.accuracy / 1000).toFixed(1)} km`}
                </span>
              )}
            </span>
          </div>
          {locating && <p className="text-xs text-slate-500">{t('nc.improving')}</p>}
          {!locating && user.accuracy !== undefined && user.accuracy > 150 && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">{t('nc.rough')}</p>
          )}
          <button onClick={() => setPickingMe(true)} className="text-xs font-semibold text-blue-600">
            {t('nc.notRight')}
          </button>
        </div>
      ) : (
        <button
          onClick={() => locate()}
          disabled={locating}
          className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-2"
        >
          <LocateFixed className="w-5 h-5" />
          {locating ? t('nc.finding') : t('nc.showLocation')}
        </button>
      )}
      {geoError && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{geoError}</p>
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('nc.search')}
          className="w-full bg-slate-100 rounded-xl pl-10 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
        />
        {search && (
          <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <h2 className="font-semibold">{user ? t('nc.closest') : t('nc.all')}</h2>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">{t('nc.none')}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {shown.map((c) => {
            const nearest = nearestIds.has(c.id);
            const directions = user
              ? `https://www.google.com/maps/dir/?api=1&origin=${user.lat},${user.lng}&destination=${c.latitude},${c.longitude}`
              : `https://www.google.com/maps/dir/?api=1&destination=${c.latitude},${c.longitude}`;
            return (
              <div
                key={c.id}
                ref={(el) => {
                  cardRefs.current[c.id] = el;
                }}
                className={`rounded-2xl border overflow-hidden bg-white transition-shadow ${
                  focusId === c.id ? 'border-teal-500 shadow-lg' : 'border-emerald-500/60'
                }`}
              >
                <div className="relative">
                  <SmartImage
                    src={c.imageUrl || DEFAULT_CLINIC_PHOTO}
                    alt={c.name}
                    loading="lazy"
                    wrapperClassName="w-full aspect-[16/9]"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                    {c.distanceKm !== undefined && (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-white/95 text-slate-800 shadow-sm flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-teal-600" />
                        {fmtKm(c.distanceKm)}
                      </span>
                    )}
                    {nearest && (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-rose-600 text-white shadow-sm">{t('nc.nearYou')}</span>
                    )}
                  </div>
                  {isAdmin && (
                    <div className="absolute top-2.5 right-2.5 flex gap-1.5">
                      <button onClick={() => openForm(c)} className="p-2 rounded-full bg-white/95 text-slate-700 shadow-sm" title={t('mr.edit')}>
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => removeClinic(c)} className="p-2 rounded-full bg-white/95 text-rose-600 shadow-sm" title={t('common.delete')}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-2">
                  <h3 className="font-bold leading-snug">{c.name}</h3>
                  <p className="text-sm text-slate-600 flex items-start gap-1.5">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    {[c.address, c.city].filter(Boolean).join(', ')}
                  </p>
                  {c.operatingHours && (
                    <p className="text-sm text-slate-600 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-slate-400" />
                      {c.operatingHours}
                    </p>
                  )}
                  <div className="grid grid-cols-3 gap-2 pt-2">
                    <a
                      href={directions}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold flex items-center justify-center gap-1"
                    >
                      <Navigation className="w-4 h-4" />
                      {t('nc.go')}
                    </a>
                    {c.phone ? (
                      <a
                        href={`tel:${c.phone.replace(/\s+/g, '')}`}
                        className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold flex items-center justify-center gap-1"
                      >
                        <Phone className="w-4 h-4" />
                        {t('nc.call')}
                      </a>
                    ) : (
                      <span />
                    )}
                    <button
                      onClick={() => onOpenAdminChat?.(c.name)}
                      className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold flex items-center justify-center gap-1"
                    >
                      <MessageSquare className="w-4 h-4" />
                      {t('act.text')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Admin: add / edit clinic */}
      {formOpen && (
        <div
          className="fixed inset-0 z-[1100] bg-slate-900/40 flex items-end sm:items-center justify-center"
          onClick={() => !saving && setFormOpen(false)}
        >
          <form
            onSubmit={saveClinic}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[94vh] overflow-y-auto p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">{editing ? 'Edit clinic' : 'Add clinic'}</h3>
              <button type="button" onClick={() => setFormOpen(false)} className="p-1.5 rounded-full hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => photoInput.current?.click()}
              className="relative w-full aspect-[16/7] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200"
            >
              {(fPreview || fPhoto) && (
                <img src={fPreview || fPhoto} alt="" className="absolute inset-0 w-full h-full object-cover" />
              )}
              <span className="absolute inset-0 bg-black/30 flex items-center justify-center gap-2 text-white font-semibold text-sm">
                <Camera className="w-5 h-5" />
                {fPreview || fPhoto ? 'Change photo' : 'Add photo'}
              </span>
            </button>
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f && f.size > 8 * 1024 * 1024) return flash('error', 'Photo is too big (max 8 MB).');
                if (f) setFPhotoFile(f);
              }}
            />

            <input value={fName} onChange={(e) => setFName(e.target.value)} placeholder={t('nc.fName')} className={input} required />
            <input value={fAddress} onChange={(e) => setFAddress(e.target.value)} placeholder={t('nc.fAddress')} className={input} required />
            <div className="grid grid-cols-2 gap-2">
              <input value={fCity} onChange={(e) => setFCity(e.target.value)} placeholder={t('nc.fTown')} className={input} />
              <input value={fHours} onChange={(e) => setFHours(e.target.value)} placeholder={t('nc.fHours')} className={input} />
            </div>
            <input value={fPhone} onChange={(e) => setFPhone(e.target.value)} placeholder={t('mr.phone')} type="tel" className={input} />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Location {fPin ? '' : '(tap the map)'}</span>
                <button type="button" onClick={useMyLocationForPin} className="text-sm font-semibold text-blue-600 flex items-center gap-1">
                  <LocateFixed className="w-4 h-4" />
                  Use my location
                </button>
              </div>
              <ClinicMap
                user={null}
                points={[]}
                picked={fPin}
                onPick={(lat, lng) => setFPin({ lat, lng })}
                className="w-full h-56 rounded-2xl overflow-hidden border border-slate-200 z-0"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold"
            >
              {saving ? 'Saving…' : editing ? 'Save' : 'Add clinic'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
