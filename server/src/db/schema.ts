import { DbClient } from './types';

export const SQLITE_SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS user_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workout_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS scheduled_workouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  template_id INTEGER REFERENCES workout_templates(id) ON DELETE SET NULL,
  cycle_order INTEGER NOT NULL,
  workout_type TEXT NOT NULL,
  UNIQUE(user_id, cycle_order)
);

CREATE TABLE IF NOT EXISTS exercises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  muscle_group TEXT NOT NULL,
  default_weight REAL NOT NULL DEFAULT 10.0,
  target_min_reps INTEGER NOT NULL DEFAULT 8,
  target_max_reps INTEGER NOT NULL DEFAULT 12,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS template_exercises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  exercise_order INTEGER NOT NULL,
  default_sets INTEGER NOT NULL DEFAULT 3,
  UNIQUE(template_id, exercise_id),
  UNIQUE(template_id, exercise_order)
);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  template_id INTEGER REFERENCES workout_templates(id) ON DELETE SET NULL,
  workout_type TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  duration_minutes INTEGER DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('in_progress', 'completed', 'skipped', 'rest')),
  location TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS exercise_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
  weight_used REAL NOT NULL,
  exercise_order INTEGER NOT NULL,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS set_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exercise_log_id INTEGER NOT NULL REFERENCES exercise_logs(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL,
  repetitions INTEGER NOT NULL CHECK(repetitions >= 0),
  UNIQUE(exercise_log_id, set_number)
);
`;

export const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  created_at TEXT NOT NULL DEFAULT to_char(NOW(), 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS user_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT to_char(NOW(), 'YYYY-MM-DD HH24:MI:SS'),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workout_templates (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT to_char(NOW(), 'YYYY-MM-DD HH24:MI:SS'),
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS scheduled_workouts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  template_id INTEGER REFERENCES workout_templates(id) ON DELETE SET NULL,
  cycle_order INTEGER NOT NULL,
  workout_type TEXT NOT NULL,
  UNIQUE(user_id, cycle_order)
);

CREATE TABLE IF NOT EXISTS exercises (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  muscle_group TEXT NOT NULL,
  default_weight DOUBLE PRECISION NOT NULL DEFAULT 10.0,
  target_min_reps INTEGER NOT NULL DEFAULT 8,
  target_max_reps INTEGER NOT NULL DEFAULT 12,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT to_char(NOW(), 'YYYY-MM-DD HH24:MI:SS'),
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS template_exercises (
  id SERIAL PRIMARY KEY,
  template_id INTEGER NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  exercise_order INTEGER NOT NULL,
  default_sets INTEGER NOT NULL DEFAULT 3,
  UNIQUE(template_id, exercise_id),
  UNIQUE(template_id, exercise_order)
);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
  template_id INTEGER REFERENCES workout_templates(id) ON DELETE SET NULL,
  workout_type TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  duration_minutes INTEGER DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('in_progress', 'completed', 'skipped', 'rest')),
  location TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT to_char(NOW(), 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS exercise_logs (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
  weight_used DOUBLE PRECISION NOT NULL,
  exercise_order INTEGER NOT NULL,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS set_logs (
  id SERIAL PRIMARY KEY,
  exercise_log_id INTEGER NOT NULL REFERENCES exercise_logs(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL,
  repetitions INTEGER NOT NULL CHECK(repetitions >= 0),
  UNIQUE(exercise_log_id, set_number)
);
`;

async function migrateSqliteToMultiUser(db: DbClient): Promise<void> {
  const userCols = await db.queryAll<{ name: string }>('PRAGMA table_info(users)');
  const userColNames = new Set(userCols.map((c) => c.name));

  if (!userColNames.has('email')) {
    await db.execRaw('ALTER TABLE users ADD COLUMN email TEXT;');
  }
  if (!userColNames.has('password_hash')) {
    await db.execRaw('ALTER TABLE users ADD COLUMN password_hash TEXT;');
  }
  await db.execRaw('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);');

  const tplCols = await db.queryAll<{ name: string }>('PRAGMA table_info(workout_templates)');
  const tplColNames = new Set(tplCols.map((c) => c.name));

  if (!tplColNames.has('user_id')) {
    // Ensure user id=1 exists before rebuilding tables with FK -> users(id)
    await db.execute(
      `INSERT INTO users (id, username) VALUES (1, 'Athlete') ON CONFLICT (id) DO NOTHING`
    );

    // Rebuild tables to add user_id and replace single-column UNIQUE with composite UNIQUE(user_id, ...)
    // Preserves 100% of existing IDs and rows under user_id = 1.
    await db.execRaw(`
      PRAGMA foreign_keys = OFF;
      BEGIN TRANSACTION;

      CREATE TABLE workout_templates_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        UNIQUE(user_id, name)
      );
      INSERT INTO workout_templates_new (id, user_id, name, description, created_at)
      SELECT id, 1, name, description, created_at FROM workout_templates;
      DROP TABLE workout_templates;
      ALTER TABLE workout_templates_new RENAME TO workout_templates;

      CREATE TABLE scheduled_workouts_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
        template_id INTEGER REFERENCES workout_templates(id) ON DELETE SET NULL,
        cycle_order INTEGER NOT NULL,
        workout_type TEXT NOT NULL,
        UNIQUE(user_id, cycle_order)
      );
      INSERT INTO scheduled_workouts_new (id, user_id, template_id, cycle_order, workout_type)
      SELECT id, 1, template_id, cycle_order, workout_type FROM scheduled_workouts;
      DROP TABLE scheduled_workouts;
      ALTER TABLE scheduled_workouts_new RENAME TO scheduled_workouts;

      CREATE TABLE exercises_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        muscle_group TEXT NOT NULL,
        default_weight REAL NOT NULL DEFAULT 10.0,
        target_min_reps INTEGER NOT NULL DEFAULT 8,
        target_max_reps INTEGER NOT NULL DEFAULT 12,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        UNIQUE(user_id, name)
      );
      INSERT INTO exercises_new (id, user_id, name, muscle_group, default_weight, target_min_reps, target_max_reps, notes, created_at)
      SELECT id, 1, name, muscle_group, default_weight, target_min_reps, target_max_reps, notes, created_at FROM exercises;
      DROP TABLE exercises;
      ALTER TABLE exercises_new RENAME TO exercises;

      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }

  const sessCols = await db.queryAll<{ name: string }>('PRAGMA table_info(workout_sessions)');
  const sessColNames = new Set(sessCols.map((c) => c.name));
  if (!sessColNames.has('user_id')) {
    await db.execRaw(
      'ALTER TABLE workout_sessions ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;'
    );
  }
  if (!sessColNames.has('location')) {
    await db.execRaw('ALTER TABLE workout_sessions ADD COLUMN location TEXT;');
  }

  await db.execRaw(`
    CREATE INDEX IF NOT EXISTS idx_sessions_date ON workout_sessions(workout_date);
    CREATE INDEX IF NOT EXISTS idx_sessions_status ON workout_sessions(status);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON workout_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_templates_user ON workout_templates(user_id);
    CREATE INDEX IF NOT EXISTS idx_schedule_user ON scheduled_workouts(user_id);
    CREATE INDEX IF NOT EXISTS idx_exercises_user ON exercises(user_id);
    CREATE INDEX IF NOT EXISTS idx_exercise_logs_session ON exercise_logs(session_id);
    CREATE INDEX IF NOT EXISTS idx_exercise_logs_exercise ON exercise_logs(exercise_id);
    CREATE INDEX IF NOT EXISTS idx_set_logs_exercise_log ON set_logs(exercise_log_id);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
  `);
}

async function migratePostgresToMultiUser(db: DbClient): Promise<void> {
  // Ensure user id=1 exists if there is pre-existing data
  const tplCount = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*) as count FROM workout_templates'
  );
  if (Number(tplCount?.count || 0) > 0) {
    await db.execute(
      `INSERT INTO users (id, username) VALUES (1, 'Athlete') ON CONFLICT (id) DO NOTHING`
    );
  }

  await db.execRaw(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);

    ALTER TABLE workout_templates ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE;
    ALTER TABLE scheduled_workouts ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE;
    ALTER TABLE exercises ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE;
    ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE;
    ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS location TEXT;

    ALTER TABLE workout_templates DROP CONSTRAINT IF EXISTS workout_templates_name_key;
    ALTER TABLE scheduled_workouts DROP CONSTRAINT IF EXISTS scheduled_workouts_cycle_order_key;
    ALTER TABLE exercises DROP CONSTRAINT IF EXISTS exercises_name_key;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_workout_templates_user_name ON workout_templates(user_id, name);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_scheduled_workouts_user_order ON scheduled_workouts(user_id, cycle_order);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_exercises_user_name ON exercises(user_id, name);

    CREATE INDEX IF NOT EXISTS idx_sessions_date ON workout_sessions(workout_date);
    CREATE INDEX IF NOT EXISTS idx_sessions_status ON workout_sessions(status);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON workout_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_templates_user ON workout_templates(user_id);
    CREATE INDEX IF NOT EXISTS idx_schedule_user ON scheduled_workouts(user_id);
    CREATE INDEX IF NOT EXISTS idx_exercises_user ON exercises(user_id);
    CREATE INDEX IF NOT EXISTS idx_exercise_logs_session ON exercise_logs(session_id);
    CREATE INDEX IF NOT EXISTS idx_exercise_logs_exercise ON exercise_logs(exercise_id);
    CREATE INDEX IF NOT EXISTS idx_set_logs_exercise_log ON set_logs(exercise_log_id);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
  `);
}

export async function initSchema(db: DbClient): Promise<void> {
  const sql = db.dialect === 'postgres' ? POSTGRES_SCHEMA_SQL : SQLITE_SCHEMA_SQL;
  await db.execRaw(sql);

  if (db.dialect === 'postgres') {
    await migratePostgresToMultiUser(db);
  } else {
    await migrateSqliteToMultiUser(db);
  }
}
