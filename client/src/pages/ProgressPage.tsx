import React, { useEffect, useState } from 'react';
import {
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Area,
  AreaChart,
  ReferenceLine,
} from 'recharts';
import {
  TrendingUp,
  Trophy,
  Dumbbell,
  Sparkles,
  Brain,
  MapPin,
} from 'lucide-react';
import { api } from '../services/api';
import { Exercise, ExerciseStats } from '../types';
import { Card } from '../components/common/Card';
import { PageHeader } from '../components/common/PageHeader';
import { useTheme } from '../context/ThemeContext';
import { formatDaysAgo } from '../utils/date';
import { computeSmartTarget, formatWeight } from '../utils/smartOverload';

interface ProgressPageProps {
  initialExerciseId?: number;
}

type ChartMetric = 'estimated_1rm' | 'volume_load' | 'total_reps';

export const ProgressPage: React.FC<ProgressPageProps> = ({ initialExerciseId }) => {
  const { colors } = useTheme();
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<number | null>(initialExerciseId || null);
  const [stats, setStats] = useState<ExerciseStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [timeRange, setTimeRange] = useState<number | null>(null); // null = all time, 7, 30, 90
  const [selectedLocation, setSelectedLocation] = useState<string>('All');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('estimated_1rm');

  // Load all exercises list
  useEffect(() => {
    const fetchList = async () => {
      try {
        const list = await api.getExercises();
        setExercises(list);
        if (!selectedExerciseId && list.length > 0) {
          setSelectedExerciseId(list[0].id);
        }
      } catch (err) {
        console.error('Failed to load exercises:', err);
      }
    };
    fetchList();
  }, []);

  // Update selected if initialExerciseId prop changes
  useEffect(() => {
    if (initialExerciseId) {
      setSelectedExerciseId(initialExerciseId);
    }
  }, [initialExerciseId]);

  // Reset location filter when switching exercises
  useEffect(() => {
    setSelectedLocation('All');
  }, [selectedExerciseId]);

  // Load exercise progress stats whenever selectedExerciseId, timeRange, or selectedLocation changes
  useEffect(() => {
    if (!selectedExerciseId) return;

    const fetchStats = async () => {
      try {
        setLoading(true);
        const data = await api.getExercise(
          selectedExerciseId,
          timeRange || undefined,
          selectedLocation !== 'All' ? selectedLocation : undefined
        );
        setStats(data);
      } catch (err) {
        console.error('Failed to load exercise stats:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [selectedExerciseId, timeRange, selectedLocation]);

  const ranges = [
    { label: '7 Days', value: 7 },
    { label: '30 Days', value: 30 },
    { label: '3 Months', value: 90 },
    { label: 'All Time', value: null },
  ];

  const metrics: { key: ChartMetric; label: string; unit: string; subtitle: string }[] = [
    {
      key: 'estimated_1rm',
      label: 'Est. 1RM',
      unit: 'kg',
      subtitle: 'Strength ceiling (Epley 1RM) — climbs accurately even when reps drop at heavier weights',
    },
    {
      key: 'volume_load',
      label: 'Volume (kg)',
      unit: 'kg',
      subtitle: 'Total tonnage (weight × reps) moved per session across any dumbbell or machine load',
    },
    {
      key: 'total_reps',
      label: 'Reps',
      unit: 'reps',
      subtitle: 'Raw total repetitions per session',
    },
  ];

  const activeMetric = metrics.find((m) => m.key === chartMetric) || metrics[0];

  const latest = stats?.latest_performance;
  const latestComp = stats?.latest_comparison;

  const smartNextTarget = stats
    ? computeSmartTarget({
        currentWeight: latest?.weight ?? stats.exercise.default_weight,
        numSets: latest?.sets?.length || 3,
        targetMinReps: stats.exercise.target_min_reps,
        targetMaxReps: stats.exercise.target_max_reps,
        previous: latest
          ? {
              session_id: 0,
              workout_date: latest.date,
              weight_used: latest.weight,
              location: latest.location ?? null,
              sets: latest.sets,
              total_reps: latest.total_reps,
              last_set_reps:
                latest.sets.length > 0 ? latest.sets[latest.sets.length - 1].repetitions : null,
              volume_load: latest.volume_load ?? latest.weight * latest.total_reps,
              estimated_1rm: latest.estimated_1rm ?? 0,
            }
          : null,
      })
    : null;

  const progressionVerdict = (() => {
    if (!latestComp || latestComp.performance_state === 'first_time') {
      return {
        label: 'Baseline',
        className: 'bg-tracker-surfaceLight text-tracker-textMuted border-tracker-border',
      };
    }
    if (latestComp.performance_state === 'improved') {
      return {
        label: `Overloaded · ${latestComp.verdict_label || 'Improved'}`,
        className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      };
    }
    if (latestComp.performance_state === 'maintained') {
      return {
        label: latestComp.verdict_label || 'Maintained',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      };
    }
    return {
      label: latestComp.verdict_label || 'Decreased',
      className: 'bg-stone-900/70 text-stone-300 border-stone-600/50',
    };
  })();

  const prLineValue =
    chartMetric === 'estimated_1rm'
      ? stats?.personal_record_e1rm || 0
      : chartMetric === 'volume_load'
        ? stats?.personal_record_volume || 0
        : stats?.personal_record_total_reps || 0;

  return (
    <div className="space-y-6">
      {/* Top Header & Exercise Selector */}
      <PageHeader
        kicker="Smart Overload Analytics"
        title="Exercise Progress History"
        description="Weight-aware strength (Est. 1RM), tonnage volume, and per-weight benchmarks across all gyms."
        icon={<TrendingUp className="w-6 h-6" />}
        action={
          <div className="w-full sm:w-72">
            <label className="type-kicker text-tracker-textDim block mb-1.5">
              Select Exercise
            </label>
            <select
              value={selectedExerciseId || ''}
              onChange={(e) => setSelectedExerciseId(parseInt(e.target.value, 10))}
              className="w-full bg-tracker-surface border border-tracker-border rounded-xl px-3.5 py-2.5 text-sm font-medium text-tracker-text focus:outline-none focus:border-tracker-accent"
            >
              {exercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.muscle_group})
                </option>
              ))}
            </select>
          </div>
        }
      />

      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[40vh] gap-3">
          <div className="animate-spin w-8 h-8 border-3 border-tracker-accent border-t-transparent rounded-full" />
          <p className="text-sm text-tracker-textMuted">Analyzing smart overload history...</p>
        </div>
      ) : stats ? (
        <div className="space-y-6">
          {/* Key Metrics Overview Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 surface-card rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06]">
            <div className="p-4 space-y-1">
              <span className="text-xs text-tracker-textDim block">Strength PR (Est. 1RM)</span>
              <p className="text-xl font-semibold text-amber-300 font-mono-numbers leading-tight">
                {stats.personal_record_e1rm && stats.personal_record_e1rm > 0
                  ? `${formatWeight(stats.personal_record_e1rm)} kg`
                  : '—'}
              </p>
              <span className="text-[11px] text-tracker-textDim block">
                Peak single-set strength
              </span>
            </div>

            <div className="p-4 space-y-1">
              <span className="text-xs text-tracker-textDim block">Volume PR (Tonnage)</span>
              <p className="text-xl font-semibold text-tracker-text font-mono-numbers leading-tight">
                {stats.personal_record_volume && stats.personal_record_volume > 0
                  ? `${formatWeight(stats.personal_record_volume)} kg`
                  : `${stats.personal_record_total_reps} reps`}
              </p>
              <span className="text-[11px] text-tracker-textDim block font-mono-numbers">
                Rep PR: {stats.personal_record_total_reps} reps · Target {stats.exercise.target_min_reps}–{stats.exercise.target_max_reps}/set
              </span>
            </div>

            <div className="p-4 space-y-1">
              <span className="text-xs text-tracker-textDim block">Sessions logged</span>
              <p className="text-xl font-semibold text-tracker-text font-mono-numbers leading-tight">
                {stats.total_sessions_performed}
              </p>
              <span className="text-[11px] text-tracker-textDim block">
                {stats.weight_benchmarks && stats.weight_benchmarks.length > 0
                  ? `${stats.weight_benchmarks.length} ${stats.weight_benchmarks.length === 1 ? 'weight' : 'weights'} tracked`
                  : 'Completed workouts'}
              </span>
            </div>

            <div className="p-4 space-y-1">
              <span className="text-xs text-tracker-textDim block">Latest Smart Verdict</span>
              {latestComp && latestComp.performance_state !== 'first_time' ? (
                <>
                  <p
                    className={`text-lg font-semibold font-mono-numbers leading-tight ${
                      latestComp.performance_state === 'improved'
                        ? 'text-emerald-400'
                        : latestComp.performance_state === 'maintained'
                          ? 'text-tracker-textMuted'
                          : 'text-stone-400'
                    }`}
                  >
                    {latestComp.verdict_label}
                  </p>
                  <span className="text-[11px] text-tracker-textDim block font-mono-numbers">
                    {latest?.weight !== undefined ? `@ ${formatWeight(latest.weight)} kg` : ''}
                    {latestComp.e1rm_difference !== undefined && latestComp.e1rm_difference !== 0
                      ? ` · 1RM ${latestComp.e1rm_difference > 0 ? '+' : ''}${formatWeight(latestComp.e1rm_difference)} kg`
                      : ''}
                  </span>
                </>
              ) : (
                <>
                  <p className="text-base font-medium text-tracker-textMuted pt-0.5">Baseline</p>
                  <span className="text-[11px] text-tracker-textDim block">Need 2+ sessions</span>
                </>
              )}
            </div>
          </div>

          {/* Last Session & Smart Next Overload Target Banner */}
          <Card
            title={
              <span className="flex flex-wrap items-center gap-2">
                <span>Smart Overload Analysis &amp; Next Goal</span>
                <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${progressionVerdict.className}`}>
                  {progressionVerdict.label}
                </span>
              </span>
            }
            subtitle={
              latest
                ? `Last performed ${formatDaysAgo(latest.date)} (${latest.date}) at ${formatWeight(latest.weight)} kg${latest.location ? ` · ${latest.location}` : ''}`
                : 'No completed sessions for this exercise yet'
            }
          >
            {latest ? (
              <div className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {latest.sets.map((s) => (
                      <div
                        key={s.set_number}
                        className="px-3.5 py-2.5 rounded-xl bg-tracker-bg border border-tracker-border text-center min-w-[68px]"
                      >
                        <span className="type-kicker text-tracker-textDim block">
                          Set {s.set_number}
                        </span>
                        <span className="font-display text-lg font-bold text-tracker-text font-mono-numbers">
                          {s.repetitions}
                        </span>
                        <span className="text-xs text-tracker-textMuted ml-0.5">r</span>
                      </div>
                    ))}
                    <div className="px-4 py-2.5 rounded-xl bg-tracker-accent/15 border border-tracker-accent/40 text-center">
                      <span className="type-kicker text-tracker-accent block">Volume</span>
                      <span className="font-display text-lg font-bold text-tracker-accent font-mono-numbers">
                        {formatWeight(latest.volume_load ?? latest.weight * latest.total_reps)}
                      </span>
                      <span className="text-xs text-tracker-textMuted ml-1">kg</span>
                    </div>
                    {latest.estimated_1rm !== undefined && latest.estimated_1rm > 0 && (
                      <div className="px-4 py-2.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-center">
                        <span className="type-kicker text-amber-300 block">Est. 1RM</span>
                        <span className="font-display text-lg font-bold text-amber-300 font-mono-numbers">
                          {formatWeight(latest.estimated_1rm)}
                        </span>
                        <span className="text-xs text-tracker-textMuted ml-1">kg</span>
                      </div>
                    )}
                  </div>

                  {smartNextTarget && (
                    <div className="p-3.5 rounded-xl bg-tracker-bg/80 border border-tracker-border/60 text-sm space-y-1 leading-relaxed max-w-xl">
                      <p className="font-bold text-amber-300 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>{smartNextTarget.badge}</span>
                      </p>
                      <p className="text-xs text-tracker-textMuted">
                        {smartNextTarget.detail}
                      </p>
                    </div>
                  )}
                </div>

                {latestComp?.verdict_detail && latestComp.performance_state !== 'first_time' && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-tracker-bg/60 border border-tracker-border/50 text-xs text-tracker-textMuted flex items-start gap-2">
                    <Brain className="w-4 h-4 text-tracker-accent shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{latestComp.verdict_detail}</span>
                  </div>
                )}

                {/* Per-Weight Benchmarks Strip (ideal when training across multiple gyms/weights) */}
                {stats.weight_benchmarks && stats.weight_benchmarks.length > 1 && (
                  <div className="pt-2 border-t border-tracker-border/50 space-y-2">
                    <span className="type-kicker text-tracker-textDim block">
                      Benchmarks by Weight (Multi-Gym Memory)
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                      {stats.weight_benchmarks.map((wb) => (
                        <div
                          key={wb.weight_used}
                          className="p-3 rounded-xl bg-tracker-bg border border-tracker-border/70 space-y-1 font-mono-numbers"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-tracker-accent">
                              {formatWeight(wb.weight_used)} kg
                            </span>
                            <span className="text-[11px] text-amber-300 font-semibold">
                              1RM {formatWeight(wb.estimated_1rm)}
                            </span>
                          </div>
                          <p className="text-xs text-tracker-text font-semibold">
                            Best: {wb.best_total_reps} reps
                            {wb.total_reps !== wb.best_total_reps && (
                              <span className="text-tracker-textDim font-normal"> · Last: {wb.total_reps}</span>
                            )}
                          </p>
                          <p className="text-[11px] text-tracker-textDim truncate">
                            {wb.sets.map((s) => s.repetitions).join('/')} · {wb.workout_date}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-tracker-textMuted leading-relaxed">
                Log your first workout with {stats.exercise.name} to track your strength curve and overload targets.
              </p>
            )}
          </Card>

          {/* Chart + Historical Workout Table side-by-side on wide screens */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-7">
              <Card
                title={`${stats.exercise.name} · ${activeMetric.label}`}
                subtitle={activeMetric.subtitle}
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Metric Toggle */}
                    <div className="flex items-center gap-1 bg-tracker-bg p-1 rounded-xl border border-tracker-border/60">
                      {metrics.map((m) => (
                        <button
                          key={m.key}
                          onClick={() => setChartMetric(m.key)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                            chartMetric === m.key
                              ? 'bg-tracker-accent text-tracker-accentText font-bold shadow-sm'
                              : 'text-tracker-textMuted hover:text-tracker-text'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Time Range Toggle */}
                    <div className="flex items-center gap-1 bg-tracker-bg p-1 rounded-xl border border-tracker-border/60">
                      {ranges.map((r) => (
                        <button
                          key={r.label}
                          onClick={() => setTimeRange(r.value)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                            timeRange === r.value
                              ? 'bg-tracker-surfaceLight text-tracker-text font-bold'
                              : 'text-tracker-textMuted hover:text-tracker-text'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                }
              >
                {/* Location Filter Pills when user trains at multiple spots */}
                {stats.locations && stats.locations.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-3 text-xs">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-tracker-textDim mr-1">
                      <MapPin className="w-3.5 h-3.5 text-tracker-accent" />
                      Spot:
                    </span>
                    {['All', ...stats.locations].map((loc) => (
                      <button
                        key={loc}
                        onClick={() => setSelectedLocation(loc)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                          selectedLocation === loc
                            ? 'bg-tracker-accent/20 text-tracker-accent border border-tracker-accent/50 font-bold'
                            : 'bg-tracker-bg text-tracker-textMuted hover:text-tracker-text border border-tracker-border/60'
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                )}

                {stats.history && stats.history.length > 0 ? (
                  <div className="h-72 w-full pt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={stats.history} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="progressGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={colors.accent} stopOpacity={0.4} />
                            <stop offset="95%" stopColor={colors.accent} stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={colors.chartGrid || colors.border}
                          strokeOpacity={0.5}
                          vertical={false}
                        />
                        {prLineValue > 0 && (
                          <ReferenceLine
                            y={prLineValue}
                            stroke="#F59E0B"
                            strokeDasharray="4 4"
                            strokeOpacity={0.65}
                            label={{
                              value: `PR ${formatWeight(prLineValue)} ${activeMetric.unit}`,
                              position: 'insideTopRight',
                              fill: '#FBBF24',
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          />
                        )}
                        <XAxis
                          dataKey="date"
                          stroke={colors.textDim}
                          tick={{ fill: colors.textMuted, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          stroke={colors.textDim}
                          tick={{ fill: colors.textMuted, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          content={({ active, payload, label }: any) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload;
                            return (
                              <div
                                style={{
                                  backgroundColor: colors.surface,
                                  border: `1px solid ${colors.border}`,
                                  borderRadius: '12px',
                                  padding: '10px 14px',
                                  boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
                                }}
                              >
                                <p style={{ color: colors.textMuted, fontSize: '11px', marginBottom: '4px', fontWeight: 600 }}>
                                  {label}
                                  {row?.location ? ` · ${row.location}` : ''}
                                </p>
                                <p
                                  style={{
                                    color: colors.accent,
                                    fontSize: '16px',
                                    fontWeight: 700,
                                    fontFamily: 'JetBrains Mono',
                                    margin: 0,
                                  }}
                                >
                                  {formatWeight(Number(payload[0].value || 0))} {activeMetric.unit}
                                </p>
                                <p style={{ color: colors.textDim, fontSize: '11px', marginTop: '4px', fontFamily: 'JetBrains Mono' }}>
                                  {formatWeight(row?.weight_used || 0)} kg × {row?.total_reps || 0} reps
                                  {row?.volume_load ? ` · ${formatWeight(row.volume_load)} kg vol` : ''}
                                </p>
                                {row?.estimated_1rm > 0 && (
                                  <p style={{ color: '#FBBF24', fontSize: '11px', marginTop: '2px', fontFamily: 'JetBrains Mono' }}>
                                    Est. 1RM: {formatWeight(row.estimated_1rm)} kg
                                  </p>
                                )}
                              </div>
                            );
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey={chartMetric}
                          stroke={colors.accent}
                          strokeWidth={3}
                          fillOpacity={1}
                          fill="url(#progressGrad)"
                          dot={{ fill: colors.accent, r: 4, strokeWidth: 0 }}
                          activeDot={{ r: 6, fill: colors.accent, strokeWidth: 2, stroke: colors.surface }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-48 flex flex-col items-center justify-center text-center text-tracker-textMuted">
                    <Dumbbell className="w-8 h-8 text-tracker-accent/40 mb-2" />
                    <p className="text-sm">No workout records found for this exercise in this timeframe.</p>
                  </div>
                )}
              </Card>
            </div>

            {/* Historical Workout Table */}
            <div className="xl:col-span-5">
              <Card
                title="Workout Log History"
                subtitle="Date, load, sets, tonnage volume, and Est. 1RM"
              >
                {stats.history && stats.history.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-tracker-border/70 text-xs text-tracker-textDim uppercase tracking-wider font-semibold">
                          <th className="py-3 px-2.5">Date</th>
                          <th className="py-3 px-2.5">Load</th>
                          <th className="py-3 px-2.5">Sets</th>
                          <th className="py-3 px-2.5 text-right">Vol / 1RM</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-tracker-border/40">
                        {[...stats.history].reverse().map((entry) => {
                          const isStrengthPr =
                            stats.personal_record_e1rm &&
                            stats.personal_record_e1rm > 0 &&
                            entry.estimated_1rm === stats.personal_record_e1rm;
                          const isVolumePr =
                            stats.personal_record_volume &&
                            stats.personal_record_volume > 0 &&
                            entry.volume_load === stats.personal_record_volume;

                          return (
                            <tr key={entry.session_id} className="hover:bg-tracker-surfaceLight/30 transition-colors">
                              <td className="py-3 px-2.5">
                                <span className="font-semibold text-tracker-text block text-xs font-mono-numbers">
                                  {entry.date}
                                </span>
                                {entry.location && (
                                  <span className="text-[10px] text-tracker-accent font-semibold">
                                    {entry.location}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-2.5 text-tracker-accent font-mono-numbers font-bold text-xs whitespace-nowrap">
                                {formatWeight(entry.weight_used)} kg
                              </td>
                              <td className="py-3 px-2.5">
                                <div className="flex flex-wrap items-center gap-1">
                                  {entry.sets.map((s) => (
                                    <span
                                      key={s.set_number}
                                      className="px-2 py-0.5 rounded-md bg-tracker-bg border border-tracker-border/60 text-xs font-mono-numbers"
                                    >
                                      {s.repetitions}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-2.5 text-right font-mono-numbers">
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="font-bold text-tracker-text text-xs whitespace-nowrap">
                                    {formatWeight(entry.volume_load ?? entry.weight_used * entry.total_reps)} kg
                                  </span>
                                  <div className="flex items-center gap-1">
                                    {entry.estimated_1rm !== undefined && entry.estimated_1rm > 0 && (
                                      <span className="text-[11px] text-tracker-textDim">
                                        1RM {formatWeight(entry.estimated_1rm)}
                                      </span>
                                    )}
                                    {(isStrengthPr || isVolumePr) && (
                                      <span
                                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold"
                                        title={isStrengthPr ? 'Peak Est. 1RM PR' : 'Peak Volume PR'}
                                      >
                                        <Trophy className="w-2.5 h-2.5 text-amber-400" />
                                        {isStrengthPr ? '1RM' : 'Vol'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-tracker-textMuted py-4 text-center">
                    No logs recorded for this exercise yet.
                  </p>
                )}
              </Card>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
