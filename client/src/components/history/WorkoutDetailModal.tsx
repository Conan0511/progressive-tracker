import React, { useEffect, useState } from 'react';
import { 
  Calendar, 
  Clock, 
  Dumbbell, 
  Trophy, 
  TrendingUp, 
  Minus, 
  TrendingDown, 
  Check, 
  Flame, 
  Moon,
  Trash2,
  MapPin,
  Brain
} from 'lucide-react';
import { api } from '../../services/api';
import { WorkoutSession } from '../../types';
import { Modal } from '../common/Modal';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { OverloadBadge } from '../common/OverloadBadge';
import { formatWeight } from '../../utils/smartOverload';

interface WorkoutDetailModalProps {
  sessionId: number | null;
  onClose: () => void;
  onSessionDeleted?: () => void;
}

export const WorkoutDetailModal: React.FC<WorkoutDetailModalProps> = ({
  sessionId,
  onClose,
  onSessionDeleted,
}) => {
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  useEffect(() => {
    if (!sessionId) return;
    const fetchSession = async () => {
      try {
        setLoading(true);
        const data = await api.getWorkout(sessionId);
        setSession(data);
      } catch (err) {
        console.error('Failed to load session details:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchSession();
  }, [sessionId]);

  const handleDelete = async () => {
    if (!sessionId) return;
    try {
      setDeleting(true);
      await api.deleteWorkout(sessionId);
      if (onSessionDeleted) onSessionDeleted();
      onClose();
    } catch (err: any) {
      alert(`Error deleting workout: ${err.message}`);
    } finally {
      setDeleting(false);
    }
  };

  if (!sessionId) return null;

  return (
    <Modal
      isOpen={!!sessionId}
      onClose={onClose}
      title={session ? `${session.workout_type} Workout Details` : 'Workout Details'}
      maxWidth="lg"
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <div className="animate-spin w-6 h-6 border-2 border-tracker-accent border-t-transparent rounded-full" />
          <p className="text-xs text-tracker-textMuted">Loading performance records...</p>
        </div>
      ) : session ? (
        <div className="space-y-5">
          {/* Top Session Stats Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            <div className="p-3.5 rounded-xl bg-tracker-bg border border-tracker-border space-y-1">
              <span className="type-kicker text-tracker-textDim block">Date</span>
              <span className="text-sm font-semibold text-tracker-text font-mono-numbers block">{session.workout_date}</span>
              {session.location && (
                <span className="inline-flex items-center gap-1 text-[11px] text-tracker-accent font-semibold">
                  <MapPin className="w-3 h-3" /> {session.location}
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-tracker-bg border border-tracker-border space-y-1">
              <span className="type-kicker text-tracker-textDim block">Volume Load</span>
              <span className="font-display text-base font-bold text-tracker-accent font-mono-numbers block">
                {(session.total_volume || 0).toLocaleString()} kg
              </span>
              <span className="text-[11px] text-tracker-textDim font-mono-numbers block">
                {session.total_reps || 0} reps
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-tracker-bg border border-tracker-border space-y-1">
              <span className="type-kicker text-tracker-textDim block">Duration</span>
              <span className="text-sm font-semibold text-tracker-text font-mono-numbers block">
                {session.duration_minutes ? `${session.duration_minutes} min` : 'Untimed'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-tracker-bg border border-tracker-border space-y-1">
              <span className="type-kicker text-tracker-textDim block">PRs / Overloaded</span>
              <span className="font-display text-base font-bold text-amber-300 font-mono-numbers block">
                {session.improvements?.pr_count || 0} 🏆 · {session.improvements?.improved_count || 0} ↑
              </span>
            </div>
          </div>

          {/* Exercise Logs Breakdown */}
          {session.exercise_logs && session.exercise_logs.length > 0 ? (
            <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
              {session.exercise_logs.map((elog, idx) => {
                const comparison = elog.comparison;
                const totalReps = elog.sets?.reduce((sum, s) => sum + s.repetitions, 0) || 0;

                return (
                  <div
                    key={elog.id || idx}
                    className="p-4 rounded-xl bg-tracker-bg/80 border border-tracker-border space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-tracker-surface text-xs font-bold text-tracker-accent flex items-center justify-center border border-tracker-border">
                          {idx + 1}
                        </span>
                        <h4 className="text-[15px] font-bold text-tracker-text">
                          {elog.exercise_name}
                        </h4>
                        <Badge variant="default" size="sm">
                          {elog.muscle_group}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs sm:text-[13px] font-mono-numbers">
                        <span className="font-bold text-tracker-accent">{formatWeight(elog.weight_used)} kg</span>
                        <span className="text-tracker-textDim">•</span>
                        <span className="font-extrabold text-tracker-text">{totalReps} reps</span>
                        {elog.volume_load !== undefined && elog.volume_load > 0 && (
                          <>
                            <span className="text-tracker-textDim">•</span>
                            <span className="text-tracker-textMuted">{formatWeight(elog.volume_load)} kg vol</span>
                          </>
                        )}
                        {elog.estimated_1rm !== undefined && elog.estimated_1rm > 0 && (
                          <>
                            <span className="text-tracker-textDim">•</span>
                            <span className="text-tracker-textDim">1RM {formatWeight(elog.estimated_1rm)} kg</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Sets representation */}
                    <div className="flex flex-wrap items-center gap-2">
                      {elog.sets?.map((s) => (
                        <div
                          key={s.set_number}
                          className="px-3 py-1.5 rounded-lg bg-tracker-surface border border-tracker-border/70 text-xs"
                        >
                          <span className="text-tracker-textDim mr-1">#{s.set_number}</span>
                          <span className="font-extrabold text-tracker-text font-mono-numbers text-sm">{s.repetitions}</span>
                          <span className="text-tracker-textDim ml-0.5">r</span>
                        </div>
                      ))}
                    </div>

                    {/* Smart Progressive Overload Comparison Tag */}
                    {comparison && (
                      <div className="pt-2.5 border-t border-tracker-border/40 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <OverloadBadge comparison={comparison} />

                          {comparison.previous_total_reps !== undefined && (
                            <span className="text-xs text-tracker-textDim font-mono-numbers">
                              Prior: {formatWeight(comparison.previous_weight ?? 0)} kg × {comparison.previous_total_reps}r ({comparison.previous_date})
                            </span>
                          )}
                        </div>
                        {comparison.verdict_detail && comparison.performance_state !== 'first_time' && (
                          <p className="text-[11px] text-tracker-textMuted flex items-start gap-1.5 leading-relaxed">
                            <Brain className="w-3.5 h-3.5 text-tracker-accent shrink-0 mt-0.5" />
                            <span>{comparison.verdict_detail}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : session.workout_type.toLowerCase() === 'rest' ? (
            <div className="text-center py-8 text-tracker-textMuted">
              <Moon className="w-8 h-8 text-purple-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-tracker-text">Rest & Recovery Logged</p>
              <p className="text-xs text-tracker-textDim">Scheduled rest day taken.</p>
            </div>
          ) : (
            <p className="text-xs text-tracker-textMuted text-center py-6">No exercises recorded in this session.</p>
          )}

          {session.notes && (
            <div className="p-3 rounded-xl bg-tracker-bg border border-tracker-border text-xs">
              <span className="text-tracker-textDim font-bold block mb-1">Notes:</span>
              <p className="text-tracker-text">{session.notes}</p>
            </div>
          )}

          {/* Delete action */}
          <div className="flex items-center justify-between pt-3 border-t border-tracker-border/70">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-300">Delete this record?</span>
                <Button variant="danger" size="sm" onClick={handleDelete} loading={deleting}>
                  Yes, Delete
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="text-xs text-tracker-textDim hover:text-red-300 flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete session
              </button>
            )}

            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
