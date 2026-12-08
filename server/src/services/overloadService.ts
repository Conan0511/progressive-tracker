import { DbClient } from '../db/types';
import { OverloadComparison, MuscleGroup, ExerciseStats } from '../types';
import { getDateStringDaysAgo } from '../utils/date';
import {
  calculateExerciseMetrics,
  evaluateSmartOverload,
  LocationBenchmark,
  PerformanceSnapshot,
  SimpleSet,
  WeightBenchmark,
} from './smartOverload';

interface RawLogEntry {
  session_id: number;
  workout_date: string;
  location: string | null;
  exercise_log_id: number;
  weight_used: number;
  sets: SimpleSet[];
  total_reps: number;
  last_set_reps: number | null;
  volume_load: number;
  estimated_1rm: number;
}

/**
 * Service handling all smart progressive overload calculations and history analytics,
 * strictly scoped to an authenticated user_id for multi-user isolation.
 */
export class OverloadService {
  private static async getSessionBoundary(
    db: DbClient,
    userId: number,
    sessionId?: number
  ): Promise<{ workout_date: string; id: number } | null> {
    if (!sessionId) return null;
    const row = await db.queryOne<{ id: number; workout_date: string }>(
      'SELECT id, workout_date FROM workout_sessions WHERE id = ? AND user_id = ?',
      [sessionId, userId]
    );
    return row || null;
  }

  /**
   * Fetches all completed logs for an exercise (optionally before a session boundary and/or since rangeDays),
   * hydrated with sets, volume load, and Epley estimated 1RM in a single batched set query.
   */
  private static async getExerciseLogsChronological(
    db: DbClient,
    userId: number,
    exerciseId: number,
    options?: {
      beforeSessionId?: number;
      rangeDays?: number;
      location?: string;
    }
  ): Promise<RawLogEntry[]> {
    const boundary = await this.getSessionBoundary(db, userId, options?.beforeSessionId);
    let query = `
      SELECT 
        ws.id as session_id,
        ws.workout_date,
        ws.location,
        el.id as exercise_log_id,
        el.weight_used
      FROM exercise_logs el
      JOIN workout_sessions ws ON el.session_id = ws.id
      WHERE el.exercise_id = ?
        AND ws.user_id = ?
        AND ws.status = 'completed'
    `;
    const params: any[] = [exerciseId, userId];

    if (boundary) {
      query += ` AND (ws.workout_date < ? OR (ws.workout_date = ? AND ws.id < ?))`;
      params.push(boundary.workout_date, boundary.workout_date, boundary.id);
    }

    if (options?.rangeDays && options.rangeDays > 0) {
      query += ` AND ws.workout_date >= ?`;
      params.push(getDateStringDaysAgo(options.rangeDays));
    }

    if (options?.location && options.location !== 'All') {
      query += ` AND LOWER(COALESCE(ws.location, '')) = LOWER(?)`;
      params.push(options.location);
    }

    query += ` ORDER BY ws.workout_date ASC, ws.id ASC`;

    const logs = await db.queryAll<{
      session_id: number;
      workout_date: string;
      location: string | null;
      exercise_log_id: number;
      weight_used: number;
    }>(query, params);

    if (logs.length === 0) return [];

    const logIds = logs.map((l) => Number(l.exercise_log_id));
    const placeholders = logIds.map(() => '?').join(', ');
    const allSets = await db.queryAll<{
      exercise_log_id: number;
      set_number: number;
      repetitions: number;
    }>(
      `SELECT exercise_log_id, set_number, repetitions
       FROM set_logs
       WHERE exercise_log_id IN (${placeholders})
       ORDER BY exercise_log_id ASC, set_number ASC`,
      logIds
    );

    const setsByLog = new Map<number, SimpleSet[]>();
    for (const s of allSets) {
      const logId = Number(s.exercise_log_id);
      const list = setsByLog.get(logId) || [];
      list.push({
        set_number: Number(s.set_number),
        repetitions: Number(s.repetitions),
      });
      setsByLog.set(logId, list);
    }

    return logs.map((log) => {
      const logId = Number(log.exercise_log_id);
      const weight = Number(log.weight_used);
      const sets = setsByLog.get(logId) || [];
      const metrics = calculateExerciseMetrics(weight, sets);
      const lastSetReps = sets.length > 0 ? sets[sets.length - 1].repetitions : null;

      return {
        session_id: Number(log.session_id),
        workout_date: log.workout_date,
        location: log.location || null,
        exercise_log_id: logId,
        weight_used: weight,
        sets,
        total_reps: metrics.total_reps,
        last_set_reps: lastSetReps,
        volume_load: metrics.volume_load,
        estimated_1rm: metrics.estimated_1rm,
      };
    });
  }

  private static computeBenchmarksFromLogs(logs: RawLogEntry[]) {
    let bestReps = 0;
    let bestVolume = 0;
    let bestE1RM = 0;

    const weightMap = new Map<number, WeightBenchmark>();
    const locationMap = new Map<string, LocationBenchmark>();

    for (const log of logs) {
      if (log.total_reps > bestReps) bestReps = log.total_reps;
      if (log.volume_load > bestVolume) bestVolume = log.volume_load;
      if (log.estimated_1rm > bestE1RM) bestE1RM = log.estimated_1rm;

      const weightKey = Math.round(log.weight_used * 100) / 100;
      const existingWeight = weightMap.get(weightKey);
      const prevBestAtWeight = existingWeight ? existingWeight.best_total_reps : 0;

      // Since logs are chronological ASC, later entries overwrite latest while preserving best_total_reps
      weightMap.set(weightKey, {
        weight_used: log.weight_used,
        session_id: log.session_id,
        workout_date: log.workout_date,
        location: log.location,
        sets: log.sets,
        total_reps: log.total_reps,
        best_total_reps: Math.max(prevBestAtWeight, log.total_reps),
        volume_load: log.volume_load,
        estimated_1rm: log.estimated_1rm,
      });

      if (log.location && log.location.trim().length > 0) {
        const locKey = log.location.trim().toLowerCase();
        locationMap.set(locKey, {
          location: log.location.trim(),
          session_id: log.session_id,
          workout_date: log.workout_date,
          weight_used: log.weight_used,
          sets: log.sets,
          total_reps: log.total_reps,
          volume_load: log.volume_load,
          estimated_1rm: log.estimated_1rm,
        });
      }
    }

    const latestLog = logs.length > 0 ? logs[logs.length - 1] : null;
    const previous: PerformanceSnapshot | null = latestLog
      ? {
          session_id: latestLog.session_id,
          workout_date: latestLog.workout_date,
          weight_used: latestLog.weight_used,
          location: latestLog.location,
          sets: latestLog.sets,
          total_reps: latestLog.total_reps,
          last_set_reps: latestLog.last_set_reps,
          volume_load: latestLog.volume_load,
          estimated_1rm: latestLog.estimated_1rm,
        }
      : null;

    const weightBenchmarks = Array.from(weightMap.values()).sort(
      (a, b) => a.weight_used - b.weight_used
    );
    const locationBenchmarks = Array.from(locationMap.values()).sort((a, b) =>
      a.location.localeCompare(b.location)
    );

    return {
      previous,
      bestReps,
      bestVolume,
      bestE1RM,
      weightBenchmarks,
      locationBenchmarks,
      weightMap,
    };
  }

  static async getExerciseIntelligence(
    db: DbClient,
    userId: number,
    exerciseId: number,
    beforeSessionId?: number
  ) {
    const logs = await this.getExerciseLogsChronological(db, userId, exerciseId, {
      beforeSessionId,
    });
    return this.computeBenchmarksFromLogs(logs);
  }

  static async getPreviousPerformance(
    db: DbClient,
    userId: number,
    exerciseId: number,
    beforeSessionId?: number
  ): Promise<PerformanceSnapshot | null> {
    const intel = await this.getExerciseIntelligence(db, userId, exerciseId, beforeSessionId);
    return intel.previous;
  }

  static async getPersonalRecord(
    db: DbClient,
    userId: number,
    exerciseId: number,
    beforeSessionId?: number
  ): Promise<number> {
    const intel = await this.getExerciseIntelligence(db, userId, exerciseId, beforeSessionId);
    return intel.bestReps;
  }

  static async analyzeExercisePerformance(
    db: DbClient,
    userId: number,
    exerciseId: number,
    currentWeight: number,
    currentSets: SimpleSet[],
    currentSessionId?: number
  ): Promise<OverloadComparison> {
    const exercise = await db.queryOne<{
      id: number;
      name: string;
      muscle_group: MuscleGroup;
      target_min_reps: number;
      target_max_reps: number;
    }>(
      `SELECT id, name, muscle_group, target_min_reps, target_max_reps 
       FROM exercises 
       WHERE id = ? AND user_id = ?`,
      [exerciseId, userId]
    );

    if (!exercise) {
      throw new Error(`Exercise with ID ${exerciseId} not found`);
    }

    const intel = await this.getExerciseIntelligence(db, userId, exerciseId, currentSessionId);
    const weightKey = Math.round(currentWeight * 100) / 100;
    const sameWeightPrevious = intel.weightMap.get(weightKey) || null;

    const smart = evaluateSmartOverload({
      currentWeight,
      currentSets,
      targetMinReps: Number(exercise.target_min_reps),
      targetMaxReps: Number(exercise.target_max_reps),
      previous: intel.previous,
      sameWeightPrevious,
      previousBestReps: intel.bestReps,
      previousBestVolume: intel.bestVolume,
      previousBestE1RM: intel.bestE1RM,
    });

    return {
      exercise_id: Number(exercise.id),
      exercise_name: exercise.name,
      muscle_group: exercise.muscle_group,
      target_min_reps: Number(exercise.target_min_reps),
      target_max_reps: Number(exercise.target_max_reps),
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

  static async getExerciseStats(
    db: DbClient,
    userId: number,
    exerciseId: number,
    rangeDays?: number,
    location?: string
  ): Promise<ExerciseStats> {
    const exercise = await db.queryOne<any>(
      'SELECT * FROM exercises WHERE id = ? AND user_id = ?',
      [exerciseId, userId]
    );

    if (!exercise) {
      throw new Error('Exercise not found');
    }

    const [allLogs, filteredLogs] = await Promise.all([
      this.getExerciseLogsChronological(db, userId, exerciseId),
      rangeDays || (location && location !== 'All')
        ? this.getExerciseLogsChronological(db, userId, exerciseId, { rangeDays, location })
        : Promise.resolve(null),
    ]);

    const activeLogs = filteredLogs ?? allLogs;
    const allTimeIntel = this.computeBenchmarksFromLogs(allLogs);

    const history = activeLogs.map((log) => ({
      session_id: log.session_id,
      date: log.workout_date,
      weight_used: log.weight_used,
      location: log.location,
      sets: log.sets,
      total_reps: log.total_reps,
      volume_load: log.volume_load,
      estimated_1rm: log.estimated_1rm,
    }));

    const totalSessions = history.length;
    const latest = totalSessions > 0 ? history[totalSessions - 1] : undefined;
    const previous = totalSessions > 1 ? history[totalSessions - 2] : undefined;

    let latestComparison: OverloadComparison | null = null;
    if (latest) {
      latestComparison = await this.analyzeExercisePerformance(
        db,
        userId,
        exerciseId,
        latest.weight_used,
        latest.sets,
        latest.session_id
      );
    }

    const locations = Array.from(
      new Set(allLogs.map((l) => l.location?.trim()).filter((loc): loc is string => Boolean(loc)))
    ).sort();

    return {
      exercise: {
        ...exercise,
        id: Number(exercise.id),
        default_weight: Number(exercise.default_weight),
        target_min_reps: Number(exercise.target_min_reps),
        target_max_reps: Number(exercise.target_max_reps),
      },
      total_sessions_performed: totalSessions,
      personal_record_total_reps: allTimeIntel.bestReps,
      personal_record_volume: allTimeIntel.bestVolume,
      personal_record_e1rm: allTimeIntel.bestE1RM,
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
      weight_benchmarks: allTimeIntel.weightBenchmarks,
      location_benchmarks: allTimeIntel.locationBenchmarks,
      locations,
      history,
    };
  }
}
