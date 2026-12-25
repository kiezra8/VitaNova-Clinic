import React, { useEffect, useRef, useState } from 'react';
import { Siren, Globe, ChevronDown, Check } from 'lucide-react';
import { useLang, LANGUAGES } from '../../lib/i18n';
import { UserRole } from '../../types';
import { NavTab } from './Navigation';

interface HeaderProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onEmergencyClick: () => void;
  onNavigateHome: () => void;
  onNavigateAdmin?: () => void;
  onNavigateTab?: (tab: NavTab) => void;
  activeTab?: NavTab;
  lowBandwidth: boolean;
  onToggleLowBandwidth: () => void;
  isDoctorLoggedIn: boolean;
  loggedInDoctorName?: string;
  isAdmin?: boolean;
  isPatientLoggedIn: boolean;
  currentPatientName?: string;
  onOpenAuthModal: (role?: 'patient' | 'doctor', action?: 'signin' | 'signup') => void;
  onDoctorLogout: () => void;
  onPatientLogout: () => void;
}

/**
 * Top bar: only the WonaHealth logo + name (left) and the Emergency button (right).
 * Sign in, doctor login, admin and sync status live in the "More" menu (see Navigation).
 */
/** Language picker: shows a short code (ENG, LUG, …) and opens the full list */
const LanguagePicker: React.FC = () => {
  const { lang, setLang, t } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="h-10 px-2 min-[400px]:px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1 text-xs font-bold text-slate-800"
        aria-label={t('nav.language')}
        aria-expanded={open}
      >
        <Globe className="hidden min-[400px]:block w-4 h-4 text-teal-600" />
        {current.short}
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-2xl shadow-xl py-1.5 z-50">
          <p className="px-3.5 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t('nav.language')}</p>
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => {
                setLang(l.code);
                setOpen(false);
              }}
              className={`w-full px-3.5 py-2.5 flex items-center gap-3 text-left text-sm hover:bg-slate-50 ${
                l.code === lang ? 'text-teal-700 font-semibold' : 'text-slate-800'
              }`}
            >
              <span className="w-9 text-xs font-bold text-slate-500">{l.short}</span>
              <span className="flex-1">{l.name}</span>
              {l.code === lang && <Check className="w-4 h-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const Header: React.FC<HeaderProps> = ({ onEmergencyClick, onNavigateHome, activeTab }) => {
  const { t } = useLang();
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand Logo & Name */}
          <button
            type="button"
            className="flex items-center gap-1.5 min-[400px]:gap-2.5 select-none min-w-0"
            onClick={onNavigateHome}
            title="WonaHealth home"
          >
            <img
              src="/logo-emblem.png"
              alt="WonaHealth logo"
              className="w-8 h-8 min-[400px]:w-10 min-[400px]:h-10 sm:w-11 sm:h-11 object-contain shrink-0"
            />
            <span className="font-extrabold text-[15px] min-[400px]:text-lg sm:text-xl text-slate-900 tracking-tight truncate">WonaHealth</span>
          </button>

          <div className="flex items-center gap-1.5 min-[400px]:gap-2 shrink-0">
          <LanguagePicker />

          {/* Emergency */}
          <button
            type="button"
            onClick={onEmergencyClick}
            title={t('nav.emergency')}
            className={`relative flex items-center gap-1 min-[400px]:gap-1.5 px-2.5 min-[400px]:px-3.5 sm:px-4 h-10 rounded-xl text-white text-[11px] min-[400px]:text-xs sm:text-sm font-black uppercase min-[400px]:tracking-wide shadow-md shadow-red-600/30 active:scale-95 transition-all ${
              activeTab === 'emergency'
                ? 'bg-red-700'
                : 'bg-gradient-to-br from-rose-500 to-red-700 hover:from-rose-600 hover:to-red-800'
            }`}
          >
            <span className="absolute inset-0 rounded-xl ring-4 ring-red-500/25 animate-ping [animation-duration:2.4s] pointer-events-none" />
            <Siren className="relative w-4 h-4 sm:w-5 sm:h-5" />
            <span className="relative">{t('nav.emergency')}</span>
          </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
