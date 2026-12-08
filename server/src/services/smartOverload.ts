export type PerformanceState = 'improved' | 'maintained' | 'decreased' | 'first_time';

export type OverloadType =
  | 'baseline'
  | 'rep_overload'
  | 'weight_and_rep'
  | 'volume_overload'
  | 'strength_overload'
  | 'same_weight_overload'
  | 'maintained'
  | 'load_transition'
  | 'lighter_session'
  | 'decreased';

export type PrType = 'strength' | 'volume' | 'weight_reps' | 'reps' | null;

export interface SimpleSet {
  set_number: number;
  repetitions: number;
}

export interface PerformanceSnapshot {
  session_id: number;
  workout_date: string;
  weight_used: number;
  location?: string | null;
  sets: SimpleSet[];
  total_reps: number;
  last_set_reps: number | null;
  volume_load: number;
  estimated_1rm: number;
}

export interface WeightBenchmark {
  weight_used: number;
  session_id: number;
  workout_date: string;
  location?: string | null;
  sets: SimpleSet[];
  total_reps: number;
  best_total_reps: number;
  volume_load: number;
  estimated_1rm: number;
}

export interface LocationBenchmark {
  location: string;
  session_id: number;
  workout_date: string;
  weight_used: number;
  sets: SimpleSet[];
  total_reps: number;
  volume_load: number;
  estimated_1rm: number;
}

export interface SmartOverloadInput {
  currentWeight: number;
  currentSets: SimpleSet[];
  targetMinReps: number;
  targetMaxReps: number;
  previous: PerformanceSnapshot | null;
  sameWeightPrevious?: WeightBenchmark | null;
  previousBestReps: number;
  previousBestVolume: number;
  previousBestE1RM: number;
}

export interface SmartOverloadResult {
  current_total_reps: number;
  current_volume: number;
  current_e1rm: number;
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

export interface SmartTargetPrescription {
  badge: string;
  detail: string;
  target_total_reps: number;
  target_reps_per_set: number;
  suggested_next_weight?: number;
  mode: 'baseline' | 'same_weight' | 'heavier_load' | 'lighter_load' | 'level_up';
  reference_sets?: SimpleSet[];
  reference_label?: string;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatWeight(w: number): string {
  return Number.isInteger(w) ? String(w) : round1(w).toString();
}

/**
 * Epley Estimated 1RM for a single set.
 * Caps rep multiplier at 30 reps so extreme featherweight sets don't artificially inflate 1RM.
 */
export function calculateSetE1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return round1(weight);
  const effectiveReps = Math.min(reps, 30);
  return round1(weight * (1 + effectiveReps / 30));
}

export function calculateExerciseMetrics(weight: number, sets: SimpleSet[]) {
  const cleanWeight = Number.isFinite(weight) && weight > 0 ? weight : 0;
  const totalReps = sets.reduce((sum, s) => sum + Math.max(0, Number(s.repetitions) || 0), 0);
  const volumeLoad = round1(cleanWeight * totalReps);
  let bestE1RM = 0;
  for (const s of sets) {
    const reps = Math.max(0, Number(s.repetitions) || 0);
    if (reps > 0) {
      const e1rm = calculateSetE1RM(cleanWeight, reps);
      if (e1rm > bestE1RM) bestE1RM = e1rm;
    }
  }
  return {
    total_reps: totalReps,
    volume_load: volumeLoad,
    estimated_1rm: round1(bestE1RM),
  };
}

/**
 * Evaluates progressive overload intelligently across weight changes, multi-gym locations,
 * volume load (tonnage), estimated 1RM (strength), and same-weight historical benchmarks.
 */
export function evaluateSmartOverload(input: SmartOverloadInput): SmartOverloadResult {
  const {
    currentWeight,
    currentSets,
    targetMinReps,
    targetMaxReps,
    previous,
    sameWeightPrevious,
    previousBestReps,
    previousBestVolume,
    previousBestE1RM,
  } = input;

  const metrics = calculateExerciseMetrics(currentWeight, currentSets);
  const currentTotalReps = metrics.total_reps;
  const currentVolume = metrics.volume_load;
  const currentE1RM = metrics.estimated_1rm;

  const numSets = Math.max(1, currentSets.length);
  const avgRepsPerSet = currentTotalReps / numSets;
  const minReps = Math.max(1, Number(targetMinReps) || 8);
  const maxReps = Math.max(minReps, Number(targetMaxReps) || 12);

  let targetState: SmartOverloadResult['target_state'] = 'progressing';
  if (avgRepsPerSet >= maxReps) {
    targetState = avgRepsPerSet > maxReps ? 'exceeded' : 'target_achieved';
  } else if (avgRepsPerSet >= minReps + (maxReps - minReps) * 0.5) {
    targetState = 'approaching';
  }

  let performanceState: PerformanceState = 'first_time';
  let overloadType: OverloadType = 'baseline';
  let verdictLabel = 'Baseline';
  let verdictDetail = 'First logged session — sets your starting strength benchmark.';
  let comparedAgainst: SmartOverloadResult['compared_against'] = 'baseline';

  let repDiff: number | undefined;
  let weightDiff: number | undefined;
  let repPctChange: number | undefined;
  let volumeDiff: number | undefined;
  let volumePctChange: number | undefined;
  let e1rmDiff: number | undefined;
  let e1rmPctChange: number | undefined;

  const sameWeightSummary =
    sameWeightPrevious && Math.abs(sameWeightPrevious.weight_used - currentWeight) < 0.01
      ? {
          workout_date: sameWeightPrevious.workout_date,
          total_reps: sameWeightPrevious.total_reps,
          best_total_reps: sameWeightPrevious.best_total_reps,
          sets: sameWeightPrevious.sets,
          rep_difference: currentTotalReps - sameWeightPrevious.total_reps,
        }
      : null;

  if (previous) {
    comparedAgainst = 'previous';
    repDiff = currentTotalReps - previous.total_reps;
    weightDiff = round2(currentWeight - previous.weight_used);
    repPctChange =
      previous.total_reps > 0 ? round1((repDiff / previous.total_reps) * 100) : 0;

    volumeDiff = round1(currentVolume - previous.volume_load);
    volumePctChange =
      previous.volume_load > 0 ? round1((volumeDiff / previous.volume_load) * 100) : 0;

    e1rmDiff = round1(currentE1RM - previous.estimated_1rm);
    e1rmPctChange =
      previous.estimated_1rm > 0 ? round1((e1rmDiff / previous.estimated_1rm) * 100) : 0;

    const isSameWeight = Math.abs(weightDiff) < 0.01;
    const wTag = `${weightDiff > 0 ? '+' : ''}${formatWeight(weightDiff)} kg`;

    if (currentTotalReps <= 0) {
      performanceState = 'decreased';
      overloadType = 'decreased';
      verdictLabel = 'No reps logged';
      verdictDetail = 'No repetitions recorded for this exercise.';
    } else if (isSameWeight) {
      // Classic same-weight rep progression
      if (repDiff > 0) {
        performanceState = 'improved';
        overloadType = 'rep_overload';
        verdictLabel = `+${repDiff} reps`;
        verdictDetail = `Beat last session at ${formatWeight(currentWeight)} kg (${previous.total_reps} → ${currentTotalReps} reps).`;
      } else if (repDiff === 0) {
        performanceState = 'maintained';
        overloadType = 'maintained';
        verdictLabel = 'Matched last';
        verdictDetail = `Matched ${currentTotalReps} total reps at ${formatWeight(currentWeight)} kg.`;
      } else {
        performanceState = 'decreased';
        overloadType = 'decreased';
        verdictLabel = `${repDiff} reps`;
        verdictDetail = `${Math.abs(repDiff)} fewer reps than last session at ${formatWeight(currentWeight)} kg.`;
      }
    } else if (weightDiff > 0) {
      // Heavier weight than last session — lower reps can STILL be true progressive overload!
      const effectiveRepFloor = Math.max(4, Math.floor(minReps * 0.65));
      const respectableWork =
        avgRepsPerSet >= effectiveRepFloor ||
        (previous.volume_load > 0 && currentVolume >= previous.volume_load * 0.72);
      const beatSameWeight =
        sameWeightSummary !== null && sameWeightSummary.rep_difference > 0;

      if (repDiff >= 0) {
        performanceState = 'improved';
        overloadType = 'weight_and_rep';
        verdictLabel =
          repDiff > 0 ? `${wTag} · +${repDiff} reps` : `${wTag} · same reps`;
        verdictDetail = `Heavier load (${wTag}) while ${
          repDiff > 0 ? `adding +${repDiff} reps` : 'holding total reps steady'
        } — Volume +${formatWeight(volumeDiff)} kg.`;
      } else if (volumeDiff >= 0) {
        performanceState = 'improved';
        overloadType = 'volume_overload';
        verdictLabel = `${wTag} · +${formatWeight(volumeDiff)} kg vol`;
        verdictDetail = `Progressive overload! Even with ${Math.abs(repDiff)} fewer reps, ${wTag} pushed total volume up +${formatWeight(volumeDiff)} kg (${volumePctChange >= 0 ? '+' : ''}${volumePctChange}%) and Est. 1RM to ${formatWeight(currentE1RM)} kg.`;
      } else if (e1rmDiff > 0.1 && respectableWork) {
        performanceState = 'improved';
        overloadType = 'strength_overload';
        verdictLabel = `${wTag} · Strength ↑`;
        verdictDetail = `Progressive overload via heavier load (${wTag}). Est. 1RM climbed ${formatWeight(previous.estimated_1rm)} → ${formatWeight(currentE1RM)} kg (+${e1rmPctChange}%) — lower reps are expected when stepping up in weight.`;
      } else if (beatSameWeight && sameWeightSummary) {
        performanceState = 'improved';
        overloadType = 'same_weight_overload';
        comparedAgainst = 'same_weight';
        verdictLabel = `+${sameWeightSummary.rep_difference} reps @ ${formatWeight(currentWeight)} kg`;
        verdictDetail = `Beat your last ${formatWeight(currentWeight)} kg session (${sameWeightSummary.total_reps} → ${currentTotalReps} reps).`;
      } else if (e1rmDiff >= -0.2 && previous.volume_load > 0 && currentVolume >= previous.volume_load * 0.88) {
        performanceState = 'maintained';
        overloadType = 'load_transition';
        verdictLabel = `${wTag} · Load transition`;
        verdictDetail = `Adapting to ${formatWeight(currentWeight)} kg — strength held steady; build reps here to beat prior volume.`;
      } else {
        performanceState = 'decreased';
        overloadType = 'decreased';
        verdictLabel = `${wTag} · Steep jump`;
        verdictDetail = `Weight increased (${wTag}), but reps dropped below effective overload range (${currentTotalReps} reps, Vol ${formatWeight(volumeDiff)} kg).`;
      }
    } else {
      // Lighter weight than last session (e.g., training at home or a different gym)
      const beatVolume = volumeDiff > 0;
      const beatStrength = e1rmDiff > 0.2;
      const beatSameWeight =
        sameWeightSummary !== null && sameWeightSummary.rep_difference > 0;
      const matchedSameWeight =
        sameWeightSummary !== null && sameWeightSummary.rep_difference === 0;

      if (beatVolume || beatStrength) {
        performanceState = 'improved';
        overloadType = 'volume_overload';
        verdictLabel =
          beatVolume
            ? `+${formatWeight(volumeDiff)} kg vol @ ${formatWeight(currentWeight)} kg`
            : `Strength ↑ @ ${formatWeight(currentWeight)} kg`;
        verdictDetail = `Lighter load (${wTag}), but high-rep output beat last session's ${
          beatVolume ? `volume (+${formatWeight(volumeDiff)} kg)` : `Est. 1RM (+${formatWeight(e1rmDiff)} kg)`
        }.`;
      } else if (beatSameWeight && sameWeightSummary) {
        performanceState = 'improved';
        overloadType = 'same_weight_overload';
        comparedAgainst = 'same_weight';
        verdictLabel = `+${sameWeightSummary.rep_difference} reps @ ${formatWeight(currentWeight)} kg`;
        verdictDetail = `Overloaded at ${formatWeight(currentWeight)} kg (${sameWeightSummary.total_reps} → ${currentTotalReps} reps vs last ${formatWeight(currentWeight)} kg session on ${sameWeightSummary.workout_date}).`;
      } else if (matchedSameWeight && sameWeightSummary) {
        performanceState = 'maintained';
        overloadType = 'maintained';
        comparedAgainst = 'same_weight';
        verdictLabel = `Matched @ ${formatWeight(currentWeight)} kg`;
        verdictDetail = `Matched your last ${formatWeight(currentWeight)} kg session (${currentTotalReps} reps).`;
      } else if (previous.volume_load > 0 && currentVolume >= previous.volume_load * 0.95) {
        performanceState = 'maintained';
        overloadType = 'lighter_session';
        verdictLabel = `Lighter load · Vol matched`;
        verdictDetail = `Used ${formatWeight(currentWeight)} kg (${wTag}) and stayed within 5% of prior total volume.`;
      } else {
        performanceState = 'decreased';
        overloadType = 'lighter_session';
        if (sameWeightSummary && sameWeightSummary.rep_difference < 0) {
          comparedAgainst = 'same_weight';
          verdictLabel = `${sameWeightSummary.rep_difference} reps @ ${formatWeight(currentWeight)} kg`;
          verdictDetail = `${Math.abs(sameWeightSummary.rep_difference)} fewer reps than your last ${formatWeight(currentWeight)} kg session (${sameWeightSummary.total_reps} reps).`;
        } else {
          verdictLabel = `Lighter (${formatWeight(volumeDiff)} kg vol)`;
          verdictDetail = `Lighter load (${wTag}) with lower total volume (${formatWeight(currentVolume)} vs ${formatWeight(previous.volume_load)} kg).`;
        }
      }
    }
  }

  // Multi-metric PR evaluation (prevents light-weight high-rep sessions from faking an all-time PR)
  const hasPriorHistory = previous !== null || previousBestReps > 0 || previousBestE1RM > 0;
  const isStrengthPr =
    currentWeight > 0 &&
    currentTotalReps > 0 &&
    hasPriorHistory &&
    previousBestE1RM > 0 &&
    currentE1RM > previousBestE1RM;
  const isVolumePr =
    currentWeight > 0 &&
    currentTotalReps > 0 &&
    hasPriorHistory &&
    previousBestVolume > 0 &&
    currentVolume > previousBestVolume;
  const isWeightRepPr =
    currentWeight > 0 &&
    currentTotalReps > 0 &&
    sameWeightPrevious !== null &&
    sameWeightPrevious !== undefined &&
    sameWeightPrevious.best_total_reps > 0 &&
    currentTotalReps > sameWeightPrevious.best_total_reps;
  const isBodyweightRepPr =
    currentWeight === 0 &&
    currentTotalReps > 0 &&
    previousBestReps > 0 &&
    currentTotalReps > previousBestReps;

  let prType: PrType = null;
  if (isStrengthPr) prType = 'strength';
  else if (isVolumePr) prType = 'volume';
  else if (isWeightRepPr) prType = 'weight_reps';
  else if (isBodyweightRepPr) prType = 'reps';

  const isPersonalRecord = prType !== null;

  return {
    current_total_reps: currentTotalReps,
    current_volume: currentVolume,
    current_e1rm: currentE1RM,
    previous_volume: previous?.volume_load,
    previous_e1rm: previous?.estimated_1rm,
    weight_difference: weightDiff,
    rep_difference: repDiff,
    rep_percentage_change: repPctChange,
    volume_difference: volumeDiff,
    volume_percentage_change: volumePctChange,
    e1rm_difference: e1rmDiff,
    e1rm_percentage_change: e1rmPctChange,
    performance_state: performanceState,
    overload_type: overloadType,
    verdict_label: verdictLabel,
    verdict_detail: verdictDetail,
    compared_against: comparedAgainst,
    same_weight_previous: sameWeightSummary,
    target_state: targetState,
    is_personal_record: isPersonalRecord,
    is_strength_pr: isStrengthPr,
    is_volume_pr: isVolumePr,
    is_weight_rep_pr: isWeightRepPr,
    pr_type: prType,
    personal_record_reps: Math.max(previousBestReps, currentTotalReps),
    personal_record_volume: Math.max(previousBestVolume, currentVolume),
    personal_record_e1rm: Math.max(previousBestE1RM, currentE1RM),
  };
}

/**
 * Computes a live, weight-aware target prescription for an exercise during a workout or on the analytics page.
 * Automatically adapts when the user changes dumbbell/machine weight at a different gym!
 */
export function computeSmartTarget(params: {
  currentWeight: number;
  numSets: number;
  targetMinReps: number;
  targetMaxReps: number;
  previous: PerformanceSnapshot | null;
  sameWeightPrevious?: WeightBenchmark | null;
}): SmartTargetPrescription {
  const { currentWeight, numSets, targetMinReps, targetMaxReps, previous, sameWeightPrevious } = params;
  const setsCount = Math.max(1, numSets || 3);
  const minReps = Math.max(1, targetMinReps || 8);
  const maxReps = Math.max(minReps, targetMaxReps || 12);

  if (!previous) {
    return {
      badge: `Target ${minReps}–${maxReps}/set`,
      detail: `Aim for ${minReps}–${maxReps} reps/set at ${formatWeight(currentWeight)} kg to set your baseline.`,
      target_total_reps: minReps * setsCount,
      target_reps_per_set: minReps,
      mode: 'baseline',
    };
  }

  const weightDiff = round2(currentWeight - previous.weight_used);
  const isSameWeight = Math.abs(weightDiff) < 0.01;

  // 1. Same weight as last session
  if (isSameWeight) {
    const prevHitMaxAllSets =
      previous.sets.length > 0 && previous.sets.every((s) => s.repetitions >= maxReps);
    if (prevHitMaxAllSets && currentWeight > 0) {
      const increment = currentWeight >= 20 ? 2.5 : currentWeight >= 10 ? 2 : 1;
      const nextWeight = round1(currentWeight + increment);
      const estRepsAtNext = Math.max(
        minReps,
        Math.ceil((previous.volume_load / nextWeight) / setsCount)
      );
      return {
        badge: `Level Up → ${formatWeight(nextWeight)} kg`,
        detail: `You topped ${maxReps}+ reps on every set at ${formatWeight(currentWeight)} kg! Step up to ${formatWeight(nextWeight)} kg (~${estRepsAtNext} reps/set) or beat ${previous.total_reps} reps.`,
        target_total_reps: previous.total_reps + 1,
        target_reps_per_set: maxReps,
        suggested_next_weight: nextWeight,
        mode: 'level_up',
        reference_sets: previous.sets,
        reference_label: `Last (${formatWeight(previous.weight_used)} kg)`,
      };
    }

    const targetTotal = previous.total_reps + 1;
    return {
      badge: `NEXT: ${targetTotal}+ reps`,
      detail: `Beat last session's ${previous.total_reps} total reps at ${formatWeight(currentWeight)} kg${
        previous.last_set_reps !== null
          ? ` (last set was ${previous.last_set_reps} — push for ${previous.last_set_reps + 1})`
          : ''
      }.`,
      target_total_reps: targetTotal,
      target_reps_per_set: Math.ceil(targetTotal / setsCount),
      mode: 'same_weight',
      reference_sets: previous.sets,
      reference_label: `Last (${formatWeight(previous.weight_used)} kg)`,
    };
  }

  // 2. Weight CHANGED, and we have a prior benchmark at this EXACT weight!
  if (sameWeightPrevious && Math.abs(sameWeightPrevious.weight_used - currentWeight) < 0.01) {
    const targetTotal = sameWeightPrevious.total_reps + 1;
    const perSet = Math.ceil(targetTotal / setsCount);
    const direction = weightDiff > 0 ? `+${formatWeight(weightDiff)} kg heavier` : `${formatWeight(Math.abs(weightDiff))} kg lighter`;
    return {
      badge: `Beat ${formatWeight(currentWeight)} kg: ${targetTotal}+ reps`,
      detail: `Using ${formatWeight(currentWeight)} kg (${direction} than last session). Beat your last ${formatWeight(currentWeight)} kg benchmark of ${sameWeightPrevious.total_reps} reps (~${perSet}/set).`,
      target_total_reps: targetTotal,
      target_reps_per_set: perSet,
      mode: weightDiff > 0 ? 'heavier_load' : 'lighter_load',
      reference_sets: sameWeightPrevious.sets,
      reference_label: `Last @ ${formatWeight(currentWeight)} kg`,
    };
  }

  // 3. Brand new HEAVIER weight (no prior history at this exact weight)
  if (weightDiff > 0 && currentWeight > 0) {
    // Calculate minimum reps per set to beat prior Est. 1RM AND total reps to beat prior Volume Load
    const repsPerSetForStrength =
      previous.estimated_1rm > currentWeight
        ? Math.ceil(30 * (previous.estimated_1rm / currentWeight - 1)) + 1
        : 1;
    const smartMinPerSet = Math.max(Math.min(minReps, Math.max(5, repsPerSetForStrength)), Math.max(5, Math.floor(minReps * 0.75)));
    const volumeBeatTotal =
      previous.volume_load > 0 ? Math.floor(previous.volume_load / currentWeight) + 1 : smartMinPerSet * setsCount;
    const recommendedTotal = Math.max(smartMinPerSet * setsCount, Math.min(volumeBeatTotal, maxReps * setsCount));
    const recommendedPerSet = Math.max(smartMinPerSet, Math.ceil(recommendedTotal / setsCount));

    return {
      badge: `Smart @ ${formatWeight(currentWeight)} kg: ~${recommendedPerSet}/set (${recommendedTotal}+)`,
      detail: `Heavier load (+${formatWeight(weightDiff)} kg): hitting ${smartMinPerSet}+ reps/set raises Est. 1RM past ${formatWeight(previous.estimated_1rm)} kg; ${volumeBeatTotal}+ total reps also beats last session's ${formatWeight(previous.volume_load)} kg volume.`,
      target_total_reps: recommendedTotal,
      target_reps_per_set: recommendedPerSet,
      mode: 'heavier_load',
    };
  }

  // 4. Brand new LIGHTER weight (e.g., training at home / travel gym with lighter dumbbells)
  if (currentWeight > 0 && previous.volume_load > 0) {
    const volumeBeatTotal = Math.floor(previous.volume_load / currentWeight) + 1;
    const perSet = Math.ceil(volumeBeatTotal / setsCount);
    return {
      badge: `Volume Match @ ${formatWeight(currentWeight)} kg: ${volumeBeatTotal}+ reps`,
      detail: `Lighter load (${formatWeight(weightDiff)} kg): push for ~${perSet} reps/set (${volumeBeatTotal}+ total) to surpass your ${formatWeight(previous.volume_load)} kg volume from last session.`,
      target_total_reps: volumeBeatTotal,
      target_reps_per_set: perSet,
      mode: 'lighter_load',
    };
  }

  return {
    badge: `Target ${minReps}–${maxReps}/set`,
    detail: `Aim for ${minReps}–${maxReps} reps/set to establish a benchmark at ${formatWeight(currentWeight)} kg.`,
    target_total_reps: minReps * setsCount,
    target_reps_per_set: minReps,
    mode: 'baseline',
  };
}
