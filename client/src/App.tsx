import React, { useState } from 'react';
import { Sidebar, NavItemKey } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { MobileNav } from './components/layout/MobileNav';
import { DashboardPage } from './pages/DashboardPage';
import { SchedulePage } from './pages/SchedulePage';
import { WorkoutSessionPage } from './pages/WorkoutSessionPage';
import { ExercisesPage } from './pages/ExercisesPage';
import { ProgressPage } from './pages/ProgressPage';
import { WorkoutHistoryPage } from './pages/WorkoutHistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';
import { WorkoutDetailModal } from './components/history/WorkoutDetailModal';
import { WorkoutSession } from './types';
import { useAuth } from './context/AuthContext';

export default function App() {
  const { user, loading: authLoading, requiresAuth } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavItemKey>('dashboard');
  const [selectedProgressExerciseId, setSelectedProgressExerciseId] = useState<number | undefined>();
  const [activeWorkoutTemplateId, setActiveWorkoutTemplateId] = useState<number | undefined>();
  const [activeWorkoutType, setActiveWorkoutType] = useState<string | undefined>();
  const [isWorkoutActive, setIsWorkoutActive] = useState<boolean>(false);
  const [selectedSessionForModal, setSelectedSessionForModal] = useState<WorkoutSession | null>(null);

  // Trigger starting a workout
  const handleStartWorkout = (templateId?: number, workoutType?: string) => {
    setActiveWorkoutTemplateId(templateId);
    setActiveWorkoutType(workoutType);
    setIsWorkoutActive(true);
    setCurrentTab('workout-session');
  };

  const handleFinishWorkout = () => {
    setIsWorkoutActive(false);
    setActiveWorkoutTemplateId(undefined);
    setActiveWorkoutType(undefined);
    setCurrentTab('dashboard');
  };

  const handleCancelWorkout = () => {
    setIsWorkoutActive(false);
    setActiveWorkoutTemplateId(undefined);
    setActiveWorkoutType(undefined);
    setCurrentTab('dashboard');
  };

  const handleViewExerciseProgress = (exerciseId?: number) => {
    setSelectedProgressExerciseId(exerciseId);
    setCurrentTab('progress');
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-tracker-bg text-tracker-text flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 rounded-full border-2 border-tracker-accent border-t-transparent animate-spin" />
          <p className="text-xs text-tracker-textMuted">Checking session…</p>
        </div>
      </div>
    );
  }

  if (requiresAuth && !user) {
    return <AuthPage />;
  }

  return (
    <div className="min-h-screen bg-tracker-bg text-tracker-text flex flex-col antialiased">
      {/* Top Header with Brand Logo on Top-Left */}
      <Header
        currentTab={currentTab}
        onStartWorkout={() => handleStartWorkout()}
        onNavigateHome={() => setCurrentTab('dashboard')}
        isWorkoutInProgress={isWorkoutActive}
      />

      {/* Body Layout: Floating Oval Sidebar + Main Content */}
      <div className="flex-1 flex flex-col md:flex-row min-w-0">
        {/* Sidebar Navigation (Desktop) */}
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          isWorkoutInProgress={isWorkoutActive}
        />

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 sm:py-6 pb-24 md:pb-10 w-full max-w-[1680px] mx-auto min-w-0">
          {currentTab === 'dashboard' && (
            <DashboardPage
              onStartWorkout={handleStartWorkout}
              onNavigateToProgress={handleViewExerciseProgress}
              onNavigateToHistory={() => setCurrentTab('history')}
              onNavigateToSchedule={() => setCurrentTab('schedule')}
              onViewSessionDetail={(session) => setSelectedSessionForModal(session)}
            />
          )}

          {currentTab === 'workout-session' && (
            <WorkoutSessionPage
              initialTemplateId={activeWorkoutTemplateId}
              initialWorkoutType={activeWorkoutType}
              onFinishWorkout={handleFinishWorkout}
              onCancel={handleCancelWorkout}
            />
          )}

          {currentTab === 'schedule' && (
            <SchedulePage />
          )}

          {currentTab === 'exercises' && (
            <ExercisesPage
              onViewExerciseProgress={handleViewExerciseProgress}
            />
          )}

          {currentTab === 'progress' && (
            <ProgressPage
              initialExerciseId={selectedProgressExerciseId}
            />
          )}

          {currentTab === 'history' && (
            <WorkoutHistoryPage
              onStartWorkout={() => handleStartWorkout()}
            />
          )}

          {currentTab === 'settings' && (
            <SettingsPage
              onNavigateToSchedule={() => setCurrentTab('schedule')}
              onNavigateToExercises={() => setCurrentTab('exercises')}
              onDataReset={() => {
                // If resetting, refresh dashboard or state
                setCurrentTab('dashboard');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNav
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        isWorkoutInProgress={isWorkoutActive}
      />

      {/* Global Workout Detail Modal */}
      {selectedSessionForModal && (
        <WorkoutDetailModal
          sessionId={selectedSessionForModal.id}
          onClose={() => setSelectedSessionForModal(null)}
          onSessionDeleted={() => {
            setSelectedSessionForModal(null);
          }}
        />
      )}
    </div>
  );
}
