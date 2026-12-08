import {
  LocationBenchmark,
  OverloadType,
  PerformanceState,
  PrType,
  SimpleSet,
  WeightBenchmark,
} from '../services/smartOverload';

export type MuscleGroup =
  | 'Biceps'
  | 'Triceps'
  | 'Shoulders'
  | 'Forearms'
  | 'Back'
  | 'Legs'
  | 'Chest'
  | 'Other';

export type SessionStatus = 'in_progress' | 'completed' | 'skipped' | 'rest';

export interface User {
  id: number;
  username: string;
  created_at: string;
}

export interface Exercise {
  id: number;
  name: string;
  muscle_group: MuscleGroup;
  default_weight: number;
  target_min_reps: number;
  target_max_reps: number;
  notes?: string | null;
  created_at: string;
}

export interface TemplateExerciseItem extends Exercise {
  exercise_order: number;
  default_sets: number;
}

export interface WorkoutTemplate {
  id: number;
  name: string;
  description?: string | null;
  created_at: string;
  exercises?: TemplateExerciseItem[];
}

export interface ScheduledWorkout {
  id: number;
  template_id: number | null;
  cycle_order: number;
  workout_type: string;
  template?: WorkoutTemplate | null;
}

export interface SetLog {
  id?: number;
  exercise_log_id?: number;
  set_number: number;
  repetitions: number;
}

export interface ExerciseLog {
  id?: number;
  session_id?: number;
  exercise_id: number;
  exercise_name?: string;
  muscle_group?: MuscleGroup;
  weight_used: number;
  exercise_order: number;
  notes?: string | null;
  sets: SetLog[];
}

export interface WorkoutSession {
  id?: number;
  template_id?: number | null;
  workout_type: string;
  workout_date: string;
  started_at?: string | null;
  completed_at?: string | null;
  duration_minutes?: number | null;
  status: SessionStatus;
  location?: string | null;
  notes?: string | null;
  created_at?: string;
  exercise_logs?: ExerciseLog[];
  total_reps?: number;
  total_volume?: number;
  total_exercises?: number;
  total_sets?: number;
  improvements?: {
    improved_count: number;
    maintained_count: number;
    decreased_count: number;
    pr_count: number;
  };
}

export interface OverloadComparison {
  exercise_id: number;
  exercise_name: string;
  muscle_group: MuscleGroup;
  target_min_reps: number;
  target_max_reps: number;
  current_weight: number;
  current_sets: SimpleSet[];
  current_total_reps: number;
  current_volume: number;
  current_e1rm: number;
  previous_weight?: number;
  previous_date?: string;
  previous_location?: string | null;
  previous_sets?: SimpleSet[];
  previous_total_reps?: number;
  previous_last_set_reps?: number;
  previous_volume?: number;
  previous_e1rm?: number;
  weight_difference?: number;
  rep_difference?: number;
  rep_percentage_change?: number;
  volume_difference?: number;
  volume_percentage_change?: number;
  e1rm_difference?: number;
  e1rm_percentage_change?: number;
  performance_state: PerformanceState;
  overload_type: OverloadType;
  verdict_label: string;
  verdict_detail: string;
  compared_against: 'previous' | 'same_weight' | 'baseline';
  same_weight_previous?: {
    workout_date: string;
    total_reps: number;
    best_total_reps: number;
    sets: SimpleSet[];
    rep_difference: number;
  } | null;
  target_state: 'progressing' | 'approaching' | 'target_achieved' | 'exceeded';
  is_personal_record: boolean;
  is_strength_pr: boolean;
  is_volume_pr: boolean;
  is_weight_rep_pr: boolean;
  pr_type: PrType;
  personal_record_reps: number;
  personal_record_volume: number;
  personal_record_e1rm: number;
}

export interface ExerciseStats {
  exercise: Exercise;
  total_sessions_performed: number;
  personal_record_total_reps: number;
  personal_record_volume: number;
  personal_record_e1rm: number;
  latest_performance?: {
    date: string;
    weight: number;
    location?: string | null;
    total_reps: number;
    volume_load: number;
    estimated_1rm: number;
    sets: SimpleSet[];
  };
  previous_performance?: {
    date: string;
    weight: number;
    location?: string | null;
    total_reps: number;
    volume_load: number;
    estimated_1rm: number;
    sets: SimpleSet[];
  };
  latest_comparison?: OverloadComparison | null;
  weight_benchmarks?: WeightBenchmark[];
  location_benchmarks?: LocationBenchmark[];
  locations?: string[];
  history: {
    session_id: number;
    date: string;
    weight_used: number;
    location?: string | null;
    sets: SimpleSet[];
    total_reps: number;
    volume_load: number;
    estimated_1rm: number;
  }[];
}

export interface DashboardSummary {
  user: { username: string };
  today_schedule: {
    cycle_order: number;
    workout_type: string;
    template_id: number | null;
    template_name?: string;
    is_rest: boolean;
  };
  schedule_cycle: {
    cycle_order: number;
    workout_type: string;
    template_id: number | null;
    is_current_day: boolean;
    is_completed_today: boolean;
  }[];
  stats: {
    total_workouts: number;
    workouts_this_month: number;
    current_streak: number;
    total_repetitions: number;
    total_volume?: number;
    total_personal_records: number;
  };
  recent_sessions: WorkoutSession[];
  weekly_consistency: {
    day: string;
    date: string;
    has_workout: boolean;
    workout_type?: string;
    status?: string;
  }[];
  monthly_volume: {
    month: string;
    total_reps: number;
    total_volume?: number;
    workouts_count: number;
  }[];
  recent_rep_trends: {
    date: string;
    workout_type: string;
    total_reps: number;
    total_volume?: number;
    location?: string | null;
  }[];
}
