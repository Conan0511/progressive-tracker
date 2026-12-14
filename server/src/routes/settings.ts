import { Router, Request, Response } from 'express';
import { DbClient } from '../db/types';
import { seedUserDefaults } from '../db/seed';
import { getLocalDateString } from '../utils/date';
import { getReqUserId } from '../services/authService';

export function createSettingsRouter(db: DbClient): Router {
  const router = Router();

  // GET export authenticated user's data as JSON (strictly scoped, never includes password hashes or other users)
  router.get('/export', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const [
        users,
        templates,
        scheduledWorkouts,
        exercises,
        templateExercises,
        sessions,
        exerciseLogs,
        setLogs,
      ] = await Promise.all([
        db.queryAll('SELECT id, username, created_at FROM users WHERE id = ?', [userId]),
        db.queryAll('SELECT id, name, description, created_at FROM workout_templates WHERE user_id = ?', [userId]),
        db.queryAll('SELECT id, template_id, cycle_order, workout_type FROM scheduled_workouts WHERE user_id = ?', [userId]),
        db.queryAll('SELECT id, name, muscle_group, default_weight, target_min_reps, target_max_reps, notes, created_at FROM exercises WHERE user_id = ?', [userId]),
        db.queryAll(
          `SELECT te.id, te.template_id, te.exercise_id, te.exercise_order, te.default_sets
           FROM template_exercises te
           JOIN workout_templates wt ON te.template_id = wt.id
           WHERE wt.user_id = ?`,
          [userId]
        ),
        db.queryAll('SELECT id, template_id, workout_type, workout_date, started_at, completed_at, duration_minutes, status, location, notes, created_at FROM workout_sessions WHERE user_id = ?', [userId]),
        db.queryAll(
          `SELECT el.id, el.session_id, el.exercise_id, el.weight_used, el.exercise_order, el.notes
           FROM exercise_logs el
           JOIN workout_sessions ws ON el.session_id = ws.id
           WHERE ws.user_id = ?`,
          [userId]
        ),
        db.queryAll(
          `SELECT sl.id, sl.exercise_log_id, sl.set_number, sl.repetitions
           FROM set_logs sl
           JOIN exercise_logs el ON sl.exercise_log_id = el.id
           JOIN workout_sessions ws ON el.session_id = ws.id
           WHERE ws.user_id = ?`,
          [userId]
        ),
      ]);

      const exportData = {
        version: '2.0',
        exported_at: new Date().toISOString(),
        data: {
          users,
          templates,
          scheduled_workouts: scheduledWorkouts,
          exercises,
          template_exercises: templateExercises,
          workout_sessions: sessions,
          exercise_logs: exerciseLogs,
          set_logs: setLogs,
        },
      };

      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=progressive_tracker_export_${getLocalDateString()}.json`
      );
      res.json(exportData);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST import JSON backup ONLY into the authenticated user's own isolated workspace (remaps IDs cleanly!)
  router.post('/import', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const data = req.body?.data;
      const requiredArrays = [
        'templates',
        'scheduled_workouts',
        'exercises',
        'template_exercises',
        'workout_sessions',
        'exercise_logs',
        'set_logs',
      ];

      if (!data || requiredArrays.some((key) => !Array.isArray(data[key]))) {
        return res.status(400).json({
          error:
            'Invalid backup file format. Please select a JSON export from Progressive Overload Tracker.',
        });
      }

      await db.transaction(async (tx) => {
        // Delete ONLY this user's existing records
        await tx.execute(
          `DELETE FROM set_logs WHERE exercise_log_id IN (
             SELECT el.id FROM exercise_logs el
             JOIN workout_sessions ws ON el.session_id = ws.id
             WHERE ws.user_id = ?
           )`,
          [userId]
        );
        await tx.execute(
          `DELETE FROM exercise_logs WHERE session_id IN (
             SELECT id FROM workout_sessions WHERE user_id = ?
           )`,
          [userId]
        );
        await tx.execute('DELETE FROM workout_sessions WHERE user_id = ?', [userId]);
        await tx.execute(
          `DELETE FROM template_exercises WHERE template_id IN (
             SELECT id FROM workout_templates WHERE user_id = ?
           )`,
          [userId]
        );
        await tx.execute('DELETE FROM scheduled_workouts WHERE user_id = ?', [userId]);
        await tx.execute('DELETE FROM exercises WHERE user_id = ?', [userId]);
        await tx.execute('DELETE FROM workout_templates WHERE user_id = ?', [userId]);

        const templateIdMap = new Map<number, number>();
        for (const t of data.templates) {
          const inserted = await tx.queryOne<{ id: number }>(
            `INSERT INTO workout_templates (user_id, name, description, created_at)
             VALUES (?, ?, ?, ?)
             RETURNING id`,
            [userId, t.name, t.description ?? null, t.created_at || new Date().toISOString()]
          );
          if (t.id !== undefined && t.id !== null) {
            templateIdMap.set(Number(t.id), Number(inserted!.id));
          }
        }

        const exerciseIdMap = new Map<number, number>();
        for (const e of data.exercises) {
          const inserted = await tx.queryOne<{ id: number }>(
            `INSERT INTO exercises (user_id, name, muscle_group, default_weight, target_min_reps, target_max_reps, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             RETURNING id`,
            [
              userId,
              e.name,
              e.muscle_group,
              e.default_weight ?? 10,
              e.target_min_reps ?? 8,
              e.target_max_reps ?? 12,
              e.notes ?? null,
              e.created_at || new Date().toISOString(),
            ]
          );
          if (e.id !== undefined && e.id !== null) {
            exerciseIdMap.set(Number(e.id), Number(inserted!.id));
          }
        }

        for (const s of data.scheduled_workouts) {
          const mappedTemplateId =
            s.template_id !== null && s.template_id !== undefined
              ? templateIdMap.get(Number(s.template_id)) ?? null
              : null;
          await tx.execute(
            `INSERT INTO scheduled_workouts (user_id, template_id, cycle_order, workout_type)
             VALUES (?, ?, ?, ?)`,
            [userId, mappedTemplateId, s.cycle_order, s.workout_type]
          );
        }

        for (const te of data.template_exercises) {
          const mappedTemplateId = templateIdMap.get(Number(te.template_id));
          const mappedExerciseId = exerciseIdMap.get(Number(te.exercise_id));
          if (mappedTemplateId && mappedExerciseId) {
            await tx.execute(
              `INSERT INTO template_exercises (template_id, exercise_id, exercise_order, default_sets)
               VALUES (?, ?, ?, ?)`,
              [mappedTemplateId, mappedExerciseId, te.exercise_order, te.default_sets ?? 3]
            );
          }
        }

        const sessionIdMap = new Map<number, number>();
        for (const ws of data.workout_sessions) {
          const mappedTemplateId =
            ws.template_id !== null && ws.template_id !== undefined
              ? templateIdMap.get(Number(ws.template_id)) ?? null
              : null;
          const inserted = await tx.queryOne<{ id: number }>(
            `INSERT INTO workout_sessions (user_id, template_id, workout_type, workout_date, started_at, completed_at, duration_minutes, status, location, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             RETURNING id`,
            [
              userId,
              mappedTemplateId,
              ws.workout_type,
              ws.workout_date,
              ws.started_at ?? null,
              ws.completed_at ?? null,
              ws.duration_minutes ?? 0,
              ws.status,
              ws.location ?? null,
              ws.notes ?? null,
              ws.created_at || new Date().toISOString(),
            ]
          );
          if (ws.id !== undefined && ws.id !== null) {
            sessionIdMap.set(Number(ws.id), Number(inserted!.id));
          }
        }

        const exerciseLogIdMap = new Map<number, number>();
        for (const el of data.exercise_logs) {
          const mappedSessionId = sessionIdMap.get(Number(el.session_id));
          const mappedExerciseId = exerciseIdMap.get(Number(el.exercise_id));
          if (mappedSessionId && mappedExerciseId) {
            const inserted = await tx.queryOne<{ id: number }>(
              `INSERT INTO exercise_logs (session_id, exercise_id, weight_used, exercise_order, notes)
               VALUES (?, ?, ?, ?, ?)
               RETURNING id`,
              [
                mappedSessionId,
                mappedExerciseId,
                el.weight_used,
                el.exercise_order,
                el.notes ?? null,
              ]
            );
            if (el.id !== undefined && el.id !== null) {
              exerciseLogIdMap.set(Number(el.id), Number(inserted!.id));
            }
          }
        }

        for (const sl of data.set_logs) {
          const mappedLogId = exerciseLogIdMap.get(Number(sl.exercise_log_id));
          if (mappedLogId) {
            await tx.execute(
              `INSERT INTO set_logs (exercise_log_id, set_number, repetitions)
               VALUES (?, ?, ?)`,
              [mappedLogId, sl.set_number, sl.repetitions]
            );
          }
        }

        if (tx.syncSequences) {
          await tx.syncSequences();
        }
      });

      res.json({
        message: `Imported ${data.workout_sessions.length} workout session(s) and ${data.exercises.length} exercise(s) into your account!`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // GET export workout history as CSV (strictly scoped to userId)
  router.get('/export-csv', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const rows = await db.queryAll<any>(
        `SELECT 
          ws.workout_date,
          ws.workout_type,
          ws.location,
          ws.duration_minutes,
          ws.status,
          e.name as exercise_name,
          e.muscle_group,
          el.weight_used,
          sl.set_number,
          sl.repetitions
        FROM workout_sessions ws
        LEFT JOIN exercise_logs el ON el.session_id = ws.id
        LEFT JOIN exercises e ON el.exercise_id = e.id
        LEFT JOIN set_logs sl ON sl.exercise_log_id = el.id
        WHERE ws.user_id = ?
        ORDER BY ws.workout_date DESC, ws.id DESC, el.exercise_order ASC, sl.set_number ASC`,
        [userId]
      );

      const headers = [
        'Date',
        'Workout Type',
        'Location',
        'Duration (min)',
        'Status',
        'Exercise',
        'Muscle Group',
        'Weight (kg)',
        'Set',
        'Reps',
      ];
      const csvLines = [headers.join(',')];

      rows.forEach((r) => {
        const line = [
          `"${r.workout_date || ''}"`,
          `"${r.workout_type || ''}"`,
          `"${(r.location || '').replace(/"/g, '""')}"`,
          r.duration_minutes || 0,
          `"${r.status || ''}"`,
          `"${(r.exercise_name || '').replace(/"/g, '""')}"`,
          `"${r.muscle_group || ''}"`,
          r.weight_used !== null && r.weight_used !== undefined ? r.weight_used : '',
          r.set_number || '',
          r.repetitions !== null && r.repetitions !== undefined ? r.repetitions : '',
        ];
        csvLines.push(line.join(','));
      });

      const csvContent = csvLines.join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=workout_history_${getLocalDateString()}.csv`
      );
      res.send(csvContent);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST reset workout data (strictly scoped to authenticated user)
  router.post('/reset', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const { mode } = req.body;

      if (mode === 'history_only') {
        await db.transaction(async (tx) => {
          await tx.execute(
            `DELETE FROM set_logs WHERE exercise_log_id IN (
               SELECT el.id FROM exercise_logs el
               JOIN workout_sessions ws ON el.session_id = ws.id
               WHERE ws.user_id = ?
             )`,
            [userId]
          );
          await tx.execute(
            `DELETE FROM exercise_logs WHERE session_id IN (
               SELECT id FROM workout_sessions WHERE user_id = ?
             )`,
            [userId]
          );
          await tx.execute('DELETE FROM workout_sessions WHERE user_id = ?', [userId]);
        });
        return res.json({ message: 'Your workout session history has been cleared.' });
      }

      if (mode === 'factory_reset') {
        await seedUserDefaults(db, userId, true);
        return res.json({ message: 'Your account has been reset to default templates and exercises.' });
      }

      res
        .status(400)
        .json({ error: "Invalid reset mode. Must be 'history_only' or 'factory_reset'." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST seed sample demo workouts strictly for authenticated user
  router.post('/seed-demo', async (req: Request, res: Response) => {
    try {
      const userId = getReqUserId(req);
      const userTemplates = await db.queryAll<{ id: number; name: string }>(
        'SELECT id, name FROM workout_templates WHERE user_id = ?',
        [userId]
      );
      const userExercises = await db.queryAll<{ id: number; name: string }>(
        'SELECT id, name FROM exercises WHERE user_id = ?',
        [userId]
      );

      const tplByName = new Map(userTemplates.map((t) => [t.name.toLowerCase(), Number(t.id)]));
      const exByName = new Map(userExercises.map((e) => [e.name.toLowerCase(), Number(e.id)]));

      const sampleWorkouts = [
        {
          offsetDays: 14,
          type: 'Arms',
          exercises: [
            { name: 'Preacher Curls', weight: 10, sets: [10, 8, 7] },
            { name: 'Skull Crushers', weight: 10, sets: [10, 9, 8] },
            { name: 'Front Raise', weight: 10, sets: [10, 8, 8] },
            { name: 'Lateral Raise', weight: 10, sets: [8, 8, 7] },
          ],
        },
        {
          offsetDays: 12,
          type: 'Back',
          exercises: [
            { name: 'Wide Dumbell Row', weight: 10, sets: [10, 9, 8] },
            { name: 'Close Dumbell row', weight: 10, sets: [9, 8, 8] },
            { name: 'Shrugs', weight: 10, sets: [12, 12, 12] },
          ],
        },
        {
          offsetDays: 10,
          type: 'Legs',
          exercises: [
            { name: 'RDL', weight: 10, sets: [10, 9, 9] },
            { name: 'Squats', weight: 10, sets: [10, 10, 9] },
          ],
        },
        { offsetDays: 8, type: 'Rest', exercises: [] },
        {
          offsetDays: 6,
          type: 'Arms',
          exercises: [
            { name: 'Preacher Curls', weight: 10, sets: [12, 10, 9] },
            { name: 'Skull Crushers', weight: 10, sets: [11, 10, 9] },
            { name: 'Front Raise', weight: 10, sets: [11, 9, 9] },
            { name: 'Lateral Raise', weight: 10, sets: [9, 9, 8] },
          ],
        },
        {
          offsetDays: 4,
          type: 'Back',
          exercises: [
            { name: 'Wide Dumbell Row', weight: 10, sets: [11, 10, 9] },
            { name: 'Close Dumbell row', weight: 10, sets: [10, 9, 8] },
            { name: 'Shrugs', weight: 10, sets: [14, 13, 12] },
          ],
        },
        {
          offsetDays: 1,
          type: 'Legs',
          exercises: [
            { name: 'RDL', weight: 10, sets: [11, 10, 10] },
            { name: 'Squats', weight: 10, sets: [11, 11, 10] },
          ],
        },
      ];

      await db.transaction(async (tx) => {
        await tx.execute(
          `DELETE FROM set_logs WHERE exercise_log_id IN (
             SELECT el.id FROM exercise_logs el
             JOIN workout_sessions ws ON el.session_id = ws.id
             WHERE ws.user_id = ?
           )`,
          [userId]
        );
        await tx.execute(
          `DELETE FROM exercise_logs WHERE session_id IN (
             SELECT id FROM workout_sessions WHERE user_id = ?
           )`,
          [userId]
        );
        await tx.execute('DELETE FROM workout_sessions WHERE user_id = ?', [userId]);

        for (const sw of sampleWorkouts) {
          const d = new Date();
          d.setDate(d.getDate() - sw.offsetDays);
          const dateStr = getLocalDateString(d);
          const tplId = sw.type === 'Rest' ? null : tplByName.get(sw.type.toLowerCase()) ?? null;

          const insertedSession = await tx.queryOne<{ id: number }>(
            `INSERT INTO workout_sessions (user_id, template_id, workout_type, workout_date, duration_minutes, status)
             VALUES (?, ?, ?, ?, ?, ?)
             RETURNING id`,
            [
              userId,
              tplId,
              sw.type,
              dateStr,
              sw.type === 'Rest' ? 0 : 42,
              sw.type === 'Rest' ? 'rest' : 'completed',
            ]
          );

          const sessionId = Number(insertedSession!.id);

          for (let exIdx = 0; exIdx < sw.exercises.length; exIdx++) {
            const ex = sw.exercises[exIdx];
            const exId = exByName.get(ex.name.toLowerCase());
            if (!exId) continue;

            const insertedEx = await tx.queryOne<{ id: number }>(
              `INSERT INTO exercise_logs (session_id, exercise_id, weight_used, exercise_order)
               VALUES (?, ?, ?, ?)
               RETURNING id`,
              [sessionId, exId, ex.weight, exIdx + 1]
            );
            const exLogId = Number(insertedEx!.id);

            for (let sIdx = 0; sIdx < ex.sets.length; sIdx++) {
              await tx.execute(
                `INSERT INTO set_logs (exercise_log_id, set_number, repetitions)
                 VALUES (?, ?, ?)`,
                [exLogId, sIdx + 1, ex.sets[sIdx]]
              );
            }
          }
        }
      });

      res.json({
        message: 'Sample workout data generated for your account!',
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
