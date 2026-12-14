import React, { useState } from 'react';
import {
  LayoutDashboard,
  PlayCircle,
  CalendarDays,
  Dumbbell,
  LineChart,
  History,
  Settings,
  ChevronRight,
} from 'lucide-react';

export type NavItemKey =
  | 'dashboard'
  | 'workout-session'
  | 'schedule'
  | 'exercises'
  | 'progress'
  | 'history'
  | 'settings';

interface SidebarProps {
  currentTab: NavItemKey;
  onSelectTab: (tab: NavItemKey) => void;
  isWorkoutInProgress?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  isWorkoutInProgress,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const navItems = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'workout-session', label: 'Start Workout', icon: PlayCircle, highlight: true },
    { key: 'schedule', label: 'Workout Schedule', icon: CalendarDays },
    { key: 'exercises', label: 'Exercises', icon: Dumbbell },
    { key: 'progress', label: 'Progress History', icon: LineChart },
    { key: 'history', label: 'Workout History', icon: History },
    { key: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleBlur = (e: React.FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsExpanded(false);
    }
  };

  return (
    /* Static spacer prevents page content & charts from reflowing when the floating dock expands */
    <div className="hidden md:block w-[88px] shrink-0">
      <aside
        onMouseEnter={() => setIsExpanded(true)}
        onMouseLeave={() => setIsExpanded(false)}
        onFocus={() => setIsExpanded(true)}
        onBlur={handleBlur}
        data-expanded={isExpanded ? 'true' : 'false'}
        aria-label="Primary navigation"
        className={`
          floating-sidebar-pill
          fixed left-4 top-1/2 -translate-y-1/2 z-40 max-h-[calc(100vh-2rem)]
          flex flex-col overflow-hidden p-2.5 rounded-[30px] backdrop-blur-2xl
          transition-[width,box-shadow,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]
          ${isExpanded ? 'w-[236px]' : 'w-[60px]'}
        `}
      >
        {/* Brand Emblem */}
        <div className="shrink-0 flex items-center gap-3 mb-2">
          <div className="sidebar-brand-orb w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tracker-accent">
            <Dumbbell className="w-4 h-4" />
          </div>
          <div
            className={`
              whitespace-nowrap transition-all duration-200
              ${isExpanded ? 'opacity-100 translate-x-0 delay-75' : 'opacity-0 -translate-x-2 pointer-events-none'}
            `}
          >
            <span className="block font-display text-sm font-bold text-tracker-text leading-tight tracking-tight">
              OVERLOAD
            </span>
            <p className="text-[11px] text-tracker-textDim mt-0.5">
              Strength Log
            </p>
          </div>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.key;
            const isStartWorkout = item.key === 'workout-session';

            return (
              <button
                key={item.key}
                onClick={() => onSelectTab(item.key as NavItemKey)}
                title={!isExpanded ? item.label : undefined}
                className={`
                  w-full h-10 flex items-center justify-between rounded-full text-[13px] font-medium
                  transition-colors duration-150 relative group
                  ${isActive
                    ? 'sidebar-pill-active text-tracker-text font-semibold'
                    : isStartWorkout && isWorkoutInProgress
                      ? 'bg-[#22E58B]/10 text-[#22E58B]'
                      : 'text-tracker-textMuted hover:text-tracker-text hover:bg-white/[0.05]'
                  }
                `}
              >
                <div className="flex items-center min-w-0">
                  <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-tracker-accent' : 'text-tracker-textMuted group-hover:text-tracker-text'}`} />
                    {!isExpanded && isStartWorkout && isWorkoutInProgress && (
                      <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[#22E58B]" />
                    )}
                  </div>
                  <span
                    className={`
                      whitespace-nowrap pr-2 transition-all duration-200
                      ${isExpanded ? 'opacity-100 translate-x-0 delay-75' : 'opacity-0 -translate-x-2 pointer-events-none'}
                    `}
                  >
                    {item.label}
                  </span>
                </div>

                <div
                  className={`
                    shrink-0 pr-3 transition-opacity duration-200
                    ${isExpanded ? 'opacity-100 delay-75' : 'opacity-0 pointer-events-none'}
                  `}
                >
                  {isStartWorkout && isWorkoutInProgress ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 block" />
                  ) : isActive ? (
                    <ChevronRight className="w-3.5 h-3.5 text-tracker-accent opacity-80" />
                  ) : null}
                </div>
              </button>
            );
          })}
        </nav>
      </aside>
    </div>
  );
};
