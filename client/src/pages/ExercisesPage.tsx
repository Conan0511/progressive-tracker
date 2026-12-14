import React, { useEffect, useState } from 'react';
import { 
  Dumbbell, 
  Plus, 
  Search, 
  Edit2, 
  Trash2, 
  Trophy, 
  Calendar, 
  Check, 
  AlertCircle,
  Eye,
  SlidersHorizontal
} from 'lucide-react';
import { api } from '../services/api';
import { Exercise, MuscleGroup, WorkoutTemplate } from '../types';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { PageHeader } from '../components/common/PageHeader';
import { formatDaysAgo } from '../utils/date';

interface ExercisesPageProps {
  onViewExerciseProgress: (exerciseId: number) => void;
}

export const ExercisesPage: React.FC<ExercisesPageProps> = ({ onViewExerciseProgress }) => {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedMuscle, setSelectedMuscle] = useState<string>('All');
  
  // Create / Edit modal state
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    muscle_group: 'Biceps' as MuscleGroup,
    default_weight: 10,
    target_min_reps: 8,
    target_max_reps: 12,
    notes: '',
  });

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<Exercise | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const muscleGroups: (MuscleGroup | 'All')[] = [
    'All',
    'Biceps',
    'Triceps',
    'Shoulders',
    'Forearms',
    'Back',
    'Legs',
    'Chest',
    'Other',
  ];

  const loadExercises = async () => {
    try {
      setLoading(true);
      const [exData, tplData] = await Promise.all([
        api.getExercises(),
        api.getTemplates(),
      ]);
      setExercises(exData);
      setTemplates(tplData);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load exercises');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExercises();
  }, []);

  const openCreateModal = () => {
    setEditingExercise(null);
    setFormData({
      name: '',
      muscle_group: selectedMuscle !== 'All' ? (selectedMuscle as MuscleGroup) : 'Biceps',
      default_weight: 10,
      target_min_reps: 8,
      target_max_reps: 12,
      notes: '',
    });
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (ex: Exercise) => {
    setEditingExercise(ex);
    setFormData({
      name: ex.name,
      muscle_group: ex.muscle_group,
      default_weight: ex.default_weight,
      target_min_reps: ex.target_min_reps,
      target_max_reps: ex.target_max_reps,
      notes: ex.notes || '',
    });
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!formData.name.trim()) {
      setErrorMsg('Exercise name is required.');
      return;
    }

    if (formData.target_min_reps <= 0 || formData.target_max_reps < formData.target_min_reps) {
      setErrorMsg('Target max reps must be greater than or equal to min reps.');
      return;
    }

    try {
      if (editingExercise) {
        await api.updateExercise(editingExercise.id, formData);
        setSuccessMsg(`"${formData.name}" updated successfully.`);
      } else {
        await api.createExercise(formData);
        setSuccessMsg(`"${formData.name}" created successfully.`);
      }
      setIsModalOpen(false);
      loadExercises();
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save exercise');
    }
  };

  const handleDeleteExercise = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteExercise(deleteTarget.id);
      setSuccessMsg(`"${deleteTarget.name}" deleted.`);
      setDeleteTarget(null);
      loadExercises();
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      alert(err.message);
      setDeleteTarget(null);
    }
  };

  const filteredExercises = exercises.filter(e => {
    const matchesSearch = e.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesMuscle = selectedMuscle === 'All' || e.muscle_group === selectedMuscle;
    return matchesSearch && matchesMuscle;
  });

  const getMuscleCount = (group: MuscleGroup | 'All') =>
    group === 'All' ? exercises.length : exercises.filter(e => e.muscle_group === group).length;

  const getStatusPill = (ex: Exercise) => {
    const last = ex.last_performance;
    if (!last || last.total_reps <= 0) {
      return {
        label: 'Baseline',
        className: 'bg-tracker-surfaceLight text-tracker-textDim border-tracker-border/60',
      };
    }
    const allHitMax = last.sets.length > 0 && last.sets.every((s) => s.repetitions >= ex.target_max_reps);
    if (allHitMax) {
      return {
        label: 'Target Hit',
        className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
      };
    }
    if (ex.personal_record_reps && last.total_reps >= ex.personal_record_reps) {
      return {
        label: 'Gaining · PR',
        className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      };
    }
    return {
      label: 'Building',
      className: 'bg-amber-500/12 text-amber-300 border-amber-500/30',
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        kicker="Exercise Library"
        title="Exercise Management"
        description="Manage your lifts, dumbbell weights, and target rep ranges."
        icon={<Dumbbell className="w-6 h-6" />}
        action={
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="w-4 h-4" />}
            onClick={openCreateModal}
          >
            Add New Exercise
          </Button>
        }
      />

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-700/50 text-emerald-300 text-sm flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <Card className="p-4">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Search box */}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-tracker-textDim" />
            <input
              type="text"
              placeholder="Search exercises..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-tracker-bg border border-tracker-border rounded-xl pl-9 pr-3 py-2.5 text-sm text-tracker-text placeholder:text-tracker-textDim focus:outline-none focus:border-tracker-accent"
            />
          </div>

          {/* Muscle Group Pill Filters with Counts (lifttrace inspired) */}
          <div className="flex flex-wrap items-center gap-1.5 w-full md:w-auto">
            {muscleGroups.map((group) => {
              const isSelected = selectedMuscle === group;
              const count = getMuscleCount(group);
              if (group !== 'All' && count === 0) return null;
              return (
                <button
                  key={group}
                  onClick={() => setSelectedMuscle(group)}
                  className={`
                    px-3 py-1.5 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1.5
                    ${isSelected 
                      ? 'bg-tracker-accent text-tracker-accentText font-bold shadow-sm' 
                      : 'bg-tracker-bg text-tracker-textMuted hover:text-tracker-text border border-tracker-border/60'
                    }
                  `}
                >
                  <span>{group}</span>
                  <span
                    className={`text-[10px] font-mono-numbers px-1.5 py-0.5 rounded-md ${
                      isSelected
                        ? 'bg-black/15 text-tracker-accentText'
                        : 'bg-tracker-surfaceLight text-tracker-textDim'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Exercises Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[30vh] gap-3">
          <div className="animate-spin w-8 h-8 border-3 border-tracker-accent border-t-transparent rounded-full" />
          <p className="text-sm text-tracker-textMuted">Loading exercises...</p>
        </div>
      ) : filteredExercises.length > 0 ? (
        <div className="surface-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
          <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-tracker-textDim bg-[#0F1117]/60">
            <div className="col-span-4">Exercise</div>
            <div className="col-span-2">Weight / Range</div>
            <div className="col-span-3">Last Session</div>
            <div className="col-span-1 text-right">PR</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>

          {filteredExercises.map((ex) => {
            const statusPill = getStatusPill(ex);
            return (
              <div
                key={ex.id}
                className="px-4 py-3.5 hover:bg-tracker-surfaceLight/40 transition-colors grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-4 min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-[14px] font-medium text-tracker-text truncate">
                      {ex.name}
                    </h3>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${statusPill.className}`}>
                      {statusPill.label}
                    </span>
                  </div>
                  <p className="text-xs text-tracker-textDim">
                    {ex.muscle_group}
                    {ex.notes ? ` · ${ex.notes}` : ''}
                  </p>
                </div>

                <div className="md:col-span-2 font-mono-numbers text-xs text-tracker-textMuted">
                  <span className="text-tracker-text font-medium">{ex.default_weight} kg</span>
                  <span className="text-tracker-textDim ml-1.5">({ex.target_min_reps}–{ex.target_max_reps}r)</span>
                </div>

                <div className="md:col-span-3 font-mono-numbers text-xs text-tracker-textMuted">
                  {ex.last_performance ? (
                    <div>
                      <span className="text-tracker-text">
                        {ex.last_performance.sets.map((s) => s.repetitions).join(' · ')}
                      </span>
                      <span className="text-tracker-textDim ml-1.5">
                        ({ex.last_performance.total_reps}r · {formatDaysAgo(ex.last_performance.workout_date)})
                      </span>
                    </div>
                  ) : (
                    <span className="text-tracker-textDim">No logs yet</span>
                  )}
                </div>

                <div className="md:col-span-1 md:text-right font-mono-numbers text-xs">
                  {ex.personal_record_reps ? (
                    <span className="font-semibold text-tracker-text">{ex.personal_record_reps} r</span>
                  ) : (
                    <span className="text-tracker-textDim">—</span>
                  )}
                </div>

                <div className="md:col-span-2 flex items-center md:justify-end gap-2">
                  <button
                    onClick={() => onViewExerciseProgress(ex.id)}
                    className="text-xs text-tracker-textMuted hover:text-tracker-text px-2 py-1 rounded-md hover:bg-tracker-surfaceLight transition-colors"
                  >
                    Progress
                  </button>
                  <button
                    onClick={() => openEditModal(ex)}
                    className="p-1.5 rounded-md text-tracker-textDim hover:text-tracker-text hover:bg-tracker-surfaceLight transition-colors"
                    title="Edit exercise"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(ex)}
                    className="p-1.5 rounded-md text-tracker-textDim hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete exercise"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="text-center py-12">
          <Dumbbell className="w-10 h-10 text-tracker-textDim mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-bold text-tracker-text mb-1">No exercises found</h3>
          <p className="text-xs text-tracker-textMuted max-w-sm mx-auto mb-4">
            No exercises match your current search or muscle filter.
          </p>
          <Button variant="secondary" size="sm" onClick={openCreateModal}>
            Create New Exercise
          </Button>
        </Card>
      )}

      {/* Add / Edit Exercise Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingExercise ? 'Edit Exercise' : 'Create New Exercise'}
        maxWidth="md"
      >
        <form onSubmit={handleSaveExercise} className="space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-700/50 text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="text-tracker-textDim uppercase font-bold block mb-1">
              Exercise Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Incline Dumbbell Curl"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-tracker-bg border border-tracker-border rounded-xl px-3 py-2 text-sm text-tracker-text focus:outline-none focus:border-tracker-accent"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-tracker-textDim uppercase font-bold block mb-1">
                Muscle Group
              </label>
              <select
                value={formData.muscle_group}
                onChange={(e) => setFormData({ ...formData, muscle_group: e.target.value as MuscleGroup })}
                className="w-full bg-tracker-bg border border-tracker-border rounded-xl px-3 py-2 text-xs text-tracker-text focus:outline-none focus:border-tracker-accent"
              >
                {muscleGroups.filter(g => g !== 'All').map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-tracker-textDim uppercase font-bold block mb-1">
                Default Weight (kg)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                required
                value={formData.default_weight}
                onChange={(e) => {
                  const raw = e.target.value;
                  setFormData({
                    ...formData,
                    default_weight: raw === '' ? 0 : Math.max(0, parseFloat(raw) || 0),
                  });
                }}
                className="w-full bg-tracker-bg border border-tracker-border rounded-xl px-3 py-2 text-xs text-tracker-text font-mono-numbers focus:outline-none focus:border-tracker-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-tracker-textDim uppercase font-bold block mb-1">
                Target Min Reps
              </label>
              <input
                type="number"
                min="1"
                max="50"
                required
                value={formData.target_min_reps}
                onChange={(e) => setFormData({ ...formData, target_min_reps: parseInt(e.target.value, 10) || 1 })}
                className="w-full bg-tracker-bg border border-tracker-border rounded-xl px-3 py-2 text-xs text-tracker-text font-mono-numbers focus:outline-none focus:border-tracker-accent"
              />
            </div>

            <div>
              <label className="text-tracker-textDim uppercase font-bold block mb-1">
                Target Max Reps
              </label>
              <input
                type="number"
                min="1"
                max="50"
                required
                value={formData.target_max_reps}
                onChange={(e) => setFormData({ ...formData, target_max_reps: parseInt(e.target.value, 10) || 1 })}
                className="w-full bg-tracker-bg border border-tracker-border rounded-xl px-3 py-2 text-xs text-tracker-text font-mono-numbers focus:outline-none focus:border-tracker-accent"
              />
            </div>
          </div>

          <div>
            <label className="text-tracker-textDim uppercase font-bold block mb-1">
              Technique / Cue Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Strict tempo, full stretch at bottom, squeeze at peak"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full bg-tracker-bg border border-tracker-border rounded-xl p-2.5 text-xs text-tracker-text placeholder:text-tracker-textDim focus:outline-none focus:border-tracker-accent resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-tracker-border/60">
            <Button variant="secondary" size="sm" type="button" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit">
              {editingExercise ? 'Save Changes' : 'Create Exercise'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Confirm Deletion"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-tracker-textMuted">
            Are you sure you want to delete <strong className="text-tracker-text">"{deleteTarget?.name}"</strong>?
          </p>
          <p className="text-xs text-tracker-textDim">
            Exercises with recorded workout history cannot be deleted to preserve your historical progressive overload records.
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={handleDeleteExercise}>
              Delete Exercise
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
