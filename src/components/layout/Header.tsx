import React from 'react';
import { Siren } from 'lucide-react';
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
 * Top bar: only the VitaNova logo + name (left) and the Emergency button (right).
 * Sign in, doctor login, admin and sync status live in the "More" menu (see Navigation).
 */
export const Header: React.FC<HeaderProps> = ({ onEmergencyClick, onNavigateHome, activeTab }) => {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand Logo & Name */}
          <button
            type="button"
            className="flex items-center gap-2.5 select-none"
            onClick={onNavigateHome}
            title="VitaNova home"
          >
            <img
              src="/logo-emblem.png"
              alt="VitaNova Clinic logo"
              className="w-10 h-10 sm:w-11 sm:h-11 object-contain shrink-0"
            />
            <span className="font-extrabold text-lg sm:text-xl text-slate-900 tracking-tight">VitaNova</span>
          </button>

          {/* Emergency */}
          <button
            type="button"
            onClick={onEmergencyClick}
            title="Emergency"
            className={`relative flex items-center gap-1.5 px-3.5 sm:px-4 h-10 rounded-xl text-white text-xs sm:text-sm font-black uppercase tracking-wide shadow-md shadow-red-600/30 active:scale-95 transition-all ${
              activeTab === 'emergency'
                ? 'bg-red-700'
                : 'bg-gradient-to-br from-rose-500 to-red-700 hover:from-rose-600 hover:to-red-800'
            }`}
          >
            <span className="absolute inset-0 rounded-xl ring-4 ring-red-500/25 animate-ping [animation-duration:2.4s] pointer-events-none" />
            <Siren className="relative w-4 h-4 sm:w-5 sm:h-5" />
            <span className="relative">Emergency</span>
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
