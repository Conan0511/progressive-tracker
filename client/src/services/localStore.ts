import {
  DashboardSummary,
  DashboardTemplateSummary,
  Exercise,
  ExerciseLog,
  ExercisePreviousResponse,
  ExerciseStats,
  LocationBenchmark,
  MuscleGroup,
  OverloadComparison,
  ScheduledWorkoutItem,
  SessionStatus,
  TemplateExerciseItem,
  WeightBenchmark,
  WorkoutSession,
  WorkoutTemplate,
} from '../types';
import { getDaysAgoNumber, getLocalDateString } from '../utils/date';
import {
  calculateExerciseMetrics,
  evaluateSmartOverload,
  PerformanceSnapshot,
} from '../utils/smartOverload';

const STORAGE_KEY = 'progressive_tracker_store_v1';

function parseWeight(value: unknown, fallback = 10): number {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}

interface StoredTemplateExercise {
  template_id: number;
  exercise_id: number;
  exercise_order: number;
  default_sets: number;
}

interface StoredSetLog {
  id: number;
  exercise_log_id: number;
  set_number: number;
  repetitions: number;
}

interface StoredExerciseLog {
  id: number;
  session_id: number;
  exercise_id: number;
  weight_used: number;
  exercise_order: number;
  notes?: string | null;
}

interface StoredSession {
  id: number;
  template_id?: number | null;
  workout_type: string;
  workout_date: string;
  started_at?: string | null;
  completed_at?: string | null;
  duration_minutes?: number | null;
  status: SessionStatus;
  location?: string | null;
  notes?: string | null;
  created_at: string;
}

interface StoredTemplate {
  id: number;
  name: string;
  description?: string | null;
  created_at: string;
}

interface StoredScheduleItem {
  id: number;
  cycle_order: number;
  workout_type: string;
  template_id: number | null;
}

interface StoreState {
  user: { id: number; username: string };
  exercises: Exercise[];
  templates: StoredTemplate[];
  template_exercises: StoredTemplateExercise[];
  scheduled_workouts: StoredScheduleItem[];
  workout_sessions: StoredSession[];
  exercise_logs: StoredExerciseLog[];
  set_logs: StoredSetLog[];
  nextIds: {
    exercise: number;
    template: number;
    schedule: number;
    session: number;
    exerciseLog: number;
    setLog: number;
  };
}

function createInitialState(): StoreState {
  const now = new Date().toISOString();
  return {
    user: { id: 1, username: 'Athlete' },
    exercises: [
      { id: 1, name: 'Preacher Curls', muscle_group: 'Biceps', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Arms workout exercise 1', created_at: now },
      { id: 2, name: 'Skull Crushers', muscle_group: 'Triceps', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Arms workout exercise 2', created_at: now },
      { id: 3, name: 'Front Raise', muscle_group: 'Shoulders', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Arms workout exercise 3', created_at: now },
      { id: 4, name: 'Lateral Raise', muscle_group: 'Shoulders', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Arms workout exercise 4', created_at: now },
      { id: 5, name: 'Wide Dumbell Row', muscle_group: 'Back', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Back workout exercise 1', created_at: now },
      { id: 6, name: 'Close Dumbell row', muscle_group: 'Back', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Back workout exercise 2', created_at: now },
      { id: 7, name: 'Shrugs', muscle_group: 'Back', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Back workout exercise 3', created_at: now },
      { id: 8, name: 'RDL', muscle_group: 'Legs', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Legs workout exercise 1', created_at: now },
      { id: 9, name: 'Squats', muscle_group: 'Legs', default_weight: 10, target_min_reps: 8, target_max_reps: 12, notes: 'Legs workout exercise 2', created_at: now },
    ],
    templates: [
      { id: 1, name: 'Arms', description: 'Preacher Curls, Skull Crushers, Front Raise, Lateral Raise', created_at: now },
      { id: 2, name: 'Back', description: 'Wide Dumbell Row, Close Dumbell row, Shrugs', created_at: now },
      { id: 3, name: 'Legs', description: 'RDL, Squats', created_at: now },
    ],
    template_exercises: [
      { template_id: 1, exercise_id: 1, exercise_order: 1, default_sets: 3 },
      { template_id: 1, exercise_id: 2, exercise_order: 2, default_sets: 3 },
      { template_id: 1, exercise_id: 3, exercise_order: 3, default_sets: 3 },
      { template_id: 1, exercise_id: 4, exercise_order: 4, default_sets: 3 },
      { template_id: 2, exercise_id: 5, exercise_order: 1, default_sets: 3 },
      { template_id: 2, exercise_id: 6, exercise_order: 2, default_sets: 3 },
      { template_id: 2, exercise_id: 7, exercise_order: 3, default_sets: 3 },
      { template_id: 3, exercise_id: 8, exercise_order: 1, default_sets: 3 },
      { template_id: 3, exercise_id: 9, exercise_order: 2, default_sets: 3 },
    ],
    scheduled_workouts: [
      { id: 1, cycle_order: 1, workout_type: 'Arms', template_id: 1 },
      { id: 2, cycle_order: 2, workout_type: 'Back', template_id: 2 },
      { id: 3, cycle_order: 3, workout_type: 'Legs', template_id: 3 },
      { id: 4, cycle_order: 4, workout_type: 'Rest', template_id: null },
      { id: 5, cycle_order: 5, workout_type: 'Arms', template_id: 1 },
      { id: 6, cycle_order: 6, workout_type: 'Back', template_id: 2 },
    ],
    workout_sessions: [],
    exercise_logs: [],
    set_logs: [],
    nextIds: {
      exercise: 10,
      template: 4,
      schedule: 7,
      session: 1,
      exerciseLog: 1,
      setLog: 1,
    },
  };
}

function loadState(): StoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed && Array.isArray(parsed.exercises) && Array.isArray(parsed.templates)) {
        return parsed;
      }
    }
  } catch {
    // Ignore corrupt localStorage and re-seed cleanly
  }
  const initial = createInitialState();
  saveState(initial);
  return initial;
}

function saveState(state: StoreState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function nextIdFromItems(items: { id?: number }[]): number {
  return (
    items.reduce((max, item) => {
      const id = typeof item.id === 'number' && Number.isFinite(item.id) ? item.id : 0;
      return id > max ? id : max;
    }, 0) + 1
  );
}

function getNextCycleIndex(
  schedule: { workout_type: string }[],
  recentSessionsDesc: { workout_type: string }[]
): number {
  if (schedule.length === 0 || recentSessionsDesc.length === 0) return 0;

  const recentAsc = [...recentSessionsDesc].reverse().map(s => s.workout_type.toLowerCase());
  const cycleTypes = schedule.map(s => s.workout_type.toLowerCase());
  const n = cycleTypes.length;

  const maxLen = Math.min(recentAsc.length, n);
  for (let len = maxLen; len >= 1; len--) {
    const suffix = recentAsc.slice(recentAsc.length - len);
    for (let endIdx = 0; endIdx < n; endIdx++) {
      let matches = true;
      for (let k = 0; k < len; k++) {
        const cycleIdx = ((endIdx - (len - 1 - k)) % n + n) % n;
        if (cycleTypes[cycleIdx] !== suffix[k]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        return (endIdx + 1) % n;
      }
    }
  }
  return 0;
}

function sortSessionsDesc(sessions: StoredSession[]): StoredSession[] {
  return [...sessions].sort((a, b) => {
    if (a.workout_date !== b.workout_date) {
      return b.workout_date.localeCompare(a.workout_date);
    }
    return b.id - a.id;
  });
}

function sortSessionsAsc(sessions: StoredSession[]): StoredSession[] {
  return [...sessions].sort((a, b) => {
    if (a.workout_date !== b.workout_date) {
      return a.workout_date.localeCompare(b.workout_date);
    }
    return a.id - b.id;
  });
}

function getSetsForLog(state: StoreState, exerciseLogId: number): { set_number: number; repetitions: number }[] {
  return state.set_logs
    .filter(s => s.exercise_log_id === exerciseLogId)
    .sort((a, b) => a.set_number - b.set_number)
    .map(s => ({ set_number: s.set_number, repetitions: s.repetitions }));
}

function getExerciseIntelligence(state: StoreState, exerciseId: number, beforeSessionId?: number) {
  const sessionById = new Map(state.workout_sessions.map(s => [s.id, s]));
  const boundary = beforeSessionId ? sessionById.get(beforeSessionId) || null : null;

  const matchingLogs = state.exercise_logs
    .map(el => ({ el, session: sessionById.get(el.session_id) }))
    .filter((item): item is { el: StoredExerciseLog; session: StoredSession } => {
      if (!item.session || item.session.status !== 'completed') return false;
      if (item.el.exercise_id !== exerciseId) return false;
      if (boundary) {
        return (
          item.session.workout_date < boundary.workout_date ||
          (item.session.workout_date === boundary.workout_date && item.session.id < boundary.id)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (a.session.workout_date !== b.session.workout_date) {
        return a.session.workout_date.localeCompare(b.session.workout_date);
      }
      return a.session.id - b.session.id;
    });

  let bestReps = 0;
  let bestVolume = 0;
  let bestE1RM = 0;
  const weightMap = new Map<number, WeightBenchmark>();
  const locationMap = new Map<string, LocationBenchmark>();
  let latestSnapshot: PerformanceSnapshot | null = null;

  for (const { el, session } of matchingLogs) {
    const sets = getSetsForLog(state, el.id);
    const metrics = calculateExerciseMetrics(el.weight_used, sets);
    const lastSetReps = sets.length > 0 ? sets[sets.length - 1].repetitions : null;

    if (metrics.total_reps > bestReps) bestReps = metrics.total_reps;
    if (metrics.volume_load > bestVolume) bestVolume = metrics.volume_load;
    if (metrics.estimated_1rm > bestE1RM) bestE1RM = metrics.estimated_1rm;

    const weightKey = Math.round(el.weight_used * 100) / 100;
    const prevWeightEntry = weightMap.get(weightKey);
    weightMap.set(weightKey, {
      weight_used: el.weight_used,
      session_id: session.id,
      workout_date: session.workout_date,
      location: session.location || null,
      sets,
      total_reps: metrics.total_reps,
      best_total_reps: Math.max(prevWeightEntry?.best_total_reps || 0, metrics.total_reps),
      volume_load: metrics.volume_load,
      estimated_1rm: metrics.estimated_1rm,
    });

    if (session.location && session.location.trim().length > 0) {
      const locKey = session.location.trim().toLowerCase();
      locationMap.set(locKey, {
        location: session.location.trim(),
        session_id: session.id,
        workout_date: session.workout_date,
        weight_used: el.weight_used,
        sets,
        total_reps: metrics.total_reps,
        volume_load: metrics.volume_load,
        estimated_1rm: metrics.estimated_1rm,
      });
    }

    latestSnapshot = {
      session_id: session.id,
      workout_date: session.workout_date,
      weight_used: el.weight_used,
      location: session.location || null,
      sets,
      total_reps: metrics.total_reps,
      last_set_reps: lastSetReps,
      volume_load: metrics.volume_load,
      estimated_1rm: metrics.estimated_1rm,
    };
  }

  return {
    previous: latestSnapshot,
    bestReps,
    bestVolume,
    bestE1RM,
    weightMap,
    weightBenchmarks: Array.from(weightMap.values()).sort((a, b) => a.weight_used - b.weight_used),
    locationBenchmarks: Array.from(locationMap.values()).sort((a, b) => a.location.localeCompare(b.location)),
  };
}

function getPreviousPerformance(state: StoreState, exerciseId: number, beforeSessionId?: number) {
  return getExerciseIntelligence(state, exerciseId, beforeSessionId).previous;
}

function getPersonalRecord(state: StoreState, exerciseId: number, beforeSessionId?: number): number {
  return getExerciseIntelligence(state, exerciseId, beforeSessionId).bestReps;
}

function analyzeExercisePerformance(
  state: StoreState,
  exerciseId: number,
  currentWeight: number,
  currentSets: { set_number: number; repetitions: number }[],
  currentSessionId?: number
): OverloadComparison {
  const exercise = state.exercises.find(e => e.id === exerciseId);
  if (!exercise) {
    throw new Error(`Exercise with ID ${exerciseId} not found`);
  }

  const intel = getExerciseIntelligence(state, exerciseId, currentSessionId);
  const weightKey = Math.round(currentWeight * 100) / 100;
  const sameWeightPrevious = intel.weightMap.get(weightKey) || null;

  const smart = evaluateSmartOverload({
    currentWeight,
    currentSets,
    targetMinReps: exercise.target_min_reps,
    targetMaxReps: exercise.target_max_reps,
    previous: intel.previous,
    sameWeightPrevious,
    previousBestReps: intel.bestReps,
    previousBestVolume: intel.bestVolume,
    previousBestE1RM: intel.bestE1RM,
  });

  return {
    exercise_id: exercise.id,
    exercise_name: exercise.name,
    muscle_group: exercise.muscle_group,
    target_min_reps: exercise.target_min_reps,
    target_max_reps: exercise.target_max_reps,
    current_weight: currentWeight,
    current_sets: currentSets,
    previous_weight: intel.previous?.weight_used,
    previous_date: intel.previous?.workout_date,
    previous_location: intel.previous?.location ?? null,
    previous_sets: intel.previous?.sets,
    previous_total_reps: intel.previous?.total_reps,
    previous_last_set_reps: intel.previous?.last_set_reps ?? undefined,
    ...smart,
  };
}

function hydrateTemplate(state: StoreState, tpl: StoredTemplate): WorkoutTemplate {
  const exercises: TemplateExerciseItem[] = state.template_exercises
    .filter(te => te.template_id === tpl.id)
    .sort((a, b) => a.exercise_order - b.exercise_order)
    .map(te => {
      const ex = state.exercises.find(e => e.id === te.exercise_id);
      if (!ex) return null;
      return {
        ...ex,
        exercise_order: te.exercise_order,
        default_sets: te.default_sets,
      };
    })
    .filter((item): item is TemplateExerciseItem => item !== null);

  return { ...tpl, exercises };
}

function summarizeSession(state: StoreState, session: StoredSession): WorkoutSession {
  const template = session.template_id
    ? state.templates.find(t => t.id === session.template_id)
    : undefined;
  const logs = state.exercise_logs.filter(el => el.session_id === session.id);

  let totalReps = 0;
  let totalVolume = 0;
  let totalSets = 0;
  for (const log of logs) {
    const sets = state.set_logs.filter(sl => sl.exercise_log_id === log.id);
    const logReps = sets.reduce((sum, s) => sum + s.repetitions, 0);
    totalSets += sets.length;
    totalReps += logReps;
    totalVolume += logReps * log.weight_used;
  }

  return {
    ...session,
    location: session.location || null,
    template_name: template?.name || null,
    total_reps: totalReps,
    total_volume: Math.round(totalVolume * 10) / 10,
    total_exercises: logs.length,
    total_sets: totalSets,
  };
}

export const localStore = {
  getDashboard(): DashboardSummary {
    const state = loadState();
    const today = new Date();
    const todayStr = getLocalDateString(today);
    const currentMonthPrefix = todayStr.substring(0, 7);

    const templateById = new Map(state.templates.map(t => [t.id, t]));
    const schedule = [...state.scheduled_workouts]
      .sort((a, b) => a.cycle_order - b.cycle_order)
      .map(sw => ({
        ...sw,
        template_name: sw.template_id ? templateById.get(sw.template_id)?.name || null : null,
      }));

    const todaySessions = sortSessionsDesc(
      state.workout_sessions.filter(ws => ws.workout_date === todayStr)
    );
    const todaySession = todaySessions[0] || null;

    const recentCycleSessions = sortSessionsDesc(
      state.workout_sessions.filter(ws => ws.status === 'completed' || ws.status === 'rest')
    ).slice(0, Math.max(schedule.length, 6));

    const targetIndex = getNextCycleIndex(schedule, recentCycleSessions);
    const currentCycleItem = schedule.length > 0 ? schedule[targetIndex] : null;

    const scheduleWithState: ScheduledWorkoutItem[] = schedule.map((item, idx) => ({
      ...item,
      is_current_day: idx === targetIndex,
      is_completed_today: todaySession
        ? todaySession.workout_type.toLowerCase() === item.workout_type.toLowerCase()
        : false,
    }));

    const activeSessions = state.workout_sessions.filter(
      ws => ws.status === 'completed' || ws.status === 'rest'
    );
    const completedSessions = state.workout_sessions.filter(ws => ws.status === 'completed');
    const completedIds = new Set(completedSessions.map(s => s.id));

    const totalWorkouts = activeSessions.length;
    const monthWorkouts = activeSessions.filter(ws => ws.workout_date.startsWith(currentMonthPrefix)).length;

    const completedLogs = state.exercise_logs.filter(el => completedIds.has(el.session_id));
    const logWeightById = new Map(completedLogs.map(el => [el.id, el.weight_used]));
    const completedLogIds = new Set(completedLogs.map(el => el.id));
    let totalRepsAllTime = 0;
    let totalVolumeAllTime = 0;
    for (const sl of state.set_logs) {
      if (!completedLogIds.has(sl.exercise_log_id)) continue;
      totalRepsAllTime += sl.repetitions;
      totalVolumeAllTime += sl.repetitions * (logWeightById.get(sl.exercise_log_id) || 0);
    }
    totalVolumeAllTime = Math.round(totalVolumeAllTime * 10) / 10;

    // Streak
    const datesSet = new Set(activeSessions.map(s => s.workout_date));
    let currentStreak = 0;
    if (datesSet.size > 0) {
      const checkDate = new Date(today);
      if (!datesSet.has(getLocalDateString(checkDate))) {
        checkDate.setDate(checkDate.getDate() - 1);
      }
      while (datesSet.has(getLocalDateString(checkDate))) {
        currentStreak++;
        checkDate.setDate(checkDate.getDate() - 1);
      }
    }

    const lastTrainingSession = sortSessionsDesc(completedSessions)[0] || null;

    let totalPersonalRecords = 0;
    const exerciseSnapshots: Exercise[] = [...state.exercises]
      .sort((a, b) => a.id - b.id)
      .map(ex => {
        const intel = getExerciseIntelligence(state, ex.id);
        const pr = intel.bestReps;
        if (pr > 0 || intel.bestE1RM > 0) totalPersonalRecords++;
        const prev = intel.previous;
        const timesPerformed = state.exercise_logs.filter(
          el => el.exercise_id === ex.id && completedIds.has(el.session_id)
        ).length;

        return {
          ...ex,
          times_performed: timesPerformed,
          personal_record_reps: pr,
          personal_record_volume: intel.bestVolume,
          personal_record_e1rm: intel.bestE1RM,
          weight_benchmarks: intel.weightBenchmarks,
          location_benchmarks: intel.locationBenchmarks,
          last_performance: prev
            ? {
                session_id: prev.session_id,
                workout_date: prev.workout_date,
                location: prev.location ?? null,
                days_ago: getDaysAgoNumber(prev.workout_date),
                weight_used: prev.weight_used,
                sets: prev.sets,
                total_reps: prev.total_reps,
                last_set_reps: prev.last_set_reps,
                volume_load: prev.volume_load,
                estimated_1rm: prev.estimated_1rm,
              }
            : null,
        };
      });

    const templates: DashboardTemplateSummary[] = [...state.templates]
      .sort((a, b) => a.id - b.id)
      .map(t => {
        const hydrated = hydrateTemplate(state, t);
        const matchingCompleted = sortSessionsDesc(
          completedSessions.filter(
            ws => ws.template_id === t.id || ws.workout_type.toLowerCase() === t.name.toLowerCase()
          )
        );
        const latestSplit = matchingCompleted[0];
        const latestSummary = latestSplit ? summarizeSession(state, latestSplit) : null;

        return {
          ...hydrated,
          last_performed_date: latestSplit?.workout_date || null,
          days_since_last: latestSplit ? getDaysAgoNumber(latestSplit.workout_date) : null,
          last_total_reps: latestSummary ? latestSummary.total_reps ?? 0 : null,
          sessions_count: matchingCompleted.length,
        };
      });

    const recentSessions = sortSessionsDesc(state.workout_sessions)
      .slice(0, 14)
      .map(s => summarizeSession(state, s));

    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const past14Dates: { day: string; date: string }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      past14Dates.push({ day: dayNames[d.getDay()], date: getLocalDateString(d) });
    }

    const sessionByDate = new Map<string, { workout_type: string; status: SessionStatus }>();
    for (const s of sortSessionsDesc(activeSessions).slice(0, 120)) {
      if (!sessionByDate.has(s.workout_date)) {
        sessionByDate.set(s.workout_date, { workout_type: s.workout_type, status: s.status });
      }
    }

    const consistencyList: {
      day: string;
      date: string;
      has_workout: boolean;
      workout_type?: string;
      status?: SessionStatus;
    }[] = past14Dates.map(({ day, date }) => {
      const match = sessionByDate.get(date);
      return {
        day,
        date,
        has_workout: Boolean(match),
        workout_type: match?.workout_type,
        status: match?.status,
      };
    });

    for (const [date, info] of sessionByDate.entries()) {
      if (!past14Dates.some(d => d.date === date)) {
        consistencyList.push({
          day: '',
          date,
          has_workout: true,
          workout_type: info.workout_type,
          status: info.status,
        });
      }
    }

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    const sixMonthsAgoStr = getLocalDateString(sixMonthsAgo);
    const monthlyMap = new Map<string, { workouts_count: number; total_reps: number; total_volume: number }>();

    for (const s of completedSessions) {
      if (s.workout_date < sixMonthsAgoStr) continue;
      const month = s.workout_date.substring(0, 7);
      const summary = summarizeSession(state, s);
      const current = monthlyMap.get(month) || { workouts_count: 0, total_reps: 0, total_volume: 0 };
      current.workouts_count += 1;
      current.total_reps += summary.total_reps || 0;
      current.total_volume += summary.total_volume || 0;
      monthlyMap.set(month, current);
    }

    const monthlyVolume = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, val]) => ({
        month,
        workouts_count: val.workouts_count,
        total_reps: val.total_reps,
        total_volume: Math.round(val.total_volume * 10) / 10,
      }));

    const recentRepTrends = sortSessionsDesc(completedSessions)
      .map(s => summarizeSession(state, s))
      .filter(s => (s.total_reps || 0) > 0)
      .slice(0, 15)
      .reverse()
      .map(s => ({
        id: s.id,
        date: s.workout_date,
        workout_date: s.workout_date,
        workout_type: s.workout_type,
        location: s.location || null,
        total_reps: s.total_reps || 0,
        total_volume: s.total_volume || 0,
      }));

    return {
      user: { username: state.user.username },
      today_schedule: currentCycleItem
        ? {
            cycle_order: currentCycleItem.cycle_order,
            workout_type: currentCycleItem.workout_type,
            template_id: currentCycleItem.template_id,
            template_name: currentCycleItem.template_name || undefined,
            is_rest: currentCycleItem.workout_type.toLowerCase() === 'rest',
            is_completed_today: !!todaySession,
          }
        : {
            cycle_order: 1,
            workout_type: 'Arms',
            template_id: 1,
            template_name: 'Arms',
            is_rest: false,
            is_completed_today: false,
          },
      schedule_cycle: scheduleWithState,
      stats: {
        total_workouts: totalWorkouts,
        workouts_this_month: monthWorkouts,
        current_streak: currentStreak,
        total_repetitions: totalRepsAllTime,
        total_volume: totalVolumeAllTime,
        total_personal_records: totalPersonalRecords,
        last_workout: lastTrainingSession
          ? {
              id: lastTrainingSession.id,
              workout_type: lastTrainingSession.workout_type,
              workout_date: lastTrainingSession.workout_date,
              days_ago: getDaysAgoNumber(lastTrainingSession.workout_date),
            }
          : null,
      },
      templates,
      exercise_snapshots: exerciseSnapshots,
      recent_sessions: recentSessions,
      weekly_consistency: consistencyList,
      monthly_volume: monthlyVolume,
      recent_rep_trends: recentRepTrends,
    };
  },

  getSchedule(): ScheduledWorkoutItem[] {
    const state = loadState();
    const templateById = new Map(state.templates.map(t => [t.id, t]));
    return [...state.scheduled_workouts]
      .sort((a, b) => a.cycle_order - b.cycle_order)
      .map(sw => {
        const tpl = sw.template_id ? templateById.get(sw.template_id) : undefined;
        return {
          ...sw,
          template_name: tpl?.name || null,
          template_description: tpl?.description || null,
        };
      });
  },

  getTodaySchedule() {
    const state = loadState();
    const schedule = this.getSchedule();
    if (schedule.length === 0) return null;

    const todayDate = getLocalDateString();
    const todaySession = sortSessionsDesc(
      state.workout_sessions.filter(ws => ws.workout_date === todayDate)
    )[0] || null;

    const recentSessions = sortSessionsDesc(
      state.workout_sessions.filter(ws => ws.status === 'completed' || ws.status === 'rest')
    ).slice(0, Math.max(schedule.length, 6));

    const targetIndex = getNextCycleIndex(schedule, recentSessions);
    const scheduledItem = schedule[targetIndex];

    return {
      scheduled_item: scheduledItem,
      cycle_order: scheduledItem.cycle_order,
      workout_type: scheduledItem.workout_type,
      template_id: scheduledItem.template_id,
      template_name: scheduledItem.template_name,
      is_rest: scheduledItem.workout_type.toLowerCase() === 'rest',
      completed_today: !!todaySession,
      today_session: todaySession,
    };
  },

  updateSchedule(items: { cycle_order: number; workout_type: string; template_id: number | null }[]): ScheduledWorkoutItem[] {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Valid schedule cycle items array is required.');
    }
    const state = loadState();
    state.scheduled_workouts = items.map((item, idx) => ({
      id: state.nextIds.schedule++,
      cycle_order: item.cycle_order || idx + 1,
      template_id: item.template_id || null,
      workout_type: item.workout_type || (item.template_id ? 'Workout' : 'Rest'),
    }));
    saveState(state);
    return this.getSchedule();
  },

  getTemplates(): WorkoutTemplate[] {
    const state = loadState();
    return [...state.templates]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(t => hydrateTemplate(state, t));
  },

  getTemplate(id: number): WorkoutTemplate {
    const state = loadState();
    const tpl = state.templates.find(t => t.id === id);
    if (!tpl) throw new Error('Workout template not found.');
    return hydrateTemplate(state, tpl);
  },

  createTemplate(data: Partial<WorkoutTemplate>): WorkoutTemplate {
    if (!data.name || typeof data.name !== 'string') {
      throw new Error('Template name is required.');
    }
    const state = loadState();
    const newTpl: StoredTemplate = {
      id: state.nextIds.template++,
      name: data.name.trim(),
      description: data.description ? data.description.trim() : null,
      created_at: new Date().toISOString(),
    };
    state.templates.push(newTpl);
    if (Array.isArray(data.exercises)) {
      data.exercises.forEach((ex: any, idx: number) => {
        state.template_exercises.push({
          template_id: newTpl.id,
          exercise_id: ex.exercise_id || ex.id,
          exercise_order: ex.exercise_order || idx + 1,
          default_sets: ex.default_sets || 3,
        });
      });
    }
    saveState(state);
    return hydrateTemplate(state, newTpl);
  },

  updateTemplate(id: number, data: Partial<WorkoutTemplate>): WorkoutTemplate {
    if (!data.name || typeof data.name !== 'string') {
      throw new Error('Template name is required.');
    }
    const state = loadState();
    const idx = state.templates.findIndex(t => t.id === id);
    if (idx === -1) throw new Error('Workout template not found.');

    state.templates[idx] = {
      ...state.templates[idx],
      name: data.name.trim(),
      description: data.description ? data.description.trim() : null,
    };
    if (Array.isArray(data.exercises)) {
      state.template_exercises = state.template_exercises.filter(te => te.template_id !== id);
      data.exercises.forEach((ex: any, exIdx: number) => {
        state.template_exercises.push({
          template_id: id,
          exercise_id: ex.exercise_id || ex.id,
          exercise_order: ex.exercise_order || exIdx + 1,
          default_sets: ex.default_sets || 3,
        });
      });
    }
    saveState(state);
    return hydrateTemplate(state, state.templates[idx]);
  },

  deleteTemplate(id: number): { message: string } {
    const state = loadState();
    const exists = state.templates.some(t => t.id === id);
    if (!exists) throw new Error('Template not found.');
    state.templates = state.templates.filter(t => t.id !== id);
    state.template_exercises = state.template_exercises.filter(te => te.template_id !== id);
    saveState(state);
    return { message: 'Template deleted successfully.' };
  },

  getExercises(muscleGroup?: string): Exercise[] {
    const state = loadState();
    const completedIds = new Set(
      state.workout_sessions.filter(ws => ws.status === 'completed').map(ws => ws.id)
    );
    const sessionById = new Map(state.workout_sessions.map(s => [s.id, s]));

    return state.exercises
      .filter(ex => !muscleGroup || muscleGroup === 'All' || ex.muscle_group === muscleGroup)
      .sort((a, b) => {
        if (a.muscle_group !== b.muscle_group) return a.muscle_group.localeCompare(b.muscle_group);
        return a.name.localeCompare(b.name);
      })
      .map(ex => {
        const logs = state.exercise_logs.filter(
          el => el.exercise_id === ex.id && completedIds.has(el.session_id)
        );
        const dates = logs
          .map(el => sessionById.get(el.session_id)?.workout_date)
          .filter((d): d is string => Boolean(d))
          .sort();
        const intel = getExerciseIntelligence(state, ex.id);
        const previous = intel.previous;

        return {
          ...ex,
          times_performed: logs.length,
          last_performed_date: dates.length > 0 ? dates[dates.length - 1] : null,
          personal_record_reps: intel.bestReps,
          personal_record_volume: intel.bestVolume,
          personal_record_e1rm: intel.bestE1RM,
          weight_benchmarks: intel.weightBenchmarks,
          location_benchmarks: intel.locationBenchmarks,
          last_performance: previous
            ? {
                session_id: previous.session_id,
                workout_date: previous.workout_date,
                location: previous.location ?? null,
                weight_used: previous.weight_used,
                sets: previous.sets,
                total_reps: previous.total_reps,
                last_set_reps: previous.last_set_reps,
                volume_load: previous.volume_load,
                estimated_1rm: previous.estimated_1rm,
              }
            : null,
        };
      });
  },

  getExercise(id: number, rangeDays?: number, location?: string): ExerciseStats {
    const state = loadState();
    const exercise = state.exercises.find(e => e.id === id);
    if (!exercise) throw new Error('Exercise not found');

    let minDateStr: string | null = null;
    if (rangeDays && rangeDays > 0) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - rangeDays);
      minDateStr = getLocalDateString(cutoff);
    }

    const sessionById = new Map(state.workout_sessions.map(s => [s.id, s]));
    const allLogs = state.exercise_logs
      .map(el => ({ el, session: sessionById.get(el.session_id) }))
      .filter((item): item is { el: StoredExerciseLog; session: StoredSession } => {
        if (!item.session || item.session.status !== 'completed') return false;
        if (item.el.exercise_id !== id) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.session.workout_date !== b.session.workout_date) {
          return a.session.workout_date.localeCompare(b.session.workout_date);
        }
        return a.session.id - b.session.id;
      });

    const filteredLogs = allLogs.filter(({ session }) => {
      if (minDateStr && session.workout_date < minDateStr) return false;
      if (location && location !== 'All') {
        if ((session.location || '').trim().toLowerCase() !== location.trim().toLowerCase()) {
          return false;
        }
      }
      return true;
    });

    const history = filteredLogs.map(({ el, session }) => {
      const sets = getSetsForLog(state, el.id);
      const metrics = calculateExerciseMetrics(el.weight_used, sets);
      return {
        session_id: session.id,
        date: session.workout_date,
        weight_used: el.weight_used,
        location: session.location || null,
        sets,
        total_reps: metrics.total_reps,
        volume_load: metrics.volume_load,
        estimated_1rm: metrics.estimated_1rm,
      };
    });

    const intel = getExerciseIntelligence(state, id);
    const totalSessions = history.length;
    const latest = totalSessions > 0 ? history[totalSessions - 1] : undefined;
    const previous = totalSessions > 1 ? history[totalSessions - 2] : undefined;

    const latestComparison = latest
      ? analyzeExercisePerformance(state, id, latest.weight_used, latest.sets, latest.session_id)
      : null;

    const locations = Array.from(
      new Set(allLogs.map(l => l.session.location?.trim()).filter((loc): loc is string => Boolean(loc)))
    ).sort();

    return {
      exercise,
      total_sessions_performed: totalSessions,
      personal_record_total_reps: intel.bestReps,
      personal_record_volume: intel.bestVolume,
      personal_record_e1rm: intel.bestE1RM,
      latest_performance: latest
        ? {
            date: latest.date,
            weight: latest.weight_used,
            location: latest.location,
            total_reps: latest.total_reps,
            volume_load: latest.volume_load,
            estimated_1rm: latest.estimated_1rm,
            sets: latest.sets,
          }
        : undefined,
      previous_performance: previous
        ? {
            date: previous.date,
            weight: previous.weight_used,
            location: previous.location,
            total_reps: previous.total_reps,
            volume_load: previous.volume_load,
            estimated_1rm: previous.estimated_1rm,
            sets: previous.sets,
          }
        : undefined,
      latest_comparison: latestComparison,
      weight_benchmarks: intel.weightBenchmarks,
      location_benchmarks: intel.locationBenchmarks,
      locations,
      history,
    };
  },

  getExercisePrevious(id: number, beforeSessionId?: number): ExercisePreviousResponse {
    const state = loadState();
    const intel = getExerciseIntelligence(state, id, beforeSessionId);
    return {
      previous: intel.previous,
      personal_record: intel.bestReps,
      personal_record_volume: intel.bestVolume,
      personal_record_e1rm: intel.bestE1RM,
      weight_benchmarks: intel.weightBenchmarks,
      location_benchmarks: intel.locationBenchmarks,
    };
  },

  createExercise(data: Partial<Exercise>): Exercise {
    if (!data.name || !data.muscle_group) {
      throw new Error('Exercise name and muscle group are required.');
    }
    const state = loadState();
    const trimmedName = data.name.trim();
    if (state.exercises.some(e => e.name.toLowerCase() === trimmedName.toLowerCase())) {
      throw new Error('An exercise with this name already exists.');
    }

    const minReps = Number(data.target_min_reps) || 8;
    const maxReps = Number(data.target_max_reps) || 12;
    const weight = parseWeight(data.default_weight, 10);

    if (minReps <= 0 || maxReps < minReps) {
      throw new Error('Target max reps must be greater than or equal to min reps.');
    }

    const created: Exercise = {
      id: state.nextIds.exercise++,
      name: trimmedName,
      muscle_group: data.muscle_group as MuscleGroup,
      default_weight: weight,
      target_min_reps: minReps,
      target_max_reps: maxReps,
      notes: data.notes ? data.notes.trim() : null,
      created_at: new Date().toISOString(),
    };
    state.exercises.push(created);
    saveState(state);
    return created;
  },

  updateExercise(id: number, data: Partial<Exercise>): Exercise {
    if (!data.name || !data.muscle_group) {
      throw new Error('Exercise name and muscle group are required.');
    }
    const state = loadState();
    const idx = state.exercises.findIndex(e => e.id === id);
    if (idx === -1) throw new Error('Exercise not found.');

    const trimmedName = data.name.trim();
    if (state.exercises.some(e => e.id !== id && e.name.toLowerCase() === trimmedName.toLowerCase())) {
      throw new Error('An exercise with this name already exists.');
    }

    const minReps = Number(data.target_min_reps) || 8;
    const maxReps = Number(data.target_max_reps) || 12;
    if (minReps <= 0 || maxReps < minReps) {
      throw new Error('Target max reps must be greater than or equal to min reps.');
    }

    state.exercises[idx] = {
      ...state.exercises[idx],
      name: trimmedName,
      muscle_group: data.muscle_group as MuscleGroup,
      default_weight: parseWeight(data.default_weight, 10),
      target_min_reps: minReps,
      target_max_reps: maxReps,
      notes: data.notes ? data.notes.trim() : null,
    };
    saveState(state);
    return state.exercises[idx];
  },

  deleteExercise(id: number): { message: string } {
    const state = loadState();
    const usageCount = state.exercise_logs.filter(el => el.exercise_id === id).length;
    if (usageCount > 0) {
      throw new Error(
        `Cannot delete this exercise because it has ${usageCount} logged workout entries. Preserving your historical data is important!`
      );
    }
    const exists = state.exercises.some(e => e.id === id);
    if (!exists) throw new Error('Exercise not found.');

    state.template_exercises = state.template_exercises.filter(te => te.exercise_id !== id);
    state.exercises = state.exercises.filter(e => e.id !== id);
    saveState(state);
    return { message: 'Exercise deleted successfully' };
  },

  getWorkouts(filters?: { type?: string; status?: string; location?: string; limit?: number; offset?: number }): WorkoutSession[] {
    const state = loadState();
    let list = sortSessionsDesc(state.workout_sessions);

    if (filters?.type && filters.type !== 'All') {
      list = list.filter(s => s.workout_type === filters.type);
    }
    if (filters?.status && filters.status !== 'All') {
      list = list.filter(s => s.status === filters.status);
    }
    if (filters?.location && filters.location !== 'All') {
      list = list.filter(
        s => (s.location || '').trim().toLowerCase() === filters.location!.trim().toLowerCase()
      );
    }
    if (filters?.offset) {
      list = list.slice(filters.offset);
    }
    if (filters?.limit) {
      list = list.slice(0, filters.limit);
    }
    return list.map(s => summarizeSession(state, s));
  },

  getWorkout(id: number): WorkoutSession {
    const state = loadState();
    const session = state.workout_sessions.find(s => s.id === id);
    if (!session) throw new Error('Workout session not found.');

    const template = session.template_id
      ? state.templates.find(t => t.id === session.template_id)
      : undefined;
    const exerciseById = new Map(state.exercises.map(e => [e.id, e]));

    const logs = state.exercise_logs
      .filter(el => el.session_id === id)
      .sort((a, b) => a.exercise_order - b.exercise_order);

    let sessionTotalReps = 0;
    let sessionTotalVolume = 0;
    let sessionTotalSets = 0;
    let improvedCount = 0;
    let maintainedCount = 0;
    let decreasedCount = 0;
    let prCount = 0;

    const enrichedLogs: ExerciseLog[] = logs.map(log => {
      const ex = exerciseById.get(log.exercise_id);
      const sets = getSetsForLog(state, log.id);
      sessionTotalSets += sets.length;
      const totalReps = sets.reduce((sum, s) => sum + s.repetitions, 0);
      sessionTotalReps += totalReps;
      sessionTotalVolume += totalReps * log.weight_used;

      const comparison = analyzeExercisePerformance(
        state,
        log.exercise_id,
        log.weight_used,
        sets,
        session.id
      );

      if (comparison.performance_state === 'improved') improvedCount++;
      else if (comparison.performance_state === 'maintained') maintainedCount++;
      else if (comparison.performance_state === 'decreased') decreasedCount++;
      if (comparison.is_personal_record) prCount++;

      return {
        ...log,
        exercise_name: ex?.name,
        muscle_group: ex?.muscle_group,
        sets,
        total_reps: totalReps,
        volume_load: comparison.current_volume,
        estimated_1rm: comparison.current_e1rm,
        comparison,
      };
    });

    return {
      ...session,
      location: session.location || null,
      template_name: template?.name || null,
      total_reps: sessionTotalReps,
      total_volume: Math.round(sessionTotalVolume * 10) / 10,
      total_sets: sessionTotalSets,
      total_exercises: enrichedLogs.length,
      improvements: {
        improved_count: improvedCount,
        maintained_count: maintainedCount,
        decreased_count: decreasedCount,
        pr_count: prCount,
      },
      exercise_logs: enrichedLogs,
    };
  },

  compareWorkout(data: { exercise_id: number; weight_used: number; sets: any[]; session_id?: number }): OverloadComparison {
    const state = loadState();
    return analyzeExercisePerformance(
      state,
      data.exercise_id,
      parseWeight(data.weight_used, 10),
      data.sets || [],
      data.session_id
    );
  },

  saveWorkout(data: any): { id: number; message: string } {
    if (!data.workout_type || !data.workout_date) {
      throw new Error('workout_type and workout_date are required.');
    }
    const state = loadState();
    const sessionStatus: SessionStatus = data.status || 'completed';
    const sessionId = state.nextIds.session++;

    state.workout_sessions.push({
      id: sessionId,
      template_id: data.template_id || null,
      workout_type: data.workout_type,
      workout_date: data.workout_date,
      started_at: data.started_at || null,
      completed_at: data.completed_at || new Date().toISOString(),
      duration_minutes: data.duration_minutes || 0,
      status: sessionStatus,
      location:
        typeof data.location === 'string' && data.location.trim().length > 0
          ? data.location.trim()
          : null,
      notes: data.notes || null,
      created_at: new Date().toISOString(),
    });

    if (sessionStatus !== 'rest' && Array.isArray(data.exercise_logs)) {
      data.exercise_logs.forEach((elog: any, idx: number) => {
        const exLogId = state.nextIds.exerciseLog++;
        state.exercise_logs.push({
          id: exLogId,
          session_id: sessionId,
          exercise_id: elog.exercise_id,
          weight_used: parseWeight(elog.weight_used, 10),
          exercise_order: elog.exercise_order || idx + 1,
          notes: elog.notes || null,
        });

        if (Array.isArray(elog.sets)) {
          elog.sets.forEach((set: any, sIdx: number) => {
            const reps = parseInt(set.repetitions, 10);
            state.set_logs.push({
              id: state.nextIds.setLog++,
              exercise_log_id: exLogId,
              set_number: set.set_number || sIdx + 1,
              repetitions: isNaN(reps) ? 0 : Math.max(0, reps),
            });
          });
        }
      });
    }

    saveState(state);
    return { id: sessionId, message: 'Workout logged successfully' };
  },

  updateWorkout(id: number, data: any): { id: number; message: string } {
    const state = loadState();
    const idx = state.workout_sessions.findIndex(s => s.id === id);
    if (idx === -1) throw new Error('Workout session not found.');

    state.workout_sessions[idx] = {
      ...state.workout_sessions[idx],
      template_id: data.template_id || null,
      workout_type: data.workout_type,
      workout_date: data.workout_date,
      started_at: data.started_at || null,
      completed_at: data.completed_at || null,
      duration_minutes: data.duration_minutes || 0,
      status: data.status || 'completed',
      location:
        typeof data.location === 'string' && data.location.trim().length > 0
          ? data.location.trim()
          : null,
      notes: data.notes || null,
    };

    if (Array.isArray(data.exercise_logs)) {
      const removedLogIds = new Set(
        state.exercise_logs.filter(el => el.session_id === id).map(el => el.id)
      );
      state.exercise_logs = state.exercise_logs.filter(el => el.session_id !== id);
      state.set_logs = state.set_logs.filter(sl => !removedLogIds.has(sl.exercise_log_id));

      data.exercise_logs.forEach((elog: any, eIdx: number) => {
        const exLogId = state.nextIds.exerciseLog++;
        state.exercise_logs.push({
          id: exLogId,
          session_id: id,
          exercise_id: elog.exercise_id,
          weight_used: parseWeight(elog.weight_used, 10),
          exercise_order: elog.exercise_order || eIdx + 1,
          notes: elog.notes || null,
        });
        if (Array.isArray(elog.sets)) {
          elog.sets.forEach((set: any, sIdx: number) => {
            const reps = parseInt(set.repetitions, 10);
            state.set_logs.push({
              id: state.nextIds.setLog++,
              exercise_log_id: exLogId,
              set_number: set.set_number || sIdx + 1,
              repetitions: isNaN(reps) ? 0 : Math.max(0, reps),
            });
          });
        }
      });
    }

    saveState(state);
    return { id, message: 'Workout updated successfully' };
  },

  deleteWorkout(id: number): { message: string } {
    const state = loadState();
    const exists = state.workout_sessions.some(s => s.id === id);
    if (!exists) throw new Error('Workout session not found.');

    const removedLogIds = new Set(
      state.exercise_logs.filter(el => el.session_id === id).map(el => el.id)
    );
    state.workout_sessions = state.workout_sessions.filter(s => s.id !== id);
    state.exercise_logs = state.exercise_logs.filter(el => el.session_id !== id);
    state.set_logs = state.set_logs.filter(sl => !removedLogIds.has(sl.exercise_log_id));
    saveState(state);
    return { message: 'Workout session deleted successfully.' };
  },

  exportJson(): { filename: string; content: string } {
    const state = loadState();
    const payload = {
      version: '1.0',
      exported_at: new Date().toISOString(),
      data: {
        users: [state.user],
        templates: state.templates,
        scheduled_workouts: state.scheduled_workouts,
        exercises: state.exercises,
        template_exercises: state.template_exercises,
        workout_sessions: state.workout_sessions,
        exercise_logs: state.exercise_logs,
        set_logs: state.set_logs,
      },
    };
    return {
      filename: `progressive_tracker_export_${getLocalDateString()}.json`,
      content: JSON.stringify(payload, null, 2),
    };
  },

  importJson(payload: unknown): { message: string } {
    const data = (payload as { data?: Record<string, unknown> } | null)?.data;
    const requiredArrays = [
      'templates',
      'scheduled_workouts',
      'exercises',
      'template_exercises',
      'workout_sessions',
      'exercise_logs',
      'set_logs',
    ] as const;

    if (!data || requiredArrays.some((key) => !Array.isArray(data[key]))) {
      throw new Error('Invalid backup file format. Please select a JSON export from Progressive Overload Tracker.');
    }

    const users = Array.isArray(data.users) ? (data.users as { id?: number; username?: string }[]) : [];
    const exercises = data.exercises as Exercise[];
    const templates = data.templates as StoredTemplate[];
    const templateExercises = (data.template_exercises as StoredTemplateExercise[]).map((te) => ({
      template_id: te.template_id,
      exercise_id: te.exercise_id,
      exercise_order: te.exercise_order,
      default_sets: te.default_sets ?? 3,
    }));
    const scheduledWorkouts = data.scheduled_workouts as StoredScheduleItem[];
    const workoutSessions = data.workout_sessions as StoredSession[];
    const exerciseLogs = data.exercise_logs as StoredExerciseLog[];
    const setLogs = data.set_logs as StoredSetLog[];

    const nextState: StoreState = {
      user: users[0]
        ? { id: users[0].id ?? 1, username: users[0].username || 'Athlete' }
        : { id: 1, username: 'Athlete' },
      exercises,
      templates,
      template_exercises: templateExercises,
      scheduled_workouts: scheduledWorkouts,
      workout_sessions: workoutSessions,
      exercise_logs: exerciseLogs,
      set_logs: setLogs,
      nextIds: {
        exercise: nextIdFromItems(exercises),
        template: nextIdFromItems(templates),
        schedule: nextIdFromItems(scheduledWorkouts),
        session: nextIdFromItems(workoutSessions),
        exerciseLog: nextIdFromItems(exerciseLogs),
        setLog: nextIdFromItems(setLogs),
      },
    };

    saveState(nextState);
    return {
      message: `Imported ${workoutSessions.length} workout session(s) and ${exercises.length} exercise(s) successfully!`,
    };
  },

  exportCsv(): { filename: string; content: string } {
    const state = loadState();
    const exerciseById = new Map(state.exercises.map(e => [e.id, e]));
    const headers = ['Date', 'Workout Type', 'Location', 'Duration (min)', 'Status', 'Exercise', 'Muscle Group', 'Weight (kg)', 'Set', 'Reps'];
    const lines = [headers.join(',')];

    for (const ws of sortSessionsDesc(state.workout_sessions)) {
      const loc = (ws.location || '').replace(/"/g, '""');
      const logs = state.exercise_logs
        .filter(el => el.session_id === ws.id)
        .sort((a, b) => a.exercise_order - b.exercise_order);

      if (logs.length === 0) {
        lines.push([
          `"${ws.workout_date}"`,
          `"${ws.workout_type}"`,
          `"${loc}"`,
          ws.duration_minutes || 0,
          `"${ws.status}"`,
          '""',
          '""',
          '',
          '',
          '',
        ].join(','));
        continue;
      }

      for (const el of logs) {
        const ex = exerciseById.get(el.exercise_id);
        const sets = getSetsForLog(state, el.id);
        if (sets.length === 0) {
          lines.push([
            `"${ws.workout_date}"`,
            `"${ws.workout_type}"`,
            `"${loc}"`,
            ws.duration_minutes || 0,
            `"${ws.status}"`,
            `"${(ex?.name || '').replace(/"/g, '""')}"`,
            `"${ex?.muscle_group || ''}"`,
            el.weight_used,
            '',
            '',
          ].join(','));
          continue;
        }
        for (const s of sets) {
          lines.push([
            `"${ws.workout_date}"`,
            `"${ws.workout_type}"`,
            `"${loc}"`,
            ws.duration_minutes || 0,
            `"${ws.status}"`,
            `"${(ex?.name || '').replace(/"/g, '""')}"`,
            `"${ex?.muscle_group || ''}"`,
            el.weight_used,
            s.set_number,
            s.repetitions,
          ].join(','));
        }
      }
    }

    return {
      filename: `workout_history_${getLocalDateString()}.csv`,
      content: lines.join('\n'),
    };
  },

  resetData(mode: 'history_only' | 'factory_reset'): { message: string } {
    if (mode === 'history_only') {
      const state = loadState();
      state.workout_sessions = [];
      state.exercise_logs = [];
      state.set_logs = [];
      saveState(state);
      return { message: 'All workout session history has been cleared.' };
    }
    if (mode === 'factory_reset') {
      const fresh = createInitialState();
      saveState(fresh);
      return { message: 'Database reset to default settings and fresh templates.' };
    }
    throw new Error("Invalid reset mode. Must be 'history_only' or 'factory_reset'.");
  },

  seedDemo(): { message: string } {
    const state = loadState();
    state.workout_sessions = [];
    state.exercise_logs = [];
    state.set_logs = [];

    const sampleWorkouts = [
      {
        offsetDays: 14,
        type: 'Arms',
        template_id: 1,
        exercises: [
          { id: 1, weight: 10, sets: [10, 8, 7] },
          { id: 2, weight: 10, sets: [10, 9, 8] },
          { id: 3, weight: 10, sets: [10, 8, 8] },
          { id: 4, weight: 10, sets: [8, 8, 7] },
        ],
      },
      {
        offsetDays: 12,
        type: 'Back',
        template_id: 2,
        exercises: [
          { id: 5, weight: 10, sets: [10, 9, 8] },
          { id: 6, weight: 10, sets: [9, 8, 8] },
          { id: 7, weight: 10, sets: [12, 12, 12] },
        ],
      },
      {
        offsetDays: 10,
        type: 'Legs',
        template_id: 3,
        exercises: [
          { id: 8, weight: 10, sets: [10, 9, 9] },
          { id: 9, weight: 10, sets: [10, 10, 9] },
        ],
      },
      {
        offsetDays: 8,
        type: 'Rest',
        template_id: null,
        exercises: [],
      },
      {
        offsetDays: 6,
        type: 'Arms',
        template_id: 1,
        exercises: [
          { id: 1, weight: 10, sets: [12, 10, 9] },
          { id: 2, weight: 10, sets: [11, 10, 9] },
          { id: 3, weight: 10, sets: [11, 9, 9] },
          { id: 4, weight: 10, sets: [9, 9, 8] },
        ],
      },
      {
        offsetDays: 4,
        type: 'Back',
        template_id: 2,
        exercises: [
          { id: 5, weight: 10, sets: [11, 10, 9] },
          { id: 6, weight: 10, sets: [10, 9, 8] },
          { id: 7, weight: 10, sets: [14, 13, 12] },
        ],
      },
      {
        offsetDays: 1,
        type: 'Legs',
        template_id: 3,
        exercises: [
          { id: 8, weight: 10, sets: [11, 10, 10] },
          { id: 9, weight: 10, sets: [11, 11, 10] },
        ],
      },
    ];

    for (const sw of sampleWorkouts) {
      const d = new Date();
      d.setDate(d.getDate() - sw.offsetDays);
      const dateStr = getLocalDateString(d);
      const sessionId = state.nextIds.session++;

      state.workout_sessions.push({
        id: sessionId,
        template_id: sw.template_id,
        workout_type: sw.type,
        workout_date: dateStr,
        duration_minutes: sw.type === 'Rest' ? 0 : 42,
        status: sw.type === 'Rest' ? 'rest' : 'completed',
        created_at: new Date().toISOString(),
      });

      sw.exercises.forEach((ex, exIdx) => {
        const exLogId = state.nextIds.exerciseLog++;
        state.exercise_logs.push({
          id: exLogId,
          session_id: sessionId,
          exercise_id: ex.id,
          weight_used: ex.weight,
          exercise_order: exIdx + 1,
        });
        ex.sets.forEach((reps, sIdx) => {
          state.set_logs.push({
            id: state.nextIds.setLog++,
            exercise_log_id: exLogId,
            set_number: sIdx + 1,
            repetitions: reps,
          });
        });
      });
    }

    saveState(state);
    return { message: 'Sample workout data with progressive overload history generated successfully!' };
  },
};
