import React, { useState, useEffect, useMemo } from 'react';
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
  Mic
} from 'lucide-react';
import { PatientProfile, VitalRecord, CarePlan, HomeCareRequest, HealthcareWorker } from '../../types';
import { NavTab } from '../layout/Navigation';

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
}

export const PatientDashboardView: React.FC<DashboardProps> = ({
  patient,
  clinicians,
  onNavigate,
  onStartCall,
  onOpenDirectChat,
  onRequestHomeCare,
  isAdmin = false
}) => {
  // ── Carousel Slides ──────────────────────────────────────────────────
  const carouselSlides = [
    {
      id: 'call-doctor',
      focus: 'center 30%',
      label: 'Call a Doctor 24/7',
      subtitle: 'Video or voice call a verified doctor anytime, from anywhere.',
      image: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=1400&q=90',
      tab: 'consultation' as NavTab,
    },
    {
      id: 'nearby-clinics',
      focus: 'center 45%',
      label: 'Nearby Clinics, Open 24/7',
      subtitle: 'Find the closest clinic and get directions in seconds.',
      image: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=1400&q=90',
      tab: 'family' as NavTab,
    },
    {
      id: 'bedside-care',
      focus: 'center 25%',
      label: 'Bedside Nurses & Nannies',
      subtitle: 'Trusted carers at home for your loved ones, day or night.',
      image: 'https://images.unsplash.com/photo-1576765608535-5f04d1e3f289?auto=format&fit=crop&w=1400&q=90',
      tab: 'homecare' as NavTab,
    },
    {
      id: 'care-watch',
      focus: 'center 45%',
      label: 'Care Watch: Monitor Your Health',
      subtitle: 'Keep track of your heart rate, blood pressure and more, all in one place.',
      image: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=1400&q=90',
      tab: 'watch' as NavTab,
    },
    {
      id: 'about-app',
      focus: 'center 60%',
      label: 'Your Clinic in Your Pocket',
      subtitle: 'Call doctors, book home care, find clinics and keep your medical records, all in one app.',
      image: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?auto=format&fit=crop&w=1400&q=90',
      tab: 'landing' as NavTab,
    },
  ];

  const [currentSlide, setCurrentSlide] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  useEffect(() => {
    if (isPaused) return;
    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % carouselSlides.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [isPaused, carouselSlides.length]);

  // ── Services: 4 categories + Emergency in the middle ─────────────────
  const clinicServices = [
    {
      id: 'consultation',
      title: 'Call Doctor',
      image: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=600&h=450&q=80',
      tab: 'consultation' as NavTab
    },
    {
      id: 'homecare',
      title: 'Bedside Nurses & Nannies',
      image: 'https://images.unsplash.com/photo-1576765608535-5f04d1e3f289?auto=format&fit=crop&w=600&h=450&q=80',
      tab: 'homecare' as NavTab
    },
    {
      id: 'family',
      title: 'Nearby Clinics',
      image: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=600&h=450&q=80',
      tab: 'family' as NavTab
    },
    {
      id: 'watch',
      title: 'Care Watch',
      image: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=600&h=450&q=80',
      tab: 'watch' as NavTab
    }
  ];

  // ── Category Option: Doctors, Nurses, Midwives, Physios ─────────────
  const [selectedStaffCategory, setSelectedStaffCategory] = useState<'doctors' | 'nurses' | 'midwives' | 'physios'>('doctors');

  const filteredStaff = useMemo<HealthcareWorker[]>(() => {
    switch (selectedStaffCategory) {
      case 'doctors':
        return clinicians.filter((c) => c.profession?.toLowerCase() === 'doctor' || !c.profession);
      case 'nurses':
        return clinicians.filter((c) => {
          const p = (c.profession || '').toLowerCase();
          return p.includes('nurse') || p.includes('nursing');
        });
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

      {/* ── Admin & Staff Management Quick Access Banner — ONLY for authenticated admin ── */}
      {isAdmin && (
        <div className="bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent border border-amber-500/30 rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 flex items-center justify-center shrink-0 border border-amber-500/40">
              <Shield className="w-5 h-5 text-amber-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                  Admin Staff Console
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-800 border border-amber-500/30">
                  Staff Manager
                </span>
              </div>
              <p className="text-[11px] text-slate-600 truncate">
                Edit doctors, nurses, midwives, physios & upload gallery photos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 font-bold text-xs shadow-sm flex items-center space-x-1 transition-all"
          >
            <span>Edit Staff</span>
            <ChevronRight className="w-3.5 h-3.5" />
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
              srcSet={[800, 1400, 2000, 2600]
                .map((w) => `${slide.image.replace(/w=\d+/, `w=${w}`)} ${w}w`)
                .join(', ')}
              sizes="100vw"
              alt={slide.label}
              loading={index === 0 ? 'eager' : 'lazy'}
              className="w-full h-full object-cover"
              style={{ objectPosition: slide.focus }}
            />

            <div className="absolute bottom-0 left-0 right-0 p-5 max-w-7xl mx-auto sm:px-6 lg:px-8">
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
            <h2 className="text-base font-extrabold text-slate-900 tracking-tight">Our Services</h2>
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
              <div className="relative aspect-[16/10] sm:aspect-[4/3] rounded-2xl overflow-hidden border border-slate-200 shadow-sm group-hover:shadow-lg group-hover:border-teal-400 transition-all duration-300">
                <img
                  src={svc.image}
                  alt={svc.title}
                  loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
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
          <div className="flex items-center space-x-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200">
            {[
              { id: 'doctors' as const, label: 'Doctors' },
              { id: 'nurses' as const, label: 'Nurses' },
              { id: 'midwives' as const, label: 'Midwives' },
              { id: 'physios' as const, label: 'Physios' }
            ].map((tab) => {
              const isSelected = selectedStaffCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedStaffCategory(tab.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all active:scale-95 ${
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
            {filteredStaff.length} Available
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
                <img
                  src={worker.avatar}
                  alt={worker.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute top-2.5 right-2.5 z-10">
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-900/85 backdrop-blur-sm text-teal-300 border border-teal-500/30 shadow-md">
                    {worker.profession}
                  </span>
                </div>
                <div className="absolute bottom-2 left-2 z-10 flex items-center space-x-1.5 bg-black/60 backdrop-blur-sm px-2 py-0.5 rounded-full">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-[10px] font-bold text-white">Available</span>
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
                  {worker.experienceYears ? `${worker.experienceYears} yrs experience` : 'Verified Clinician'}
                </p>
              </div>

              {/* Action Buttons: Message, Voice, Video Call */}
              <div
                className="grid grid-cols-3 gap-2 w-full pt-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onOpenDirectChat(worker)}
                  className="py-2 px-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 active:scale-95 text-teal-700 font-bold text-xs border border-teal-200 flex items-center justify-center space-x-1 transition-all"
                  title="Direct Message"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDirectChat(worker)}
                  className="py-2 px-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 active:scale-95 text-teal-700 font-bold text-xs border border-teal-200 flex items-center justify-center space-x-1 transition-all"
                  title="Voice Note"
                >
                  <Mic className="w-3.5 h-3.5 shrink-0" />
                  <span>Voice</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(worker, 'video')}
                  className="py-2 px-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center space-x-1 shadow-sm shadow-teal-600/20 transition-all"
                  title="Video Call"
                >
                  <Video className="w-3.5 h-3.5 shrink-0" />
                  <span>Video</span>
                </button>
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
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg transition-colors"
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
