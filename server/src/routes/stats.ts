import { Router, Request, Response } from 'express';
import { DbClient } from '../db/types';
import { OverloadService } from '../services/overloadService';
import { getReqUserId } from '../services/authService';
import {
  getLocalDateString,
  getDateStringMonthsAgo,
  getDaysSince,
  getNextCycleIndex,
} from '../utils/date';

export function createStatsRouter(db: DbClient): Router {
  const router = Router();

  // GET full dashboard payload strictly scoped to authenticated user
  router.get('/dashboard', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const today = new Date();
      const todayStr = getLocalDateString(today);
      const currentMonthPrefix = todayStr.substring(0, 7);

      // 1. User
      const user =
        (await db.queryOne<{ username: string }>('SELECT username FROM users WHERE id = ?', [userId])) || {
          username: 'Athlete',
        };

      // 2. Schedule cycle
      const schedule = await db.queryAll<any>(
        `SELECT 
          sw.id,
          sw.cycle_order,
          sw.workout_type,
          sw.template_id,
          wt.name as template_name
        FROM scheduled_workouts sw
        LEFT JOIN workout_templates wt ON sw.template_id = wt.id
        WHERE sw.user_id = ?
        ORDER BY sw.cycle_order ASC`,
        [userId]
      );

      const todaySession = await db.queryOne<any>(
        `SELECT * FROM workout_sessions 
         WHERE user_id = ? AND workout_date = ? 
         ORDER BY id DESC LIMIT 1`,
        [userId, todayStr]
      );

      const recentCycleSessions = await db.queryAll<{
        workout_type: string;
        workout_date: string;
        status: string;
      }>(
        `SELECT workout_type, workout_date, status FROM workout_sessions 
         WHERE user_id = ? AND status IN ('completed', 'rest')
         ORDER BY workout_date DESC, id DESC LIMIT ?`,
        [userId, Math.max(schedule.length, 6)]
      );

      const targetIndex = getNextCycleIndex(schedule, recentCycleSessions);
      const currentCycleItem = schedule.length > 0 ? schedule[targetIndex] : null;

      const scheduleWithState = schedule.map((item, idx) => ({
        ...item,
        id: Number(item.id),
        cycle_order: Number(item.cycle_order),
        template_id: item.template_id !== null ? Number(item.template_id) : null,
        is_current_day: idx === targetIndex,
        is_completed_today: todaySession
          ? todaySession.workout_type.toLowerCase() === item.workout_type.toLowerCase()
          : false,
      }));

      // 3. Stats cards
      const [totalWorkoutsRow, monthWorkoutsRow, totalRepsRow, distinctDates, lastTrainingSession] =
        await Promise.all([
          db.queryOne<{ count: number }>(
            `SELECT COUNT(*) as count FROM workout_sessions WHERE user_id = ? AND status IN ('completed', 'rest')`,
            [userId]
          ),
          db.queryOne<{ count: number }>(
            `SELECT COUNT(*) as count FROM workout_sessions 
             WHERE user_id = ? AND status IN ('completed', 'rest') AND workout_date LIKE ?`,
            [userId, `${currentMonthPrefix}%`]
          ),
          db.queryOne<{ total: number; total_volume: number }>(
            `SELECT
               COALESCE(SUM(sl.repetitions), 0) as total,
               COALESCE(SUM(sl.repetitions * el.weight_used), 0) as total_volume
             FROM set_logs sl
             JOIN exercise_logs el ON sl.exercise_log_id = el.id
             JOIN workout_sessions ws ON el.session_id = ws.id
             WHERE ws.user_id = ? AND ws.status = 'completed'`,
            [userId]
          ),
          db.queryAll<{ workout_date: string }>(
            `SELECT DISTINCT workout_date 
             FROM workout_sessions 
             WHERE user_id = ? AND status IN ('completed', 'rest')
             ORDER BY workout_date DESC`,
            [userId]
          ),
          db.queryOne<{ id: number; workout_type: string; workout_date: string }>(
            `SELECT id, workout_type, workout_date
             FROM workout_sessions
             WHERE user_id = ? AND status = 'completed'
             ORDER BY workout_date DESC, id DESC
             LIMIT 1`,
            [userId]
          ),
        ]);

      const totalWorkouts = Number(totalWorkoutsRow?.count || 0);
      const monthWorkouts = Number(monthWorkoutsRow?.count || 0);
      const totalRepsAllTime = Number(totalRepsRow?.total || 0);
      const totalVolumeAllTime = Math.round(Number(totalRepsRow?.total_volume || 0) * 10) / 10;

      // Streak calculation
      let currentStreak = 0;
      if (distinctDates.length > 0) {
        const datesSet = new Set(distinctDates.map((d) => d.workout_date));
        const checkDate = new Date(today);
        const checkStr = getLocalDateString(checkDate);
        if (!datesSet.has(checkStr)) {
          checkDate.setDate(checkDate.getDate() - 1);
        }

        while (true) {
          const dStr = getLocalDateString(checkDate);
          if (datesSet.has(dStr)) {
            currentStreak++;
            checkDate.setDate(checkDate.getDate() - 1);
          } else {
            break;
          }
        }
      }

      // Personal records & Exercise snapshots
      const exercisesAll = await db.queryAll<any>(
        `SELECT e.*, COUNT(DISTINCT CASE WHEN ws.id IS NOT NULL THEN el.id END) as times_performed
         FROM exercises e
         LEFT JOIN exercise_logs el ON el.exercise_id = e.id
         LEFT JOIN workout_sessions ws ON el.session_id = ws.id AND ws.status = 'completed' AND ws.user_id = ?
         WHERE e.user_id = ?
         GROUP BY e.id
         ORDER BY e.id ASC`,
        [userId, userId]
      );

      let totalPersonalRecords = 0;
      const exerciseSnapshots = await Promise.all(
        exercisesAll.map(async (ex) => {
          const exId = Number(ex.id);
          const intel = await OverloadService.getExerciseIntelligence(db, userId, exId);
          const prev = intel.previous;
          if (intel.bestReps > 0 || intel.bestE1RM > 0) {
            totalPersonalRecords++;
          }
          return {
            ...ex,
            id: exId,
            default_weight: Number(ex.default_weight),
            target_min_reps: Number(ex.target_min_reps),
            target_max_reps: Number(ex.target_max_reps),
            times_performed: Number(ex.times_performed || 0),
            personal_record_reps: intel.bestReps,
            personal_record_volume: intel.bestVolume,
            personal_record_e1rm: intel.bestE1RM,
            weight_benchmarks: intel.weightBenchmarks,
            location_benchmarks: intel.locationBenchmarks,
            last_performance: prev
              ? {
                  session_id: prev.session_id,
                  workout_date: prev.workout_date,
                  location: prev.location ?? null,
                  days_ago: getDaysSince(prev.workout_date),
                  weight_used: prev.weight_used,
                  sets: prev.sets,
                  total_reps: prev.total_reps,
                  last_set_reps: prev.last_set_reps,
                  volume_load: prev.volume_load,
                  estimated_1rm: prev.estimated_1rm,
                }
              : null,
          };
        })
      );

      // Templates with exercise IDs and split freshness
      const templatesRaw = await db.queryAll<any>(
        'SELECT * FROM workout_templates WHERE user_id = ? ORDER BY id ASC',
        [userId]
      );
      const templates = await Promise.all(
        templatesRaw.map(async (t) => {
          const tId = Number(t.id);
          const [tplExercises, lastSplitSession, splitCountRow] = await Promise.all([
            db.queryAll<any>(
              `SELECT e.id, e.name, e.muscle_group, te.exercise_order, te.default_sets
               FROM template_exercises te
               JOIN exercises e ON te.exercise_id = e.id
               WHERE te.template_id = ? AND e.user_id = ?
               ORDER BY te.exercise_order ASC`,
              [tId, userId]
            ),
            db.queryOne<{ workout_date: string; id: number; total_reps: number }>(
              `SELECT ws.workout_date, ws.id, COALESCE(SUM(sl.repetitions), 0) as total_reps
               FROM workout_sessions ws
               LEFT JOIN exercise_logs el ON el.session_id = ws.id
               LEFT JOIN set_logs sl ON sl.exercise_log_id = el.id
               WHERE ws.user_id = ? AND ws.status = 'completed' AND (ws.template_id = ? OR LOWER(ws.workout_type) = LOWER(?))
               GROUP BY ws.id, ws.workout_date
               ORDER BY ws.workout_date DESC, ws.id DESC
               LIMIT 1`,
              [userId, tId, t.name]
            ),
            db.queryOne<{ count: number }>(
              `SELECT COUNT(*) as count FROM workout_sessions
               WHERE user_id = ? AND status = 'completed' AND (template_id = ? OR LOWER(workout_type) = LOWER(?))`,
              [userId, tId, t.name]
            ),
          ]);

          return {
            ...t,
            id: tId,
            exercises: tplExercises,
            last_performed_date: lastSplitSession?.workout_date || null,
            days_since_last: lastSplitSession ? getDaysSince(lastSplitSession.workout_date) : null,
            last_total_reps:
              lastSplitSession?.total_reps !== undefined && lastSplitSession?.total_reps !== null
                ? Number(lastSplitSession.total_reps)
                : null,
            sessions_count: Number(splitCountRow?.count || 0),
          };
        })
      );

      // 4. Recent Activity (last 14 sessions for rich cadence + recent list)
      const recentSessionsRaw = await db.queryAll<any>(
        `SELECT 
          ws.*,
          wt.name as template_name,
          COALESCE(SUM(sl.repetitions), 0) as total_reps,
          COALESCE(SUM(sl.repetitions * el.weight_used), 0) as total_volume,
          COUNT(DISTINCT el.id) as total_exercises,
          COUNT(sl.id) as total_sets
        FROM workout_sessions ws
        LEFT JOIN workout_templates wt ON ws.template_id = wt.id
        LEFT JOIN exercise_logs el ON el.session_id = ws.id
        LEFT JOIN set_logs sl ON sl.exercise_log_id = el.id
        WHERE ws.user_id = ?
        GROUP BY ws.id, wt.name
        ORDER BY ws.workout_date DESC, ws.id DESC
        LIMIT 14`,
        [userId]
      );

      const recentSessions = recentSessionsRaw.map((s) => ({
        ...s,
        id: Number(s.id),
        template_id: s.template_id !== null ? Number(s.template_id) : null,
        duration_minutes: Number(s.duration_minutes || 0),
        location: s.location || null,
        total_reps: Number(s.total_reps || 0),
        total_volume: Math.round(Number(s.total_volume || 0) * 10) / 10,
        total_exercises: Number(s.total_exercises || 0),
        total_sets: Number(s.total_sets || 0),
      }));

      // 5. Weekly/cadence consistency (past 90 days of workout dates for 14D & 12W views)
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const past14Dates: { day: string; date: string }[] = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        past14Dates.push({ day: dayNames[d.getDay()], date: getLocalDateString(d) });
      }

      const ninetyDaysSessions = await db.queryAll<{
        workout_date: string;
        workout_type: string;
        status: string;
      }>(
        `SELECT workout_date, workout_type, status
         FROM workout_sessions
         WHERE user_id = ? AND status IN ('completed', 'rest')
         ORDER BY workout_date DESC, id DESC
         LIMIT 120`,
        [userId]
      );
      const sessionByDate = new Map<string, { workout_type: string; status: string }>();
      for (const s of ninetyDaysSessions) {
        if (!sessionByDate.has(s.workout_date)) {
          sessionByDate.set(s.workout_date, { workout_type: s.workout_type, status: s.status });
        }
      }

      const consistencyList = past14Dates.map(({ day, date }) => {
        const match = sessionByDate.get(date);
        return {
          day,
          date,
          has_workout: Boolean(match),
          workout_type: match?.workout_type,
          status: match?.status,
        };
      });
      // Also include older dates from the last 120 sessions so 12W heatmap has full history
      for (const [date, info] of sessionByDate.entries()) {
        if (!past14Dates.some((d) => d.date === date)) {
          consistencyList.push({
            day: '',
            date,
            has_workout: true,
            workout_type: info.workout_type,
            status: info.status,
          });
        }
      }

      // 6. Monthly volume (last 6 months)
      const sixMonthsAgo = getDateStringMonthsAgo(6);
      const monthlyVolumeRaw = await db.queryAll<any>(
        `SELECT 
          substr(ws.workout_date, 1, 7) as month,
          COUNT(DISTINCT ws.id) as workouts_count,
          COALESCE(SUM(sl.repetitions), 0) as total_reps,
          COALESCE(SUM(sl.repetitions * el.weight_used), 0) as total_volume
         FROM workout_sessions ws
         LEFT JOIN exercise_logs el ON el.session_id = ws.id
         LEFT JOIN set_logs sl ON sl.exercise_log_id = el.id
         WHERE ws.user_id = ? AND ws.status = 'completed' AND ws.workout_date >= ?
         GROUP BY substr(ws.workout_date, 1, 7)
         ORDER BY month ASC`,
        [userId, sixMonthsAgo]
      );
      const monthlyVolume = monthlyVolumeRaw.map((m) => ({
        month: m.month,
        workouts_count: Number(m.workouts_count || 0),
        total_reps: Number(m.total_reps || 0),
        total_volume: Math.round(Number(m.total_volume || 0) * 10) / 10,
      }));

      // 7. Recent rep & volume trends (latest 15 completed workouts in chronological order)
      const recentRepTrendsRaw = await db.queryAll<any>(
        `SELECT * FROM (
          SELECT 
            ws.id,
            ws.workout_date,
            ws.workout_type,
            ws.location,
            COALESCE(SUM(sl.repetitions), 0) as total_reps,
            COALESCE(SUM(sl.repetitions * el.weight_used), 0) as total_volume
          FROM workout_sessions ws
          JOIN exercise_logs el ON el.session_id = ws.id
          JOIN set_logs sl ON sl.exercise_log_id = el.id
          WHERE ws.user_id = ? AND ws.status = 'completed'
          GROUP BY ws.id, ws.workout_date, ws.workout_type, ws.location
          ORDER BY ws.workout_date DESC, ws.id DESC
          LIMIT 15
        ) sub
        ORDER BY sub.workout_date ASC, sub.id ASC`,
        [userId]
      );
      const recentRepTrends = recentRepTrendsRaw.map((r) => ({
        id: Number(r.id),
        date: r.workout_date,
        workout_date: r.workout_date,
        workout_type: r.workout_type,
        location: r.location || null,
        total_reps: Number(r.total_reps || 0),
        total_volume: Math.round(Number(r.total_volume || 0) * 10) / 10,
      }));

      res.json({
        user,
        today_schedule: currentCycleItem
          ? {
              cycle_order: Number(currentCycleItem.cycle_order),
              workout_type: currentCycleItem.workout_type,
              template_id:
                currentCycleItem.template_id !== null ? Number(currentCycleItem.template_id) : null,
              template_name: currentCycleItem.template_name,
              is_rest: currentCycleItem.workout_type.toLowerCase() === 'rest',
              is_completed_today: !!todaySession,
            }
          : {
              cycle_order: 1,
              workout_type: templates[0]?.name || 'Arms',
              template_id: templates[0]?.id || null,
              template_name: templates[0]?.name || 'Arms',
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
                id: Number(lastTrainingSession.id),
                workout_type: lastTrainingSession.workout_type,
                workout_date: lastTrainingSession.workout_date,
                days_ago: getDaysSince(lastTrainingSession.workout_date),
              }
            : null,
        },
        templates,
        exercise_snapshots: exerciseSnapshots,
        recent_sessions: recentSessions,
        weekly_consistency: consistencyList,
        monthly_volume: monthlyVolume,
        recent_rep_trends: recentRepTrends,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
