import React from 'react';
import { TrendingUp, TrendingDown, Minus, Trophy, Target, Sparkles } from 'lucide-react';
import { OverloadComparison } from '../../types';
import { formatWeight } from '../../utils/smartOverload';

interface OverloadBadgeProps {
  comparison?: OverloadComparison | null;
  compact?: boolean;
}

export const OverloadBadge: React.FC<OverloadBadgeProps> = ({ comparison, compact = false }) => {
  if (!comparison) return null;

  const {
    performance_state,
    rep_difference,
    rep_percentage_change,
    verdict_label,
    verdict_detail,
    is_personal_record,
    is_strength_pr,
    is_volume_pr,
    is_weight_rep_pr,
    current_weight,
    target_state,
  } = comparison;

  const prLabel = is_strength_pr
    ? 'Strength PR'
    : is_volume_pr
      ? 'Volume PR'
      : is_weight_rep_pr
        ? `PR @ ${formatWeight(current_weight)} kg`
        : 'New PR';

  const improvedLabel =
    verdict_label ||
    (rep_difference !== undefined && rep_difference >= 0 ? `+${rep_difference} reps` : 'Overloaded');

  const decreasedLabel =
    verdict_label || (rep_difference !== undefined ? `${rep_difference} reps` : 'Decreased');

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Smart Personal Record Badge */}
      {is_personal_record && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35">
          <Trophy className="w-3.5 h-3.5 text-amber-400" />
          <span>{prLabel}</span>
        </span>
      )}

      {/* Smart Overload State */}
      {performance_state === 'improved' && (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-950/60 text-emerald-300 border border-emerald-600/45 font-mono-numbers"
          title={verdict_detail}
        >
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          <span>{improvedLabel}</span>
          {!compact &&
            comparison.overload_type === 'rep_overload' &&
            rep_percentage_change !== undefined &&
            rep_percentage_change > 0 && (
              <span className="text-xs text-emerald-400/90 font-normal">
                (+{rep_percentage_change}%)
              </span>
            )}
        </span>
      )}

      {performance_state === 'maintained' && (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-tracker-surfaceLight text-tracker-textMuted border border-tracker-border"
          title={verdict_detail}
        >
          <Minus className="w-3.5 h-3.5 text-tracker-accent" />
          <span>{verdict_label || 'Matched last'}</span>
        </span>
      )}

      {performance_state === 'decreased' && (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-stone-900/60 text-stone-300 border border-stone-600/40 font-mono-numbers"
          title={verdict_detail}
        >
          <TrendingDown className="w-3.5 h-3.5 text-stone-400" />
          <span>{decreasedLabel}</span>
        </span>
      )}

      {performance_state === 'first_time' && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-tracker-surfaceLight/80 text-tracker-textMuted border border-tracker-border">
          <Sparkles className="w-3 h-3 text-tracker-accent" />
          <span>Baseline</span>
        </span>
      )}

      {/* Target Status indicator */}
      {!compact && target_state === 'target_achieved' && (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-tracker-accent/15 text-tracker-accentLight border border-tracker-accent/35">
          <Target className="w-3.5 h-3.5 text-tracker-accent" />
          <span>Cap Hit</span>
        </span>
      )}

      {!compact && target_state === 'approaching' && (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-950/40 text-amber-200 border border-amber-700/30">
          <Target className="w-3.5 h-3.5 text-amber-400" />
          <span>Almost There</span>
        </span>
      )}
    </div>
  );
};
