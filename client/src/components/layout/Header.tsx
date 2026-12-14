import React from 'react';
import { Dumbbell, Play, LogOut, User } from 'lucide-react';
import { NavItemKey } from './Sidebar';
import { Button } from '../common/Button';
import { useTheme, THEME_DEFINITIONS, THEME_ORDER } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';

interface HeaderProps {
  currentTab: NavItemKey;
  onStartWorkout: () => void;
  onNavigateHome?: () => void;
  isWorkoutInProgress?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onStartWorkout,
  onNavigateHome,
  isWorkoutInProgress,
}) => {
  const { theme, setTheme } = useTheme();
  const { user, logout } = useAuth();

  const getTabTitle = (tab: NavItemKey) => {
    switch (tab) {
      case 'dashboard': return 'Training Hub';
      case 'workout-session': return 'Live Session';
      case 'schedule': return 'Rotation & Schedule';
      case 'exercises': return 'Exercise Library';
      case 'progress': return 'Progression Analytics';
      case 'history': return 'Session Log';
      case 'settings': return 'Settings';
      default: return 'Overload';
    }
  };

  const todayStr = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(new Date());

  const currentThemeDef = THEME_DEFINITIONS[theme];
  const nextThemeKey = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
  const nextThemeDef = THEME_DEFINITIONS[nextThemeKey];

  const cycleTheme = () => {
    setTheme(nextThemeKey);
  };

  // Avoid duplicating the hero Start CTA on the Dashboard unless a session is already active
  const showHeaderStartBtn =
    currentTab !== 'workout-session' && (currentTab !== 'dashboard' || isWorkoutInProgress);

  return (
    <header className="sticky top-0 z-30 h-14 shrink-0 header-glass backdrop-blur-md pl-4 pr-4 sm:pr-6 lg:pr-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-4 min-w-0">
        {/* Brand Logo pinned to top-left */}
        <button
          type="button"
          onClick={onNavigateHome}
          className="flex items-center gap-2.5 shrink-0 group text-left"
          title="Go to Dashboard"
        >
          <div className="sidebar-brand-orb w-9 h-9 rounded-full flex items-center justify-center text-tracker-accent transition-transform duration-200 group-hover:scale-105">
            <Dumbbell className="w-4 h-4" />
          </div>
          <div className="leading-none">
            <span className="block font-display text-sm font-extrabold tracking-tight text-tracker-text">
              OVERLOAD
            </span>
            <span className="hidden sm:block text-[10px] text-tracker-textDim mt-0.5 font-medium">
              Strength Log
            </span>
          </div>
        </button>

        {/* Current View & Date */}
        <div className="hidden sm:flex items-center gap-2 min-w-0 text-sm pl-2">
          <span className="font-display font-semibold tracking-tight text-tracker-textMuted truncate">
            {getTabTitle(currentTab)}
          </span>
          <span className="hidden md:inline text-white/15">·</span>
          <span className="hidden md:inline text-xs text-tracker-textDim font-medium">
            {todayStr}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={cycleTheme}
          title={`Switch theme (Next: ${nextThemeDef.name})`}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full header-chip text-xs font-medium text-tracker-textMuted hover:text-tracker-text hover:bg-tracker-surfaceLight transition-colors"
        >
          <span
            className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
            style={{ backgroundColor: currentThemeDef.colors.accent }}
          />
          <span className="hidden sm:inline">{currentThemeDef.shortName}</span>
        </button>

        {showHeaderStartBtn && (
          <Button
            onClick={onStartWorkout}
            size="sm"
            icon={<Play className="w-3 h-3 fill-current" />}
            className="!rounded-full"
          >
            {isWorkoutInProgress ? 'Resume Session' : 'Start Workout'}
          </Button>
        )}

        {user && (
          <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full header-chip text-xs font-medium text-tracker-text">
              <User className="w-3.5 h-3.5 text-tracker-accent" />
              <span className="max-w-[110px] truncate">{user.username}</span>
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              title="Sign out"
              className="p-2 rounded-full header-chip text-tracker-textMuted hover:text-tracker-text hover:bg-tracker-surfaceLight transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
