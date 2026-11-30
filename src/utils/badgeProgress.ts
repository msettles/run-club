import { Badge, UserProfile } from '../types';
import { liveStreak } from './legacy';

export interface BadgeProgress {
  current: number;
  target: number;
  unit: string;
}

/**
 * How far a runner is toward a badge's next level, from the stats already on their profile.
 * Returns null where there is nothing meaningful to count (special events, pets, one-off attendance).
 */
export function badgeProgress(badge: Badge, user: UserProfile): BadgeProgress | null {
  const cfg = badge.triggerConfig;
  if (!cfg) return null;
  // Incremental badges level up every `step`; others have a single threshold.
  const levelUp = (threshold: number, step: number | undefined, count: number, unit: string, incremental = Boolean(cfg.isIncremental)): BadgeProgress => {
    const size = incremental ? step || threshold : threshold;
    // Before the first level: progress toward it. After that: progress within the current level
    // (13 weeks on a 4-week badge is 1 / 4 toward the next level, not 13 / 16).
    if (incremental && count >= threshold) return { current: count - Math.floor(count / size) * size, target: size, unit };
    return { current: Math.min(count, threshold), target: threshold, unit };
  };
  switch (cfg.type) {
    case 'milestone':
      return levelUp(cfg.minTotalRuns || 1, cfg.step, user.milestoneRuns ?? user.totalRuns, 'milestone runs');
    case 'activity': {
      const count = cfg.activityType === 'walking' ? user.walkCount || 0 : user.runCount || 0;
      return levelUp(cfg.activityCount || 10, cfg.step, count, cfg.activityType === 'walking' ? 'walks' : 'runs');
    }
    case 'distance': {
      const key = (cfg.distanceChoice || cfg.distanceTier || '3.1').toString();
      return levelUp(cfg.distanceCount || 1, cfg.step, user.distanceCounts?.[key] || 0, 'times');
    }
    case 'incremental': {
      const step = Math.max(1, cfg.step || 1);
      const count = cfg.counter === 'pet' ? user.petRunCount || 0 : cfg.counter === 'runs' ? user.runCount || 0 : cfg.counter === 'miles' ? user.totalMiles || 0 : user.walkCount || 0;
      const unit = cfg.counter === 'pet' ? 'pet check-ins' : cfg.counter === 'runs' ? 'runs' : cfg.counter === 'miles' ? 'mi' : 'walks';
      const progress = levelUp(step, step, count, unit, true);
      // Miles are fractional: show one decimal.
      return cfg.counter === 'miles' ? { ...progress, current: Math.round(progress.current * 10) / 10 } : progress;
    }
    case 'streak': {
      // The badge is *awarded* from the longest streak, but Progress shows the streak you're on right now
      // (a streak that has lapsed counts as 0): 1 week into a new streak is 1 / 4 on a 4-week badge.
      const weeks = cfg.streakWeeks || 4;
      const active = liveStreak(user.currentStreakWeeks || 0, user.lastCheckInDate, undefined, user.streakProofWeek);
      const within = cfg.isIncremental && active > 0 && active % weeks === 0 ? weeks : cfg.isIncremental ? active % weeks : Math.min(active, weeks);
      return { current: within, target: weeks, unit: 'weeks' };
    }
    default:
      return null;
  }
}

/** The ×N level tag for an incremental badge: levels above the display cap show as e.g. "x10+" (10 itself shows "x10"). */
export function levelTag(badge: Pick<Badge, 'maxMultiplier'>, count: number): string {
  const max = badge.maxMultiplier;
  return `x${max && count > max ? `${max}+` : count}`;
}
