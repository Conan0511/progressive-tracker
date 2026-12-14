import { Router, Request, Response } from 'express';
import { DbClient } from '../db/types';
import { OverloadService } from '../services/overloadService';
import { getReqUserId } from '../services/authService';

function parseWeight(value: unknown, fallback = 10.0): number {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}

export function createWorkoutsRouter(db: DbClient): Router {
  const router = Router();

  // GET all workouts for authenticated user
  router.get('/', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const { type, status, location, limit, offset } = req.query;

      let query = `
        SELECT 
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
      `;
      const params: any[] = [userId];

      if (type && typeof type === 'string' && type !== 'All') {
        query += ` AND ws.workout_type = ?`;
        params.push(type);
      }

      if (status && typeof status === 'string' && status !== 'All') {
        query += ` AND ws.status = ?`;
        params.push(status);
      }

      if (location && typeof location === 'string' && location !== 'All') {
        query += ` AND LOWER(COALESCE(ws.location, '')) = LOWER(?)`;
        params.push(location);
      }

      query += ` GROUP BY ws.id, wt.name ORDER BY ws.workout_date DESC, ws.id DESC`;

      if (limit) {
        query += ` LIMIT ?`;
        params.push(parseInt(limit as string, 10));
        if (offset) {
          query += ` OFFSET ?`;
          params.push(parseInt(offset as string, 10));
        }
      }

      const sessions = await db.queryAll<any>(query, params);
      const normalized = sessions.map((s) => ({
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
      res.json(normalized);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // GET single workout session with full breakdown & progressive overload comparisons
  router.get('/:id', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const session = await db.queryOne<any>(
        `SELECT ws.*, wt.name as template_name
         FROM workout_sessions ws
         LEFT JOIN workout_templates wt ON ws.template_id = wt.id
         WHERE ws.id = ? AND ws.user_id = ?`,
        [id, userId]
      );

      if (!session) {
        return res.status(404).json({ error: 'Workout session not found.' });
      }

      const exerciseLogs = await db.queryAll<any>(
        `SELECT 
          el.*,
          e.name as exercise_name,
          e.muscle_group,
          e.target_min_reps,
          e.target_max_reps
         FROM exercise_logs el
         JOIN exercises e ON el.exercise_id = e.id
         WHERE el.session_id = ?
         ORDER BY el.exercise_order ASC`,
        [id]
      );

      let sessionTotalReps = 0;
      let sessionTotalVolume = 0;
      let sessionTotalSets = 0;
      let improvedCount = 0;
      let maintainedCount = 0;
      let decreasedCount = 0;
      let prCount = 0;

      const enrichedLogs = [];
      for (const log of exerciseLogs) {
        const setsRaw = await db.queryAll<{ set_number: number; repetitions: number }>(
          `SELECT set_number, repetitions 
           FROM set_logs 
           WHERE exercise_log_id = ? 
           ORDER BY set_number ASC`,
          [log.id]
        );
        const sets = setsRaw.map((s) => ({
          set_number: Number(s.set_number),
          repetitions: Number(s.repetitions),
        }));

        sessionTotalSets += sets.length;
        const totalReps = sets.reduce((sum, s) => sum + s.repetitions, 0);
        sessionTotalReps += totalReps;
        sessionTotalVolume += totalReps * Number(log.weight_used);

        const comparison = await OverloadService.analyzeExercisePerformance(
          db,
          userId,
          Number(log.exercise_id),
          Number(log.weight_used),
          sets,
          Number(session.id)
        );

        if (comparison.performance_state === 'improved') improvedCount++;
        else if (comparison.performance_state === 'maintained') maintainedCount++;
        else if (comparison.performance_state === 'decreased') decreasedCount++;

        if (comparison.is_personal_record) prCount++;

        enrichedLogs.push({
          ...log,
          id: Number(log.id),
          session_id: Number(log.session_id),
          exercise_id: Number(log.exercise_id),
          weight_used: Number(log.weight_used),
          exercise_order: Number(log.exercise_order),
          sets,
          total_reps: totalReps,
          volume_load: comparison.current_volume,
          estimated_1rm: comparison.current_e1rm,
          comparison,
        });
      }

      res.json({
        ...session,
        id: Number(session.id),
        template_id: session.template_id !== null ? Number(session.template_id) : null,
        duration_minutes: Number(session.duration_minutes || 0),
        location: session.location || null,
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
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST live comparison preview
  router.post('/compare', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const { exercise_id, weight_used, sets, session_id } = req.body;
      if (!exercise_id) {
        return res.status(400).json({ error: 'exercise_id is required' });
      }

      const comparison = await OverloadService.analyzeExercisePerformance(
        db,
        userId,
        Number(exercise_id),
        parseWeight(weight_used, 10.0),
        sets || [],
        session_id ? Number(session_id) : undefined
      );

      res.json(comparison);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST save workout session
  router.post('/', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const {
        template_id,
        workout_type,
        workout_date,
        started_at,
        completed_at,
        duration_minutes,
        status,
        location,
        notes,
        exercise_logs,
      } = req.body;

      if (!workout_type || !workout_date) {
        return res.status(400).json({ error: 'workout_type and workout_date are required.' });
      }

      const sessionStatus = status || 'completed';
      const normalizedLocation =
        typeof location === 'string' && location.trim().length > 0 ? location.trim() : null;

      const newSessionId = await db.transaction(async (tx) => {
        const insertedSession = await tx.queryOne<{ id: number }>(
          `INSERT INTO workout_sessions (
             user_id, template_id, workout_type, workout_date, started_at, completed_at, duration_minutes, status, location, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING id`,
          [
            userId,
            template_id || null,
            workout_type,
            workout_date,
            started_at || null,
            completed_at || new Date().toISOString(),
            duration_minutes || 0,
            sessionStatus,
            normalizedLocation,
            notes || null,
          ]
        );

        const sessionId = Number(insertedSession!.id);

        if (sessionStatus !== 'rest' && Array.isArray(exercise_logs)) {
          for (let idx = 0; idx < exercise_logs.length; idx++) {
            const elog = exercise_logs[idx];
            const insertedExLog = await tx.queryOne<{ id: number }>(
              `INSERT INTO exercise_logs (session_id, exercise_id, weight_used, exercise_order, notes)
               VALUES (?, ?, ?, ?, ?)
               RETURNING id`,
              [
                sessionId,
                elog.exercise_id,
                parseWeight(elog.weight_used, 10.0),
                elog.exercise_order || idx + 1,
                elog.notes || null,
              ]
            );

            const exLogId = Number(insertedExLog!.id);

            if (Array.isArray(elog.sets)) {
              for (let sIdx = 0; sIdx < elog.sets.length; sIdx++) {
                const set = elog.sets[sIdx];
                const reps = parseInt(set.repetitions, 10);
                await tx.execute(
                  `INSERT INTO set_logs (exercise_log_id, set_number, repetitions)
                   VALUES (?, ?, ?)`,
                  [exLogId, set.set_number || sIdx + 1, isNaN(reps) ? 0 : Math.max(0, reps)]
                );
              }
            }
          }
        }

        return sessionId;
      });

      res.status(201).json({ id: newSessionId, message: 'Workout logged successfully' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // PUT update workout session
  router.put('/:id', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const {
        template_id,
        workout_type,
        workout_date,
        started_at,
        completed_at,
        duration_minutes,
        status,
        location,
        notes,
        exercise_logs,
      } = req.body;

      const normalizedLocation =
        typeof location === 'string' && location.trim().length > 0 ? location.trim() : null;

      const owned = await db.queryOne<{ id: number }>(
        'SELECT id FROM workout_sessions WHERE id = ? AND user_id = ?',
        [id, userId]
      );
      if (!owned) {
        return res.status(404).json({ error: 'Workout session not found.' });
      }

      await db.transaction(async (tx) => {
        await tx.execute(
          `UPDATE workout_sessions
           SET template_id = ?, workout_type = ?, workout_date = ?, started_at = ?, completed_at = ?, duration_minutes = ?, status = ?, location = ?, notes = ?
           WHERE id = ? AND user_id = ?`,
          [
            template_id || null,
            workout_type,
            workout_date,
            started_at || null,
            completed_at || null,
            duration_minutes || 0,
            status || 'completed',
            normalizedLocation,
            notes || null,
            id,
            userId,
          ]
        );

        if (Array.isArray(exercise_logs)) {
          await tx.execute('DELETE FROM exercise_logs WHERE session_id = ?', [id]);

          for (let idx = 0; idx < exercise_logs.length; idx++) {
            const elog = exercise_logs[idx];
            const insertedExLog = await tx.queryOne<{ id: number }>(
              `INSERT INTO exercise_logs (session_id, exercise_id, weight_used, exercise_order, notes)
               VALUES (?, ?, ?, ?, ?)
               RETURNING id`,
              [
                id,
                elog.exercise_id,
                parseWeight(elog.weight_used, 10.0),
                elog.exercise_order || idx + 1,
                elog.notes || null,
              ]
            );

            const exLogId = Number(insertedExLog!.id);

            if (Array.isArray(elog.sets)) {
              for (let sIdx = 0; sIdx < elog.sets.length; sIdx++) {
                const set = elog.sets[sIdx];
                const reps = parseInt(set.repetitions, 10);
                await tx.execute(
                  `INSERT INTO set_logs (exercise_log_id, set_number, repetitions)
                   VALUES (?, ?, ?)`,
                  [exLogId, set.set_number || sIdx + 1, isNaN(reps) ? 0 : Math.max(0, reps)]
                );
              }
            }
          }
        }
      });

      res.json({ id, message: 'Workout updated successfully' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // DELETE workout session
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const info = await db.execute(
        'DELETE FROM workout_sessions WHERE id = ? AND user_id = ?',
        [id, userId]
      );

      if (info.rowCount === 0) {
        return res.status(404).json({ error: 'Workout session not found.' });
      }

      res.json({ message: 'Workout session deleted successfully.' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
