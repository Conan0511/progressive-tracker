import React, { useEffect, useState } from 'react';
import { 
  History, 
  Search, 
  Calendar, 
  Clock, 
  Dumbbell, 
  Moon, 
  ChevronRight, 
  Filter,
  CheckCircle2,
  Trophy,
  MapPin
} from 'lucide-react';
import { api } from '../services/api';
import { WorkoutSession } from '../types';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { PageHeader } from '../components/common/PageHeader';
import { WorkoutDetailModal } from '../components/history/WorkoutDetailModal';
import { formatDaysAgo } from '../utils/date';

interface WorkoutHistoryPageProps {
  onStartWorkout: () => void;
}

export const WorkoutHistoryPage: React.FC<WorkoutHistoryPageProps> = ({ onStartWorkout }) => {
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedType, setSelectedType] = useState<string>('All');
  const [selectedLocation, setSelectedLocation] = useState<string>('All');
  const [locations, setLocations] = useState<string[]>(['All']);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [workoutTypes, setWorkoutTypes] = useState<string[]>(['All', 'Arms', 'Back', 'Legs', 'Custom', 'Rest']);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const data = await api.getWorkouts({
        type: selectedType !== 'All' ? selectedType : undefined,
        location: selectedLocation !== 'All' ? selectedLocation : undefined,
      });
      setSessions(data);
      if (selectedType === 'All' && selectedLocation === 'All') {
        const discovered = Array.from(new Set(data.map(s => s.workout_type).filter(Boolean)));
        setWorkoutTypes(prev => {
          const merged = new Set([...prev, ...discovered]);
          return Array.from(merged);
        });
        const discoveredLocs = Array.from(
          new Set(data.map(s => s.location?.trim()).filter((loc): loc is string => Boolean(loc)))
        ).sort();
        setLocations(['All', ...discoveredLocs]);
      }
    } catch (err) {
      console.error('Failed to load workouts:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [selectedType, selectedLocation]);

  const totalRepsVolume = sessions.reduce((sum, s) => sum + (s.total_reps || 0), 0);
  const totalWorkoutsCount = sessions.filter(s => s.workout_type.toLowerCase() !== 'rest').length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        kicker="Training Log"
        title="Workout History"
        description="Every completed session, set breakdown, and overload delta."
        icon={<History className="w-6 h-6" />}
        action={
          <Button
            variant="primary"
            size="md"
            icon={<Dumbbell className="w-4 h-4" />}
            onClick={onStartWorkout}
          >
            Log New Workout
          </Button>
        }
      />

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="w-4 h-4 text-tracker-textDim mr-1" />
            <span className="text-xs text-tracker-textDim font-bold uppercase tracking-wider mr-1">Filter Type:</span>
            {workoutTypes.map((type) => (
              <button
                key={type}
                onClick={() => setSelectedType(type)}
                className={`
                  px-3 py-1.5 rounded-xl text-xs font-semibold transition-all
                  ${selectedType === type
                    ? 'bg-tracker-accent text-tracker-accentText font-bold shadow-sm'
                    : 'bg-tracker-bg text-tracker-textMuted hover:text-tracker-text border border-tracker-border/60'
                  }
                `}
              >
                {type}
              </button>
            ))}
          </div>

          <div className="text-xs sm:text-[13px] text-tracker-textMuted">
            Showing <strong className="text-tracker-text">{sessions.length}</strong> sessions
          </div>
        </div>

        {locations.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-3 mt-3 border-t border-tracker-border/50">
            <MapPin className="w-3.5 h-3.5 text-tracker-accent mr-0.5" />
            <span className="text-xs text-tracker-textDim font-bold uppercase tracking-wider mr-1">Spot:</span>
            {locations.map((loc) => (
              <button
                key={loc}
                onClick={() => setSelectedLocation(loc)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                  selectedLocation === loc
                    ? 'bg-tracker-accent/20 text-tracker-accent border border-tracker-accent/50 font-bold'
                    : 'bg-tracker-bg text-tracker-textMuted hover:text-tracker-text border border-tracker-border/60'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Sessions List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[30vh] gap-3">
          <div className="animate-spin w-8 h-8 border-3 border-tracker-accent border-t-transparent rounded-full" />
          <p className="text-sm text-tracker-textMuted">Loading workout history...</p>
        </div>
      ) : sessions.length > 0 ? (
        <div className="space-y-3">
          {sessions.map((session) => {
            const isRest = session.workout_type.toLowerCase() === 'rest';

            return (
              <Card
                key={session.id}
                onClick={() => setSelectedSessionId(session.id)}
                hoverable
                className="transition-all"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-tracker-bg border border-tracker-border flex items-center justify-center shrink-0">
                      {isRest ? (
                        <Moon className="w-5 h-5 text-purple-300" />
                      ) : (
                        <Dumbbell className="w-5 h-5 text-tracker-accent" />
                      )}
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-semibold text-tracker-text">
                          {session.workout_type} Session
                        </h3>
                        <Badge variant={isRest ? 'default' : 'gold'} size="sm">
                          {session.status}
                        </Badge>
                        {session.location && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-tracker-accent/15 border border-tracker-accent/35 text-[11px] font-semibold text-tracker-accent">
                            <MapPin className="w-3 h-3" />
                            {session.location}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-tracker-textMuted font-mono-numbers">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-tracker-textDim" />
                          {session.workout_date} ({formatDaysAgo(session.workout_date)})
                        </span>
                        {session.duration_minutes ? (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-tracker-textDim" />
                            {session.duration_minutes} min
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-6 border-t sm:border-t-0 pt-2 sm:pt-0 border-tracker-border/50">
                    {!isRest ? (
                      <div className="text-left sm:text-right">
                        <p className="font-display text-base font-bold text-tracker-text font-mono-numbers">
                          {session.total_volume && session.total_volume > 0
                            ? `${session.total_volume.toLocaleString()} kg`
                            : `${session.total_reps || 0} reps`}
                        </p>
                        <p className="text-xs text-tracker-textMuted font-mono-numbers">
                          {session.total_reps || 0} reps · {session.total_exercises || 0} ex · {session.total_sets || 0} sets
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-tracker-textMuted italic">Rest logged</span>
                    )}

                    <div className="p-1 rounded-lg bg-tracker-surfaceLight border border-tracker-border/70 text-tracker-textMuted">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="text-center py-16">
          <History className="w-10 h-10 text-tracker-textDim mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-bold text-tracker-text mb-1">No workout sessions recorded yet</h3>
          <p className="text-xs text-tracker-textMuted max-w-sm mx-auto mb-5">
            Log your first workout to start tracking progressive overload with fixed dumbbells.
          </p>
          <Button variant="primary" size="md" onClick={onStartWorkout}>
            Start First Workout
          </Button>
        </Card>
      )}

      {/* Detail Modal */}
      {selectedSessionId && (
        <WorkoutDetailModal
          sessionId={selectedSessionId}
          onClose={() => setSelectedSessionId(null)}
          onSessionDeleted={() => {
            setSelectedSessionId(null);
            loadHistory();
          }}
        />
      )}
    </div>
  );
};
