import React, { useState, useEffect, useMemo } from 'react';
import { SmartImage } from '../ui/SmartImage';
import { fetchHomeContent, getCachedHomeContent } from '../../lib/homeContent';
import { canCall } from '../../lib/staff';
import { useLang, translate, TKey, professionLabel } from '../../lib/i18n';
import { DEFAULT_SERVICES } from '../../lib/homeContent';
import {
  Calendar,
  Clock,
  MessageSquare,
  Video,
  Phone,
  ChevronRight,
  CheckCircle2,
  X,
  MapPin,
  Shield,
  Mic,
  CalendarPlus
} from 'lucide-react';
import { PatientProfile, VitalRecord, CarePlan, HomeCareRequest, HealthcareWorker } from '../../types';
import { NavTab } from '../layout/Navigation';

const COLS = ['', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4'];

interface DashboardProps {
  patient: PatientProfile;
  latestVitals?: VitalRecord[];
  activeCarePlan?: CarePlan;
  upcomingHomeVisits?: HomeCareRequest[];
  clinicians: HealthcareWorker[];
  onNavigate: (tab: NavTab) => void;
  onOpenAddVitals?: () => void;
  onStartCall: (clinician: HealthcareWorker, type: 'video' | 'audio') => void;
  onOpenDirectChat: (clinician: HealthcareWorker) => void;
  networkState?: string;
  lastSyncedTime?: string | null;
  pendingCount?: number;
  onRequestHomeCare?: (req: Omit<HomeCareRequest, 'id' | 'syncStatus'>) => Promise<void>;
  isAdmin?: boolean;
  onBook?: (worker: HealthcareWorker) => void;
}

export const PatientDashboardView: React.FC<DashboardProps> = ({
  patient,
  clinicians,
  onNavigate,
  onStartCall,
  onOpenDirectChat,
  onRequestHomeCare,
  isAdmin = false,
  onBook
}) => {
  const { t } = useLang();
  // Built-in words are translated; words the admin typed in are shown as written
  const localize = (text: string, key: string) =>
    text === translate('en', key as TKey) ? t(key as TKey) : text;
  // ── Carousel Slides & service cards (admin can change them) ─────────
  const SLIDE_TABS: Record<string, NavTab> = {
    'call-doctor': 'consultation',
    'nearby-clinics': 'family',
    'bedside-care': 'homecare',
    'care-watch': 'watch',
    'about-app': 'landing'
  };
  const [homeContent, setHomeContent] = useState(getCachedHomeContent);
  useEffect(() => {
    fetchHomeContent().then(setHomeContent);
    const onChange = () => setHomeContent(getCachedHomeContent());
    window.addEventListener('vitanova-home-content', onChange);
    return () => window.removeEventListener('vitanova-home-content', onChange);
  }, []);
  const carouselSlides = homeContent.slides.map((sl) => ({
    ...sl,
    label: localize(sl.label, `slide.${sl.id}.label`),
    subtitle: localize(sl.subtitle, `slide.${sl.id}.subtitle`),
    focus: sl.focus || 'center',
    tab: SLIDE_TABS[sl.id] || ('home' as NavTab)
  }));

  const [currentSlide, setCurrentSlide] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  useEffect(() => {
    if (isPaused) return;
    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % carouselSlides.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [isPaused, carouselSlides.length]);

  const clinicServices = homeContent.services.map((sv) => {
    const builtIn = DEFAULT_SERVICES.find((d) => d.id === sv.id)?.title;
    return { ...sv, title: sv.title === builtIn ? t(`svc.${sv.id}` as TKey) : sv.title, tab: sv.id as NavTab };
  });

  // ── Category Option: Doctors, Nurses, Midwives, Physios ─────────────
  const [selectedStaffCategory, setSelectedStaffCategory] = useState<'doctors' | 'nurses' | 'nannies' | 'midwives' | 'physios'>('doctors');

  const filteredStaff = useMemo<HealthcareWorker[]>(() => {
    switch (selectedStaffCategory) {
      case 'doctors':
        return clinicians.filter((c) => c.profession?.toLowerCase() === 'doctor' || !c.profession);
      case 'nurses':
        return clinicians.filter((c) => {
          const p = (c.profession || '').toLowerCase();
          return p.includes('nurse') || p.includes('nursing');
        });
      case 'nannies':
        return clinicians.filter((c) => (c.profession || '').toLowerCase().includes('nann'));
      case 'midwives':
        return clinicians.filter((c) => (c.profession || '').toLowerCase().includes('midwif'));
      case 'physios':
        return clinicians.filter((c) => (c.profession || '').toLowerCase().includes('physio'));
      default:
        return clinicians;
    }
  }, [clinicians, selectedStaffCategory]);

  // ── Booking Modal State ──────────────────────────────────────────────
  const [selectedWorkerForBooking, setSelectedWorkerForBooking] = useState<HealthcareWorker | null>(null);
  const [bookingDate, setBookingDate] = useState<string>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [bookingAddress, setBookingAddress] = useState<string>('Plot 14, Ntinda-Nakawa Road, Kampala');
  const [bookingNotes, setBookingNotes] = useState<string>('');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState<boolean>(false);
  const [bookingSuccessMessage, setBookingSuccessMessage] = useState<string | null>(null);

  const handleOpenBooking = (worker: HealthcareWorker) => {
    setSelectedWorkerForBooking(worker);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkerForBooking) return;
    setIsSubmittingBooking(true);
    try {
      if (onRequestHomeCare) {
        await onRequestHomeCare({
          patientId: patient.id || 'pat_sarah_001',
          patientName: patient.fullName || 'Sarah Namubiru',
          serviceType:
            selectedWorkerForBooking.profession === 'Physiotherapist'
              ? 'Physiotherapy'
              : selectedWorkerForBooking.profession === 'Midwife'
              ? 'Midwifery'
              : 'Nursing',
          address: bookingAddress,
          scheduledDate: bookingDate,
          status: 'confirmed',
          clinicalNotes: bookingNotes || `Booked appointment with ${selectedWorkerForBooking.name} (${selectedWorkerForBooking.profession})`,
          assignedWorkerId: selectedWorkerForBooking.id,
          assignedWorkerName: selectedWorkerForBooking.name,
          assignedWorkerAvatar: selectedWorkerForBooking.avatar
        });
      }
      setBookingSuccessMessage(`Appointment successfully booked with ${selectedWorkerForBooking.name}!`);
      setTimeout(() => setBookingSuccessMessage(null), 5000);
      setSelectedWorkerForBooking(null);
      setBookingNotes('');
    } catch {
      // Fallback
      onNavigate('homecare');
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  return (
    <div className="-mt-6 space-y-7 pb-20 max-w-full bg-white text-slate-900">

      {/* Booking Success Toast */}
      {bookingSuccessMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-2xl flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center space-x-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <p className="text-xs sm:text-sm font-semibold">{bookingSuccessMessage}</p>
          </div>
          <button
            onClick={() => setBookingSuccessMessage(null)}
            className="text-emerald-700 hover:text-emerald-900 text-xs font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ── 1. CAROUSEL ─────────────────────────────────────────────────── */}
      <div
        className="relative w-screen left-1/2 -translate-x-1/2 overflow-hidden cursor-pointer h-[230px] sm:h-[320px] lg:h-[400px]"
        onTouchStart={() => setIsPaused(true)}
        onTouchEnd={() => setIsPaused(false)}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onClick={() => onNavigate(carouselSlides[currentSlide].tab)}
      >
        {carouselSlides.map((slide, index) => (
          <div
            key={slide.id}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
              index === currentSlide ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            <img
              src={slide.image}
              srcSet={/unsplash\.com/.test(slide.image) ? [800, 1400, 2000, 2600]
                .map((w) => `${slide.image.replace(/w=\d+/, `w=${w}`)} ${w}w`)
                .join(', ') : undefined}
              sizes="100vw"
              alt={slide.label}
              loading={index === 0 ? 'eager' : 'lazy'}
              className="w-full h-full object-cover"
              style={{ objectPosition: slide.focus }}
            />

            {/* Dark fade behind the words so they are easy to read on any picture */}
            <div className="absolute inset-0 bg-gradient-to-tr from-black/75 via-black/20 to-transparent pointer-events-none" />
            <div className="absolute bottom-0 left-0 pl-4 pr-16 pb-4 sm:pl-8 sm:pb-6 text-left max-w-[85%] sm:max-w-xl">
              <h2 className="text-lg sm:text-2xl font-extrabold text-white leading-snug [text-shadow:0_1px_3px_rgba(0,0,0,0.75),0_2px_12px_rgba(0,0,0,0.5)]">
                {slide.label}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-white mt-0.5 [text-shadow:0_1px_3px_rgba(0,0,0,0.85),0_2px_10px_rgba(0,0,0,0.6)]">{slide.subtitle}</p>
            </div>
          </div>
        ))}

        {/* Dot indicators */}
        <div className="absolute top-3.5 right-3.5 z-30 flex items-center space-x-1.5">
          {carouselSlides.map((_, i) => (
            <button
              key={i}
              onClick={(e) => { e.stopPropagation(); setCurrentSlide(i); }}
              aria-label={`Slide ${i + 1}`}
              className={`transition-all duration-300 rounded-full ${
                currentSlide === i
                  ? 'w-5 h-1.5 bg-teal-400'
                  : 'w-1.5 h-1.5 bg-white/60 hover:bg-white'
              }`}
            />
          ))}
        </div>
      </div>

      {/* ── 2. SERVICES ─────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <div className="flex items-center space-x-2">
            <h2 className="text-lg font-extrabold text-emerald-700 tracking-tight">{t('home.services')}</h2>
          </div>
        </div>

        <div className="max-w-4xl space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-3 sm:gap-x-4">
          {clinicServices.map((svc) => (
            <button
              key={svc.id}
              onClick={() => onNavigate(svc.tab)}
              className="group text-left active:scale-[0.97] transition-transform duration-150"
              title={svc.title}
            >
              <div className="relative aspect-[16/10] sm:aspect-[4/3] rounded-2xl overflow-hidden border border-emerald-500 shadow-sm group-hover:shadow-lg group-hover:border-emerald-600 transition-all duration-300">
                <SmartImage
                  src={svc.image}
                  alt={svc.title}
                  wrapperClassName="absolute inset-0"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <p className="mt-1.5 px-0.5 text-[13px] sm:text-sm font-extrabold text-slate-900 leading-tight">
                {svc.title}
              </p>
            </button>
          ))}
        </div>
        </div>
      </div>

      {/* ── 3. HEALTHCARE WORKERS ON CALL (Category Option: Doctors, Nurses, Midwives, Physios) ── */}
      <div className="space-y-4">
        {/* Category Selector Options */}
        <div className="flex items-center justify-between flex-wrap gap-2 px-0.5">
          <div className="flex items-center space-x-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200 max-w-full overflow-x-auto no-scrollbar">
            {[
              { id: 'doctors' as const, label: t('staff.doctors') },
              { id: 'nurses' as const, label: t('staff.nurses') },
              { id: 'nannies' as const, label: t('staff.nannies') },
              { id: 'midwives' as const, label: t('staff.midwives') },
              { id: 'physios' as const, label: t('staff.physios') }
            ].map((tab) => {
              const isSelected = selectedStaffCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedStaffCategory(tab.id)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all active:scale-95 ${
                    isSelected
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs font-semibold text-slate-500">
            {t('staff.available', { n: filteredStaff.length })}
          </span>
        </div>

        {/* Worker Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredStaff.map((worker: HealthcareWorker) => (
            <div
              key={worker.id}
              onClick={() => onOpenDirectChat(worker)}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:border-teal-500/40 transition-all p-3.5 flex flex-col justify-between space-y-3 cursor-pointer group"
            >
              {/* Worker Image */}
              <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shadow-inner">
                <SmartImage
                  src={worker.avatar}
                  alt={worker.name}
                  loading="lazy"
                  wrapperClassName="absolute inset-0"
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2.5 right-2.5 z-10">
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white backdrop-blur-sm text-teal-700 border border-teal-500/30 shadow-md">
                    {professionLabel(t, worker.profession)}
                  </span>
                </div>
                <div className="absolute bottom-2 left-2 z-10 flex items-center space-x-1.5 bg-black/60 backdrop-blur-sm px-2 py-0.5 rounded-full">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-[10px] font-bold text-white">{t('staff.availableBadge')}</span>
                </div>
              </div>

              {/* Professional Name - Fully Visible */}
              <div className="px-0.5">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
                  {worker.name}
                </h3>
                <p className="text-xs font-semibold text-teal-700 mt-0.5">
                  {worker.specialty || worker.profession}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {worker.experienceYears ? t('staff.years', { n: worker.experienceYears }) : t('staff.verified')}
                </p>
              </div>

              {/* Actions: doctors can be called, other carers are text only */}
              <div
                className={`grid ${COLS[(canCall(worker) ? 3 : 1) + (onBook ? 1 : 0)]} gap-2 w-full pt-1`}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onOpenDirectChat(worker)}
                  className="py-2 px-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 active:scale-95 text-teal-700 font-bold text-xs border border-teal-200 flex items-center justify-center space-x-1 transition-all"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('act.text')}</span>
                </button>
                {canCall(worker) && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartCall(worker, 'audio')}
                      className="py-2 px-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 active:scale-95 text-teal-700 font-bold text-xs border border-teal-200 flex items-center justify-center space-x-1 transition-all"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('act.voice')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(worker, 'video')}
                      className="py-2 px-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center space-x-1 shadow-sm transition-all"
                    >
                      <Video className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('act.video')}</span>
                    </button>
                  </>
                )}
                {onBook && (
                  <button
                    type="button"
                    onClick={() => onBook(worker)}
                    className="py-2 px-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-800 font-bold text-xs border border-amber-200 flex items-center justify-center space-x-1 transition-all"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('ap.book')}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── NO FURTHER SECTIONS RENDERED ON HOME DASHBOARD ─────────────── */}

      {/* ── Booking Modal for Nurses, Midwives & Physiotherapists ───────── */}
      {selectedWorkerForBooking && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-3">
                <img
                  src={selectedWorkerForBooking.avatar}
                  alt={selectedWorkerForBooking.name}
                  className="w-12 h-12 rounded-2xl object-cover border border-slate-200 shadow-sm"
                />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {selectedWorkerForBooking.name}
                  </h3>
                  <span className="inline-block text-[11px] font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                    {selectedWorkerForBooking.profession}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedWorkerForBooking(null)}
                className="text-slate-500 hover:text-slate-700 p-1 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1">
                  <Calendar className="w-3.5 h-3.5 text-teal-600" />
                  <span>Preferred Date</span>
                </label>
                <input
                  type="date"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1">
                  <MapPin className="w-3.5 h-3.5 text-teal-600" />
                  <span>Home Visit Address (Kampala / Wakiso)</span>
                </label>
                <input
                  type="text"
                  value={bookingAddress}
                  onChange={(e) => setBookingAddress(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                  placeholder="e.g. Plot 14, Ntinda-Nakawa Road"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1">
                  <Clock className="w-3.5 h-3.5 text-teal-600" />
                  <span>Care Notes / Reason for Visit</span>
                </label>
                <textarea
                  rows={3}
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-teal-500 font-medium resize-none"
                  placeholder="Describe needed care: e.g. Postpartum counseling, wound dressing, or mobility rehab."
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedWorkerForBooking(null)}
                  className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingBooking}
                  className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-95 text-white font-bold shadow-sm shadow-teal-600/30 transition-all flex items-center space-x-1.5"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{isSubmittingBooking ? 'Booking...' : 'Confirm Appointment'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};

export default PatientDashboardView;
