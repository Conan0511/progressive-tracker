import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  ArrowRight,
  ChevronRight,
  Moon,
  Check,
  Flame,
  Trophy,
  ArrowUpRight,
  Clock,
  MapPin,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { api } from '../services/api';
import { DashboardSummary, Exercise, WorkoutSession } from '../types';
import { Button } from '../components/common/Button';
import { WorkoutHeatmap } from '../components/common/WorkoutHeatmap';
import { useTheme } from '../context/ThemeContext';
import { formatDaysAgo, formatShortDate, getLocalDateString } from '../utils/date';
import { computeSmartTarget, formatWeight } from '../utils/smartOverload';

interface DashboardPageProps {
  onStartWorkout: (templateId?: number, workoutType?: string) => void;
  onNavigateToProgress: (exerciseId?: number) => void;
  onNavigateToHistory: () => void;
  onNavigateToSchedule: () => void;
  onViewSessionDetail: (session: WorkoutSession) => void;
}

const ChartTooltip = ({ active, payload, colors, metric }: any) => {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  const isVol = metric === 'total_volume';
  return (
    <div
      style={{
        backgroundColor: '#1B1F2A',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: '12px',
        padding: '10px 14px',
        boxShadow: '0 12px 30px rgba(0,0,0,0.55)',
      }}
    >
      <p style={{ color: colors.textMuted, fontSize: '11px', marginBottom: '2px', fontWeight: 500 }}>
        {formatShortDate(row?.date)}
        {row?.workout_type ? ` · ${row.workout_type}` : ''}
        {row?.location ? ` · ${row.location}` : ''}
      </p>
      <p
        style={{
          color: colors.text,
          fontSize: '17px',
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {Number(payload[0].value || 0).toLocaleString()}{' '}
        <span style={{ fontSize: '12px', color: colors.textMuted, fontWeight: 500 }}>
          {isVol ? 'kg vol' : 'reps'}
        </span>
      </p>
      {isVol && row?.total_reps ? (
        <p style={{ color: colors.textDim, fontSize: '11px', marginTop: '2px' }}>
          {row.total_reps} total reps
        </p>
      ) : !isVol && row?.total_volume ? (
        <p style={{ color: colors.textDim, fontSize: '11px', marginTop: '2px' }}>
          {Number(row.total_volume).toLocaleString()} kg volume
        </p>
      ) : null}
    </div>
  );
};

const MUSCLE_FILLS = ['#FF5A1F', '#F59E0B', '#22E58B', '#38BDF8', '#A78BFA', '#94A3B8'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onStartWorkout,
  onNavigateToProgress,
  onNavigateToHistory,
  onNavigateToSchedule,
  onViewSessionDetail,
}) => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSplitTab, setSelectedSplitTab] = useState<string>('Up Next');
  const [trendWindow, setTrendWindow] = useState<'7' | '15' | 'all'>('all');
  const [trendMetric, setTrendMetric] = useState<'total_volume' | 'total_reps'>('total_volume');
  const [cadenceView, setCadenceView] = useState<'14d' | '12w'>('14d');
  const { colors } = useTheme();

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const summary = await api.getDashboard();
      setData(summary);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const mergedConsistency = useMemo(() => {
    if (!data) return [];
    const map = new Map<
      string,
      { day: string; date: string; has_workout: boolean; workout_type?: string; status?: string }
    >();
    (data.weekly_consistency || []).forEach((d) => map.set(d.date, { ...d }));
    (data.recent_sessions || []).forEach((s) => {
      if (!map.has(s.workout_date) || !map.get(s.workout_date)?.has_workout) {
        map.set(s.workout_date, {
          day: '',
          date: s.workout_date,
          has_workout: true,
          workout_type: s.workout_type,
          status: s.status,
        });
      }
    });
    return Array.from(map.values());
  }, [data]);

  // Last 14 days cadence pills (high signal even for newer athletes)
  const last14Days = useMemo(() => {
    const todayStr = getLocalDateString();
    const map = new Map(mergedConsistency.map((d) => [d.date, d]));
    const now = new Date();
    const out: {
      date: string;
      dayNum: number;
      dayShort: string;
      isToday: boolean;
      trained: boolean;
      isRest: boolean;
      workoutType?: string;
    }[] = [];

    for (let offset = 13; offset >= 0; offset--) {
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const entry = map.get(dateStr);
      const isRest =
        (entry?.workout_type || '').toLowerCase() === 'rest' || entry?.status === 'rest';
      out.push({
        date: dateStr,
        dayNum: d.getDate(),
        dayShort: DAY_SHORT[d.getDay()],
        isToday: dateStr === todayStr,
        trained: Boolean(entry?.has_workout && !isRest),
        isRest: Boolean(entry?.has_workout && isRest),
        workoutType: entry?.workout_type,
      });
    }
    return out;
  }, [mergedConsistency]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[55vh] text-xs text-tracker-textMuted">
        Loading training data…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="py-12 max-w-md mx-auto text-center space-y-3">
        <p className="text-sm text-red-400">{error || 'Unable to load dashboard'}</p>
        <Button onClick={fetchDashboard} variant="secondary" size="sm">
          Retry
        </Button>
      </div>
    );
  }

  const {
    today_schedule,
    schedule_cycle,
    stats,
    recent_sessions,
    recent_rep_trends,
    templates = [],
    exercise_snapshots = [],
  } = data;

  const currentCycleIdx = schedule_cycle.findIndex(
    (item) => item.cycle_order === today_schedule.cycle_order
  );
  const orderedFromCurrent =
    currentCycleIdx >= 0
      ? [...schedule_cycle.slice(currentCycleIdx + 1), ...schedule_cycle.slice(0, currentCycleIdx)]
      : schedule_cycle;
  const nextCycleTraining = orderedFromCurrent.find(
    (item) => item.workout_type.toLowerCase() !== 'rest'
  );
  const primaryTarget = today_schedule.is_rest
    ? {
        template_id: nextCycleTraining?.template_id || templates[0]?.id,
        workout_type: nextCycleTraining?.workout_type || templates[0]?.name || 'Arms',
      }
    : {
        template_id: today_schedule.template_id || undefined,
        workout_type: today_schedule.workout_type,
      };

  const targetTemplate = templates.find(
    (t) =>
      t.id === primaryTarget.template_id ||
      t.name.toLowerCase() === primaryTarget.workout_type.toLowerCase()
  );

  // Exercises shown inside the Hero Mission Deck (with split tabs)
  const otherTemplateTabs = templates
    .map((t) => t.name)
    .filter((name) => name.toLowerCase() !== primaryTarget.workout_type.toLowerCase());
  const splitTabs = ['Up Next', ...otherTemplateTabs, 'All'];
  const visibleExercises: Exercise[] = (() => {
    if (selectedSplitTab === 'All') return exercise_snapshots;
    const tpl =
      selectedSplitTab === 'Up Next'
        ? targetTemplate
        : templates.find((t) => t.name === selectedSplitTab);
    if (!tpl?.exercises?.length) return exercise_snapshots;
    const orderMap = new Map(tpl.exercises.map((e, i) => [e.id, i]));
    return exercise_snapshots
      .filter((ex) => orderMap.has(ex.id))
      .sort((a, b) => (orderMap.get(a.id) ?? 99) - (orderMap.get(b.id) ?? 99));
  })();

  // Calculate overload mission sum for the currently viewed split
  const exercisesWithHistory = visibleExercises.filter((e) => (e.last_performance?.total_reps || 0) > 0);
  const prevSplitTotal = exercisesWithHistory.reduce(
    (sum, e) => sum + (e.last_performance?.total_reps || 0),
    0
  );
  const targetSplitTotal = prevSplitTotal + exercisesWithHistory.length;

  // Chart data with unique human-friendly labels (fixes duplicate x-axis dates & clipped edge!)
  const rawTrends =
    trendWindow === '7'
      ? recent_rep_trends.slice(-7)
      : trendWindow === '15'
        ? recent_rep_trends.slice(-15)
        : recent_rep_trends;

  const chartData = rawTrends.map((row: any, idx: number) => {
    const dateStr = row.workout_date || row.date || '';
    const sameDateCount = rawTrends.filter(
      (r: any, j: number) => j < idx && (r.workout_date || r.date) === dateStr
    ).length;
    const baseLabel = formatShortDate(dateStr) || `#${idx + 1}`;
    return {
      ...row,
      date: dateStr,
      axisLabel: sameDateCount > 0 ? `${baseLabel} (${sameDateCount + 1})` : baseLabel,
    };
  });

  const avgSessionValue =
    chartData.length > 0
      ? Math.round(
          chartData.reduce((sum, r) => sum + Number(r[trendMetric] || 0), 0) / chartData.length
        )
      : 0;
  const latestTrendValue =
    chartData.length > 0 ? Number(chartData[chartData.length - 1][trendMetric] || 0) : null;
  const latestVsAvgPct =
    latestTrendValue !== null && avgSessionValue > 0
      ? Math.round(((latestTrendValue - avgSessionValue) / avgSessionValue) * 100)
      : null;

  const trainedLast14 = last14Days.filter((d) => d.trained).length;

  // Top PRs sorted by Strength PR (Est. 1RM) first, falling back to Rep PR
  const topPRs = [...exercise_snapshots]
    .filter((ex) => (ex.personal_record_e1rm || 0) > 0 || (ex.personal_record_reps || 0) > 0)
    .sort(
      (a, b) =>
        (b.personal_record_e1rm || 0) - (a.personal_record_e1rm || 0) ||
        (b.personal_record_reps || 0) - (a.personal_record_reps || 0)
    )
    .slice(0, 6);

  // Muscle distribution with high-contrast athletic bars
  const muscleTotals = new Map<string, number>();
  exercise_snapshots.forEach((ex) => {
    const count = ex.times_performed || 0;
    if (count > 0) {
      muscleTotals.set(ex.muscle_group, (muscleTotals.get(ex.muscle_group) || 0) + count);
    }
  });
  const totalMuscleLogs = Array.from(muscleTotals.values()).reduce((a, b) => a + b, 0);
  const muscleBreakdown = Array.from(muscleTotals.entries())
    .map(([group, count], idx) => ({
      group,
      count,
      pct: totalMuscleLogs > 0 ? Math.round((count / totalMuscleLogs) * 100) : 0,
      color: MUSCLE_FILLS[idx % MUSCLE_FILLS.length],
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return (
    <div className="space-y-6">
      {/* ─── 1. SIGNATURE FOCAL HERO: "Today's Overload Mission" (Strava / WHOOP / Hevy craft) ─── */}
      <section className="hero-surface rounded-2xl p-5 sm:p-7">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8 items-start">
          {/* LEFT (65%): Mission Headline, Primary CTA & Inline Targets to Beat */}
          <div className="xl:col-span-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-tracker-accent">
                    <span className="w-1.5 h-1.5 rounded-full bg-tracker-accent" />
                    Day {today_schedule.cycle_order} of {schedule_cycle.length}
                  </span>
                  {stats.current_streak > 0 && (
                    <>
                      <span className="text-white/20">·</span>
                      <span className="inline-flex items-center gap-1 text-[#22E58B] font-semibold">
                        <Flame className="w-3.5 h-3.5" />
                        {stats.current_streak}-day streak
                      </span>
                    </>
                  )}
                  {today_schedule.is_completed_today && (
                    <>
                      <span className="text-white/20">·</span>
                      <span className="inline-flex items-center gap-1 text-[#22E58B] font-medium">
                        <Check className="w-3.5 h-3.5" /> Logged today
                      </span>
                    </>
                  )}
                </div>

                <h1
                  className="font-display text-4xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-none bg-clip-text text-transparent"
                  style={{
                    backgroundImage:
                      'linear-gradient(180deg, #FFFFFF 0%, #D9DDE7 62%, #8F97A8 100%)',
                  }}
                >
                  {today_schedule.is_rest ? 'Rest Day' : `${today_schedule.workout_type} Day`}
                </h1>
              </div>

              {/* Single Primary Action */}
              <div className="flex items-center gap-2.5 shrink-0">
                {today_schedule.is_rest && (
                  <Button
                    variant="secondary"
                    size="md"
                    icon={<Moon className="w-4 h-4" />}
                    onClick={() => onStartWorkout(undefined, 'Rest')}
                  >
                    Log Rest
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Play className="w-4 h-4 fill-current" />}
                  onClick={() => onStartWorkout(primaryTarget.template_id, primaryTarget.workout_type)}
                  className="px-5 rounded-xl"
                >
                  {today_schedule.is_rest
                    ? `Train ${primaryTarget.workout_type}`
                    : `Start ${primaryTarget.workout_type}`}
                </Button>
              </div>
            </div>

            {/* Inline Targets to Beat (tightly proportioned, ZERO empty black voids!) */}
            <div className="rounded-xl bg-[#0F1117]/80 border border-white/[0.06] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.06]">
                <span className="type-kicker text-tracker-textDim">Targets to Beat</span>
                <div className="flex items-center gap-3 text-xs">
                  {splitTabs.map((tab) => {
                    const active = selectedSplitTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setSelectedSplitTab(tab)}
                        className={`transition-colors font-medium ${
                          active
                            ? 'text-tracker-accent font-semibold'
                            : 'text-tracker-textDim hover:text-tracker-textMuted'
                        }`}
                      >
                        {tab === 'Up Next' ? primaryTarget.workout_type : tab}
                      </button>
                    );
                  })}
                </div>
              </div>

              {visibleExercises.length > 0 ? (
                <div className="divide-y divide-white/[0.05]">
                  {visibleExercises.map((ex) => {
                    const last = ex.last_performance;
                    const weight = last ? last.weight_used : ex.default_weight;
                    const smartTarget = last
                      ? computeSmartTarget({
                          currentWeight: weight,
                          numSets: last.sets.length || 3,
                          targetMinReps: ex.target_min_reps,
                          targetMaxReps: ex.target_max_reps,
                          previous: {
                            session_id: last.session_id,
                            workout_date: last.workout_date,
                            weight_used: last.weight_used,
                            location: last.location ?? null,
                            sets: last.sets,
                            total_reps: last.total_reps,
                            last_set_reps: last.last_set_reps,
                            volume_load: last.volume_load ?? last.weight_used * last.total_reps,
                            estimated_1rm: last.estimated_1rm ?? 0,
                          },
                        })
                      : null;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => onNavigateToProgress(ex.id)}
                        className="w-full text-left px-4 py-3 hover:bg-white/[0.03] transition-colors flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5">
                            <span className="text-[14px] font-semibold text-tracker-text truncate">
                              {ex.name}
                            </span>
                            <span className="text-[11px] text-tracker-textDim hidden md:inline">
                              {ex.muscle_group}
                            </span>
                          </div>
                          {last && (
                            <p className="text-xs text-tracker-textDim mt-0.5 font-mono-numbers">
                              {last.sets.map((s) => s.repetitions).join(' · ')}
                              {last.location ? ` · ${last.location}` : ''}
                              <span className="ml-2 opacity-70">{formatDaysAgo(last.workout_date)}</span>
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 font-mono-numbers">
                          <span className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs font-semibold text-tracker-textMuted whitespace-nowrap">
                            {formatWeight(weight)} kg
                          </span>
                          {smartTarget ? (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap ${
                                smartTarget.mode === 'level_up'
                                  ? 'bg-tracker-accent/15 border-tracker-accent/35 text-tracker-accent'
                                  : 'bg-[#22E58B]/12 border-[#22E58B]/25 text-[#22E58B]'
                              }`}
                              title={smartTarget.detail}
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              {smartTarget.mode === 'level_up' && smartTarget.suggested_next_weight
                                ? `Try ${formatWeight(smartTarget.suggested_next_weight)} kg`
                                : `${last!.total_reps + 1}+ reps`}
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg bg-white/[0.04] text-xs font-medium text-tracker-textDim whitespace-nowrap">
                              {ex.target_min_reps}–{ex.target_max_reps} reps
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-tracker-textDim py-6 text-center">
                  No exercises in this split yet.
                </p>
              )}

              {/* Quick Split Launch Footer */}
              <div className="px-4 py-2.5 bg-white/[0.02] border-t border-white/[0.05] flex flex-wrap items-center gap-2 text-xs">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onStartWorkout(tpl.id, tpl.name)}
                    className="px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.09] text-tracker-textMuted hover:text-tracker-text transition-colors font-medium"
                  >
                    {tpl.name}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onStartWorkout(undefined, 'Custom')}
                  className="px-2.5 py-1 rounded-md text-tracker-accent hover:bg-tracker-accent/10 transition-colors font-medium"
                >
                  + Custom
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT (35%): Asymmetric Athletic Telemetry Cluster */}
          <div className="xl:col-span-4 space-y-3">
            {/* Dominant Focal KPI */}
            <div className="rounded-xl bg-[#0F1117]/85 border border-white/[0.07] p-5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="type-kicker text-tracker-textDim">Total Volume</span>
                {latestVsAvgPct !== null && (
                  <span
                    className={`text-xs font-semibold font-mono-numbers px-2 py-0.5 rounded-md ${
                      latestVsAvgPct >= 0
                        ? 'bg-[#22E58B]/12 text-[#22E58B]'
                        : 'bg-white/[0.06] text-tracker-textMuted'
                    }`}
                  >
                    {latestVsAvgPct >= 0 ? `+${latestVsAvgPct}%` : `${latestVsAvgPct}%`}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2.5 pt-1">
                <span className="font-display text-4xl sm:text-5xl font-extrabold text-tracker-text font-mono-numbers tracking-[-0.04em] leading-none">
                  {stats.total_volume && stats.total_volume > 0
                    ? Math.round(stats.total_volume).toLocaleString()
                    : stats.total_repetitions.toLocaleString()}
                </span>
                <span className="text-sm font-semibold text-tracker-textMuted">
                  {stats.total_volume && stats.total_volume > 0 ? 'kg' : 'reps'}
                </span>
              </div>
              <p className="text-xs text-tracker-textDim font-mono-numbers">
                {stats.total_repetitions.toLocaleString()} reps · {stats.total_workouts}{' '}
                {stats.total_workouts === 1 ? 'session' : 'sessions'}
              </p>
            </div>

            {/* 3 Supporting Telemetry Wells */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#0F1117]/75 border border-white/[0.06] p-3.5">
                <p className="text-[11px] font-medium text-tracker-textDim">PRs</p>
                <p className="font-display text-3xl font-extrabold text-tracker-text font-mono-numbers mt-1 leading-none">
                  {stats.total_personal_records}
                </p>
              </div>

              <div className="rounded-xl bg-[#0F1117]/75 border border-white/[0.06] p-3.5">
                <p className="text-[11px] font-medium text-tracker-textDim">14d</p>
                <p className="font-display text-3xl font-extrabold text-[#22E58B] font-mono-numbers mt-1 leading-none">
                  {trainedLast14}
                </p>
              </div>

              <div className="rounded-xl bg-[#0F1117]/75 border border-white/[0.06] p-3.5">
                <p className="text-[11px] font-medium text-tracker-textDim">Last</p>
                <p className="font-display text-lg font-extrabold text-tracker-text mt-1.5 leading-tight truncate">
                  {stats.last_workout ? formatDaysAgo(stats.last_workout.workout_date) : '—'}
                </p>
              </div>
            </div>

            {/* Compact Tactile Rotation Strip inside Hero Right */}
            <div className="rounded-xl bg-[#0F1117]/75 border border-white/[0.06] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="type-kicker text-tracker-textDim">
                  {schedule_cycle.length}-Day Rotation
                </span>
                <button
                  type="button"
                  onClick={onNavigateToSchedule}
                  className="text-xs text-tracker-textMuted hover:text-tracker-text transition-colors"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {schedule_cycle.map((item) => {
                  const isNext = item.is_current_day;
                  return (
                    <button
                      key={item.cycle_order}
                      type="button"
                      onClick={() => onStartWorkout(item.template_id || undefined, item.workout_type)}
                      className={`px-2.5 py-2 rounded-lg text-left transition-all border ${
                        isNext
                          ? 'bg-tracker-accent/15 border-tracker-accent/50 text-tracker-text'
                          : 'bg-white/[0.025] border-white/[0.05] text-tracker-textMuted hover:bg-white/[0.06] hover:text-tracker-text'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono-numbers">
                        <span className={isNext ? 'text-tracker-accent font-bold' : 'text-tracker-textDim'}>
                          {String(item.cycle_order).padStart(2, '0')}
                        </span>
                        {isNext && <span className="w-1.5 h-1.5 rounded-full bg-tracker-accent" />}
                      </div>
                      <p className="text-xs font-semibold truncate mt-0.5">{item.workout_type}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── 2. BAND 1: Rep Volume Curve (Left) + 14-Day Cadence & Recent Sessions (Right) ─── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT (7 cols): Rep Volume Progression + Muscle Distribution */}
        <div className="xl:col-span-7 space-y-6">
          {/* Volume & Rep Curve */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-tracker-text">
                {trendMetric === 'total_volume' ? 'Training Volume (kg)' : 'Rep Volume'}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-[#0F1117] p-1 rounded-lg border border-white/[0.06]">
                  {([
                    { key: 'total_volume', label: 'Volume' },
                    { key: 'total_reps', label: 'Reps' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setTrendMetric(opt.key)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        trendMetric === opt.key
                          ? 'bg-tracker-accent text-tracker-accentText font-bold'
                          : 'text-tracker-textDim hover:text-tracker-textMuted'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 bg-[#0F1117] p-1 rounded-lg border border-white/[0.06]">
                  {([
                    { key: '7', label: '7S' },
                    { key: '15', label: '15S' },
                    { key: 'all', label: 'All' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setTrendWindow(opt.key)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        trendWindow === opt.key
                          ? 'bg-tracker-surfaceLight text-tracker-text'
                          : 'text-tracker-textDim hover:text-tracker-textMuted'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {chartData.length > 0 ? (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={chartData}
                    margin={{ top: 12, right: 20, left: -12, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="emberVolumeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={colors.accent} stopOpacity={0.28} />
                        <stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 4"
                      stroke="rgba(255,255,255,0.05)"
                      vertical={false}
                    />
                    {avgSessionValue > 0 && chartData.length > 1 && (
                      <ReferenceLine
                        y={avgSessionValue}
                        stroke="rgba(255,255,255,0.18)"
                        strokeDasharray="4 4"
                        label={{
                          value: `Avg ${avgSessionValue.toLocaleString()}`,
                          position: 'insideTopRight',
                          fill: colors.textDim,
                          fontSize: 10,
                        }}
                      />
                    )}
                    <XAxis
                      dataKey="axisLabel"
                      stroke={colors.textDim}
                      tick={{ fill: colors.textMuted, fontSize: 11 }}
                      padding={{ left: 16, right: 16 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      stroke={colors.textDim}
                      tick={{ fill: colors.textDim, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ChartTooltip colors={colors} metric={trendMetric} />} />
                    <Area
                      type="monotone"
                      dataKey={trendMetric}
                      stroke={colors.accent}
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#emberVolumeGrad)"
                      dot={{ r: 3.5, fill: colors.accent, strokeWidth: 2, stroke: colors.surface }}
                      activeDot={{ r: 6, fill: colors.accent, strokeWidth: 2, stroke: '#FFFFFF' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-44 rounded-xl bg-[#0F1117] flex items-center justify-center text-xs text-tracker-textDim">
                Complete your first workout to plot your overload curve.
              </div>
            )}
          </section>

          {/* Muscle Distribution (High-Contrast Athletic Bars) */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-tracker-text">
                Muscle Focus
              </h2>
              <button
                type="button"
                onClick={() => onNavigateToProgress()}
                className="text-xs font-medium text-tracker-textMuted hover:text-tracker-text inline-flex items-center gap-1"
              >
                Analytics <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {muscleBreakdown.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3.5">
                {muscleBreakdown.map((item) => (
                  <div key={item.group} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-tracker-text flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.group}
                      </span>
                      <span className="font-mono-numbers font-semibold text-tracker-text">
                        {item.pct}%
                        <span className="text-tracker-textDim font-normal ml-1.5">
                          ({item.count})
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#0F1117] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(8, item.pct)}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-tracker-textDim py-4">
                Muscle balance appears after your first completed workout.
              </p>
            )}
          </section>
        </div>

        {/* RIGHT (5 cols): 14-Day Cadence + Personal Records + Recent Sessions */}
        <div className="xl:col-span-5 space-y-6">
          {/* 14-Day Athletic Cadence (Replaces 98%-empty commit grid as default) */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-tracker-text">
                Cadence
              </h2>
              <div className="flex items-center gap-1 bg-[#0F1117] p-1 rounded-lg border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setCadenceView('14d')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    cadenceView === '14d'
                      ? 'bg-tracker-surfaceLight text-tracker-text'
                      : 'text-tracker-textDim hover:text-tracker-textMuted'
                  }`}
                >
                  14D
                </button>
                <button
                  type="button"
                  onClick={() => setCadenceView('12w')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    cadenceView === '12w'
                      ? 'bg-tracker-surfaceLight text-tracker-text'
                      : 'text-tracker-textDim hover:text-tracker-textMuted'
                  }`}
                >
                  12W
                </button>
              </div>
            </div>

            {cadenceView === '14d' ? (
              <div className="grid grid-cols-7 gap-2">
                {last14Days.map((d) => (
                  <div
                    key={d.date}
                    title={
                      d.trained
                        ? `${formatShortDate(d.date)} · ${d.workoutType}`
                        : d.isRest
                          ? `${formatShortDate(d.date)} · Rest`
                          : formatShortDate(d.date)
                    }
                    className={`rounded-xl py-2 px-1 text-center transition-all border ${
                      d.trained
                        ? 'bg-tracker-accent/20 border-tracker-accent/50 text-tracker-text'
                        : d.isRest
                          ? 'bg-white/[0.05] border-white/[0.08] text-tracker-textMuted'
                          : d.isToday
                            ? 'bg-[#0F1117] border-white/40 text-tracker-text'
                            : 'bg-[#0F1117]/80 border-white/[0.04] text-tracker-textDim'
                    }`}
                  >
                    <p className="text-[10px] font-medium uppercase opacity-75 leading-none">
                      {d.dayShort.slice(0, 2)}
                    </p>
                    <p className="font-display text-sm font-bold font-mono-numbers mt-1 leading-none">
                      {d.dayNum}
                    </p>
                    <div className="mt-1.5 flex justify-center h-1.5">
                      {d.trained ? (
                        <span className="w-3 h-1.5 rounded-full bg-tracker-accent" />
                      ) : d.isRest ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-tracker-textDim" />
                      ) : d.isToday ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-white/80" />
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <WorkoutHeatmap data={mergedConsistency} weeksToShow={12} />
            )}
          </section>

          {/* Personal Records (No broken flat sparklines — crisp load + set pills) */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                <h2 className="font-display text-base font-bold text-tracker-text">
                  Personal Records
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToProgress()}
                className="text-xs font-medium text-tracker-textMuted hover:text-tracker-text"
              >
                View all
              </button>
            </div>

            {topPRs.length > 0 ? (
              <div className="divide-y divide-white/[0.05]">
                {topPRs.slice(0, 5).map((ex, idx) => {
                  const weight = ex.last_performance?.weight_used ?? ex.default_weight;
                  const setsStr = ex.last_performance?.sets
                    ?.map((s) => s.repetitions)
                    .join(' · ');
                  const isAtPeak =
                    ex.last_performance &&
                    ((ex.personal_record_e1rm &&
                      ex.last_performance.estimated_1rm &&
                      ex.last_performance.estimated_1rm >= ex.personal_record_e1rm) ||
                      (ex.personal_record_reps &&
                        ex.last_performance.total_reps >= ex.personal_record_reps));

                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => onNavigateToProgress(ex.id)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.025] -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-5 text-xs font-bold font-mono-numbers text-tracker-textDim shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-tracker-text truncate">
                            {ex.name}
                          </p>
                          <p className="text-[11px] text-tracker-textDim font-mono-numbers truncate">
                            <span className="whitespace-nowrap">{formatWeight(weight)} kg</span>
                            {setsStr ? ` · ${setsStr}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 font-mono-numbers">
                        {isAtPeak && (
                          <span className="px-1.5 py-0.5 rounded bg-[#22E58B]/12 text-[#22E58B] text-[10px] font-bold">
                            PR
                          </span>
                        )}
                        <span className="text-sm font-bold text-tracker-text whitespace-nowrap">
                          {ex.personal_record_e1rm && ex.personal_record_e1rm > 0
                            ? `${formatWeight(ex.personal_record_e1rm)} kg 1RM`
                            : `${ex.personal_record_reps} reps`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-tracker-textDim py-4">No personal records logged yet.</p>
            )}
          </section>

          {/* Recent Sessions */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-tracker-text">
                Recent Sessions
              </h2>
              <button
                type="button"
                onClick={onNavigateToHistory}
                className="text-xs font-medium text-tracker-textMuted hover:text-tracker-text inline-flex items-center gap-1"
              >
                History <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recent_sessions.length > 0 ? (
              <div className="divide-y divide-white/[0.05]">
                {recent_sessions.slice(0, 5).map((session) => {
                  const isRest = session.workout_type.toLowerCase() === 'rest';
                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => onViewSessionDetail(session)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.025] -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13px] font-semibold text-tracker-text">
                            {session.workout_type}
                          </span>
                          {session.location && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-tracker-accent bg-tracker-accent/12 px-1.5 py-0.5 rounded">
                              <MapPin className="w-2.5 h-2.5" />
                              {session.location}
                            </span>
                          )}
                          {!isRest && session.duration_minutes ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-tracker-textDim font-mono-numbers">
                              <Clock className="w-3 h-3" />
                              {session.duration_minutes}m
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-tracker-textDim mt-0.5">
                          {formatShortDate(session.workout_date)} · {formatDaysAgo(session.workout_date)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isRest ? (
                          <span className="text-xs text-tracker-textDim">Rest</span>
                        ) : (
                          <div className="text-right font-mono-numbers">
                            <p className="text-[13px] font-bold text-tracker-text whitespace-nowrap">
                              {session.total_volume && session.total_volume > 0
                                ? `${session.total_volume.toLocaleString()} kg`
                                : `${session.total_reps || 0} reps`}
                            </p>
                            <p className="text-[11px] text-tracker-textDim whitespace-nowrap">
                              {session.total_reps || 0} reps · {session.total_sets || 0} sets
                            </p>
                          </div>
                        )}
                        <ChevronRight className="w-4 h-4 text-tracker-textDim" />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-tracker-textDim py-4">No completed sessions yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
