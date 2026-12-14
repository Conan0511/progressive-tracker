import { Router, Request, Response } from 'express';
import { DbClient } from '../db/types';
import { OverloadService } from '../services/overloadService';
import { getReqUserId } from '../services/authService';

function isUniqueConstraintError(err: any): boolean {
  return (
    err?.code === '23505' ||
    (typeof err?.message === 'string' &&
      (err.message.includes('UNIQUE constraint failed') ||
        err.message.includes('duplicate key value violates unique constraint')))
  );
}

function parseWeight(value: unknown, fallback = 10.0): number {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}

export function createExercisesRouter(db: DbClient): Router {
  const router = Router();

  // GET all exercises for authenticated user
  router.get('/', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const { muscle_group } = req.query;
      let query = `
        SELECT 
          e.*,
          COUNT(DISTINCT CASE WHEN ws.id IS NOT NULL THEN el.id END) as times_performed,
          MAX(ws.workout_date) as last_performed_date
        FROM exercises e
        LEFT JOIN exercise_logs el ON el.exercise_id = e.id
        LEFT JOIN workout_sessions ws ON el.session_id = ws.id AND ws.status = 'completed' AND ws.user_id = ?
        WHERE e.user_id = ?
      `;
      const params: any[] = [userId, userId];

      if (muscle_group && typeof muscle_group === 'string' && muscle_group !== 'All') {
        query += ` AND e.muscle_group = ?`;
        params.push(muscle_group);
      }

      query += ` GROUP BY e.id ORDER BY e.muscle_group ASC, e.name ASC`;

      const exercises = await db.queryAll<any>(query, params);

      const result = await Promise.all(
        exercises.map(async (ex) => {
          const exId = Number(ex.id);
          const intel = await OverloadService.getExerciseIntelligence(db, userId, exId);
          const previous = intel.previous;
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
        })
      );

      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // GET single exercise with detailed stats and history
  router.get('/:id', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const range = req.query.range ? parseInt(req.query.range as string, 10) : undefined;
      const location =
        typeof req.query.location === 'string' && req.query.location !== 'All'
          ? req.query.location
          : undefined;

      const stats = await OverloadService.getExerciseStats(db, userId, id, range, location);
      res.json(stats);
    } catch (err: any) {
      res.status(404).json({ error: err.message });
    }
  });

  // GET previous performance, PRs, and smart weight/location benchmarks for an exercise
  router.get('/:id/previous', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const beforeSessionId = req.query.beforeSessionId
        ? parseInt(req.query.beforeSessionId as string, 10)
        : undefined;

      const owned = await db.queryOne<{ id: number }>(
        'SELECT id FROM exercises WHERE id = ? AND user_id = ?',
        [id, userId]
      );
      if (!owned) {
        return res.status(404).json({ error: 'Exercise not found.' });
      }

      const intel = await OverloadService.getExerciseIntelligence(db, userId, id, beforeSessionId);
      res.json({
        previous: intel.previous,
        personal_record: intel.bestReps,
        personal_record_volume: intel.bestVolume,
        personal_record_e1rm: intel.bestE1RM,
        weight_benchmarks: intel.weightBenchmarks,
        location_benchmarks: intel.locationBenchmarks,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST create exercise
  router.post('/', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const { name, muscle_group, default_weight, target_min_reps, target_max_reps, notes } = req.body;

      if (!name || !muscle_group) {
        return res.status(400).json({ error: 'Exercise name and muscle group are required.' });
      }

      const minReps = parseInt(target_min_reps, 10) || 8;
      const maxReps = parseInt(target_max_reps, 10) || 12;
      const weight = parseWeight(default_weight, 10.0);

      if (minReps <= 0 || maxReps < minReps) {
        return res
          .status(400)
          .json({ error: 'Target max reps must be greater than or equal to min reps.' });
      }

      const created = await db.queryOne<any>(
        `INSERT INTO exercises (user_id, name, muscle_group, default_weight, target_min_reps, target_max_reps, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
        [userId, name.trim(), muscle_group, weight, minReps, maxReps, notes ? notes.trim() : null]
      );

      res.status(201).json(created);
    } catch (err: any) {
      if (isUniqueConstraintError(err)) {
        return res.status(400).json({ error: 'An exercise with this name already exists.' });
      }
      res.status(500).json({ error: err.message });
    }
  });

  // PUT update exercise
  router.put('/:id', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const { name, muscle_group, default_weight, target_min_reps, target_max_reps, notes } = req.body;

      if (!name || !muscle_group) {
        return res.status(400).json({ error: 'Exercise name and muscle group are required.' });
      }

      const minReps = parseInt(target_min_reps, 10) || 8;
      const maxReps = parseInt(target_max_reps, 10) || 12;
      const weight = parseWeight(default_weight, 10.0);

      if (minReps <= 0 || maxReps < minReps) {
        return res
          .status(400)
          .json({ error: 'Target max reps must be greater than or equal to min reps.' });
      }

      const updated = await db.queryOne<any>(
        `UPDATE exercises
         SET name = ?, muscle_group = ?, default_weight = ?, target_min_reps = ?, target_max_reps = ?, notes = ?
         WHERE id = ? AND user_id = ?
         RETURNING *`,
        [name.trim(), muscle_group, weight, minReps, maxReps, notes ? notes.trim() : null, id, userId]
      );

      if (!updated) {
        return res.status(404).json({ error: 'Exercise not found.' });
      }

      res.json(updated);
    } catch (err: any) {
      if (isUniqueConstraintError(err)) {
        return res.status(400).json({ error: 'An exercise with this name already exists.' });
      }
      res.status(500).json({ error: err.message });
    }
  });

  // DELETE exercise
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const id = parseInt(String(req.params.id), 10);

      const owned = await db.queryOne<{ id: number }>(
        'SELECT id FROM exercises WHERE id = ? AND user_id = ?',
        [id, userId]
      );
      if (!owned) {
        return res.status(404).json({ error: 'Exercise not found.' });
      }

      const usage = await db.queryOne<{ count: number }>(
        'SELECT COUNT(*) as count FROM exercise_logs WHERE exercise_id = ?',
        [id]
      );
      if (Number(usage?.count || 0) > 0) {
        return res.status(400).json({
          error: `Cannot delete this exercise because it has ${usage?.count} logged workout entries. Preserving your historical data is important!`,
        });
      }

      await db.transaction(async (tx) => {
        await tx.execute('DELETE FROM template_exercises WHERE exercise_id = ?', [id]);
        await tx.execute('DELETE FROM exercises WHERE id = ? AND user_id = ?', [id, userId]);
      });

      res.json({ message: 'Exercise deleted successfully' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
