import {
  DashboardSummary,
  Exercise,
  ExercisePreviousResponse,
  ExerciseStats,
  OverloadComparison,
  ScheduledWorkoutItem,
  WorkoutSession,
  WorkoutTemplate,
} from '../types';
import { localStore } from './localStore';
import { getLocalDateString } from '../utils/date';

const envApiUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL;
const API_BASE = envApiUrl ? envApiUrl.replace(/\/$/, '') : '/api';
const LOCAL_STORAGE_KEY = 'progressive_tracker_store_v1';
const AUTH_TOKEN_KEY = 'progressive_tracker_auth_token';

export interface AuthUser {
  id: number;
  username: string;
  email: string | null;
  created_at: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  user: AuthUser | null;
  has_unclaimed_owner: boolean;
  owner_workout_count: number;
}

export interface BackendStatus {
  connected: boolean;
  mode: 'cloud_postgres' | 'local_sqlite' | 'local_storage';
  database: string;
  message: string;
}

let backendStatusPromise: Promise<BackendStatus> | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setOnUnauthorized(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

export function getStoredAuthToken(): string | null {
  try {
    return typeof window !== 'undefined' ? localStorage.getItem(AUTH_TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = getStoredAuthToken();
  const headers = new Headers(init?.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(url, {
    cache: 'no-store',
    ...init,
    headers,
  });
}

/**
 * Probes /api/health once to detect whether the cloud PostgreSQL or local Express backend is reachable.
 * Allows up to 6s so serverless cold starts + cloud Postgres wake-ups succeed reliably.
 */
async function probeBackendStatus(): Promise<BackendStatus> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await apiFetch(`${API_BASE}/health`, { signal: controller.signal });
    clearTimeout(timeout);

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        connected: false,
        mode: 'local_storage',
        database: 'localStorage',
        message: 'No backend API detected. Data is stored only in this browser.',
      };
    }

    const data = await res.json();
    if (res.ok && data?.status === 'ok') {
      const isPostgres = data?.database === 'postgres' || data?.storage === 'cloud_postgres';
      return {
        connected: true,
        mode: isPostgres ? 'cloud_postgres' : 'local_sqlite',
        database: data?.database || (isPostgres ? 'postgres' : 'sqlite'),
        message: isPostgres
          ? 'Synced across all devices via Cloud PostgreSQL.'
          : 'Connected to local Express + SQLite backend.',
      };
    }

    return {
      connected: false,
      mode: 'local_storage',
      database: 'localStorage',
      message:
        data?.error ||
        'Backend API responded, but no cloud database is connected yet. Falling back to browser storage.',
    };
  } catch {
    return {
      connected: false,
      mode: 'local_storage',
      database: 'localStorage',
      message: 'Backend API unreachable. Using browser-only storage on this device.',
    };
  }
}

async function getCachedBackendStatus(forceRefresh = false): Promise<BackendStatus> {
  if (forceRefresh || !backendStatusPromise) {
    backendStatusPromise = probeBackendStatus();
  }
  return backendStatusPromise;
}

async function isRemoteBackendAvailable(): Promise<boolean> {
  const status = await getCachedBackendStatus();
  return status.connected;
}

async function handleResponse<T>(res: Response, skipAuthRedirect = false): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    if (res.status === 401 && !skipAuthRedirect) {
      setStoredAuthToken(null);
      if (onUnauthorizedCallback) onUnauthorizedCallback();
    }
    const errorBody = contentType.includes('application/json')
      ? await res.json().catch(() => ({ error: res.statusText }))
      : { error: res.statusText };
    throw new Error(errorBody.error || `HTTP ${res.status}: ${res.statusText}`);
  }
  return res.json();
}

async function withBackend<T>(remoteCall: () => Promise<T>, localCall: () => T): Promise<T> {
  if (await isRemoteBackendAvailable()) {
    return remoteCall();
  }
  return localCall();
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const api = {
  // Backend & Sync Status
  async getBackendStatus(forceRefresh = false): Promise<BackendStatus> {
    return getCachedBackendStatus(forceRefresh);
  },

  getLocalBrowserSessionCount(): number {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed?.workout_sessions) ? parsed.workout_sessions.length : 0;
    } catch {
      return 0;
    }
  },

  async uploadLocalBrowserDataToCloud(): Promise<{ message: string }> {
    const status = await getCachedBackendStatus(true);
    if (!status.connected) {
      throw new Error('Cloud backend is not connected yet.');
    }
    const { content } = localStore.exportJson();
    const payload = JSON.parse(content);
    return handleResponse<{ message: string }>(
      await apiFetch(`${API_BASE}/settings/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    );
  },

  // Dashboard
  async getDashboard(): Promise<DashboardSummary> {
    return withBackend(
      async () => handleResponse<DashboardSummary>(await apiFetch(`${API_BASE}/stats/dashboard`)),
      () => localStore.getDashboard()
    );
  },

  // Schedule
  async getSchedule(): Promise<ScheduledWorkoutItem[]> {
    return withBackend(
      async () => handleResponse<ScheduledWorkoutItem[]>(await apiFetch(`${API_BASE}/schedule`)),
      () => localStore.getSchedule()
    );
  },

  async getTodaySchedule(): Promise<any> {
    return withBackend(
      async () => handleResponse<any>(await apiFetch(`${API_BASE}/schedule/today`)),
      () => localStore.getTodaySchedule()
    );
  },

  async updateSchedule(
    items: { cycle_order: number; workout_type: string; template_id: number | null }[]
  ): Promise<ScheduledWorkoutItem[]> {
    return withBackend(
      async () =>
        handleResponse<ScheduledWorkoutItem[]>(
          await apiFetch(`${API_BASE}/schedule`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items }),
          })
        ),
      () => localStore.updateSchedule(items)
    );
  },

  // Templates
  async getTemplates(): Promise<WorkoutTemplate[]> {
    return withBackend(
      async () => handleResponse<WorkoutTemplate[]>(await apiFetch(`${API_BASE}/templates`)),
      () => localStore.getTemplates()
    );
  },

  async getTemplate(id: number): Promise<WorkoutTemplate> {
    return withBackend(
      async () => handleResponse<WorkoutTemplate>(await apiFetch(`${API_BASE}/templates/${id}`)),
      () => localStore.getTemplate(id)
    );
  },

  async createTemplate(data: Partial<WorkoutTemplate>): Promise<WorkoutTemplate> {
    return withBackend(
      async () =>
        handleResponse<WorkoutTemplate>(
          await apiFetch(`${API_BASE}/templates`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ),
      () => localStore.createTemplate(data)
    );
  },

  async updateTemplate(id: number, data: Partial<WorkoutTemplate>): Promise<WorkoutTemplate> {
    return withBackend(
      async () =>
        handleResponse<WorkoutTemplate>(
          await apiFetch(`${API_BASE}/templates/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ),
      () => localStore.updateTemplate(id, data)
    );
  },

  async deleteTemplate(id: number): Promise<{ message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ message: string }>(
          await apiFetch(`${API_BASE}/templates/${id}`, { method: 'DELETE' })
        ),
      () => localStore.deleteTemplate(id)
    );
  },

  // Exercises
  async getExercises(muscleGroup?: string): Promise<Exercise[]> {
    const url =
      muscleGroup && muscleGroup !== 'All'
        ? `${API_BASE}/exercises?muscle_group=${encodeURIComponent(muscleGroup)}`
        : `${API_BASE}/exercises`;
    return withBackend(
      async () => handleResponse<Exercise[]>(await apiFetch(url)),
      () => localStore.getExercises(muscleGroup)
    );
  },

  async getExercise(id: number, rangeDays?: number, location?: string): Promise<ExerciseStats> {
    const params = new URLSearchParams();
    if (rangeDays) params.set('range', String(rangeDays));
    if (location && location !== 'All') params.set('location', location);
    const qs = params.toString();
    const url = qs ? `${API_BASE}/exercises/${id}?${qs}` : `${API_BASE}/exercises/${id}`;
    return withBackend(
      async () => handleResponse<ExerciseStats>(await apiFetch(url)),
      () => localStore.getExercise(id, rangeDays, location)
    );
  },

  async getExercisePrevious(
    id: number,
    beforeSessionId?: number
  ): Promise<ExercisePreviousResponse> {
    const url = beforeSessionId
      ? `${API_BASE}/exercises/${id}/previous?beforeSessionId=${beforeSessionId}`
      : `${API_BASE}/exercises/${id}/previous`;
    return withBackend(
      async () => handleResponse<ExercisePreviousResponse>(await apiFetch(url)),
      () => localStore.getExercisePrevious(id, beforeSessionId)
    );
  },

  async createExercise(data: Partial<Exercise>): Promise<Exercise> {
    return withBackend(
      async () =>
        handleResponse<Exercise>(
          await apiFetch(`${API_BASE}/exercises`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ),
      () => localStore.createExercise(data)
    );
  },

  async updateExercise(id: number, data: Partial<Exercise>): Promise<Exercise> {
    return withBackend(
      async () =>
        handleResponse<Exercise>(
          await apiFetch(`${API_BASE}/exercises/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ),
      () => localStore.updateExercise(id, data)
    );
  },

  async deleteExercise(id: number): Promise<{ message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ message: string }>(
          await apiFetch(`${API_BASE}/exercises/${id}`, { method: 'DELETE' })
        ),
      () => localStore.deleteExercise(id)
    );
  },

  // Workouts
  async getWorkouts(filters?: {
    type?: string;
    status?: string;
    location?: string;
    limit?: number;
    offset?: number;
  }): Promise<WorkoutSession[]> {
    const params = new URLSearchParams();
    if (filters?.type && filters.type !== 'All') params.set('type', filters.type);
    if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
    if (filters?.location && filters.location !== 'All') params.set('location', filters.location);
    if (filters?.limit) params.set('limit', filters.limit.toString());
    if (filters?.offset) params.set('offset', filters.offset.toString());

    return withBackend(
      async () =>
        handleResponse<WorkoutSession[]>(
          await apiFetch(`${API_BASE}/workouts?${params.toString()}`)
        ),
      () => localStore.getWorkouts(filters)
    );
  },

  async getWorkout(id: number): Promise<WorkoutSession> {
    return withBackend(
      async () => handleResponse<WorkoutSession>(await apiFetch(`${API_BASE}/workouts/${id}`)),
      () => localStore.getWorkout(id)
    );
  },

  async saveWorkout(data: any): Promise<{ id: number; message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ id: number; message: string }>(
          await apiFetch(`${API_BASE}/workouts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ),
      () => localStore.saveWorkout(data)
    );
  },

  async updateWorkout(id: number, data: any): Promise<{ id: number; message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ id: number; message: string }>(
          await apiFetch(`${API_BASE}/workouts/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ),
      () => localStore.updateWorkout(id, data)
    );
  },

  async deleteWorkout(id: number): Promise<{ message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ message: string }>(
          await apiFetch(`${API_BASE}/workouts/${id}`, { method: 'DELETE' })
        ),
      () => localStore.deleteWorkout(id)
    );
  },

  async compareWorkout(data: {
    exercise_id: number;
    weight_used: number;
    sets: any[];
    session_id?: number;
  }): Promise<OverloadComparison> {
    return withBackend(
      async () =>
        handleResponse<OverloadComparison>(
          await apiFetch(`${API_BASE}/workouts/compare`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ),
      () => localStore.compareWorkout(data)
    );
  },

  // Settings & Exports
  async exportJson(): Promise<void> {
    if (await isRemoteBackendAvailable()) {
      const res = await apiFetch(`${API_BASE}/settings/export`);
      if (!res.ok) throw new Error('Failed to export JSON backup.');
      const text = await res.text();
      triggerFileDownload(
        `progressive_tracker_export_${getLocalDateString()}.json`,
        text,
        'application/json'
      );
      return;
    }
    const { filename, content } = localStore.exportJson();
    triggerFileDownload(filename, content, 'application/json');
  },

  async exportCsv(): Promise<void> {
    if (await isRemoteBackendAvailable()) {
      const res = await apiFetch(`${API_BASE}/settings/export-csv`);
      if (!res.ok) throw new Error('Failed to export CSV history.');
      const text = await res.text();
      triggerFileDownload(
        `workout_history_${getLocalDateString()}.csv`,
        text,
        'text/csv;charset=utf-8;'
      );
      return;
    }
    const { filename, content } = localStore.exportCsv();
    triggerFileDownload(filename, content, 'text/csv;charset=utf-8;');
  },

  // Authentication
  async getAuthStatus(): Promise<AuthStatusResponse> {
    return handleResponse<AuthStatusResponse>(
      await apiFetch(`${API_BASE}/auth/status`),
      true
    );
  },

  async login(identifier: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const res = await handleResponse<{ token: string; user: AuthUser }>(
      await apiFetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      }),
      true
    );
    setStoredAuthToken(res.token);
    return res;
  },

  async register(data: {
    username: string;
    email?: string;
    password: string;
  }): Promise<{ token: string; user: AuthUser }> {
    const res = await handleResponse<{ token: string; user: AuthUser }>(
      await apiFetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
      true
    );
    setStoredAuthToken(res.token);
    return res;
  },

  async claimOwner(data: {
    username: string;
    email?: string;
    password: string;
  }): Promise<{ token: string; user: AuthUser; message: string }> {
    const res = await handleResponse<{ token: string; user: AuthUser; message: string }>(
      await apiFetch(`${API_BASE}/auth/claim-owner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
      true
    );
    setStoredAuthToken(res.token);
    return res;
  },

  async logout(): Promise<void> {
    try {
      if (await isRemoteBackendAvailable()) {
        await apiFetch(`${API_BASE}/auth/logout`, { method: 'POST' });
      }
    } finally {
      setStoredAuthToken(null);
    }
  },

  async updateProfile(data: {
    username?: string;
    email?: string;
    currentPassword?: string;
    newPassword?: string;
  }): Promise<{ user: AuthUser; message: string }> {
    return handleResponse<{ user: AuthUser; message: string }>(
      await apiFetch(`${API_BASE}/auth/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
      true
    );
  },

  async importJson(payload: unknown): Promise<{ message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ message: string }>(
          await apiFetch(`${API_BASE}/settings/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        ),
      () => localStore.importJson(payload)
    );
  },

  async resetData(mode: 'history_only' | 'factory_reset'): Promise<{ message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ message: string }>(
          await apiFetch(`${API_BASE}/settings/reset`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode }),
          })
        ),
      () => localStore.resetData(mode)
    );
  },

  async seedDemo(): Promise<{ message: string }> {
    return withBackend(
      async () =>
        handleResponse<{ message: string }>(
          await apiFetch(`${API_BASE}/settings/seed-demo`, { method: 'POST' })
        ),
      () => localStore.seedDemo()
    );
  },
};
