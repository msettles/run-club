import { describe, expect, it } from 'vitest';
import { GUEST_USER } from '../data/catalog';
import type { CheckInRecord, MilestoneReward, MeetupEvent, UserProfile } from '../types';
import { calculateCheckIn } from '../services/store/checkInModel';
import { excludedAttendanceKeys, withMilestoneTotals } from './attendanceIdentity';
import { claimGearMilestones } from './claimGear';
import { recomputeBadges } from './legacy';
import { planProfilesImport, planRunsImport, planCheckinsImport } from './importFormat';
import { buildImportCommit } from './importCommit';

const user: UserProfile = { ...GUEST_USER, email: 'runner@example.test', displayName: 'Runner', totalRuns: 4, loggedRuns: 4, runCount: 4 };
const event: MeetupEvent = { id: 'fun', date: '2026-11-26', title: 'Thanksgiving Run', codeWord: 'GOBBLE', specialEvent: 'turkey_trot', countsTowardMilestones: false, routes: { short: { name: 'Short', actualMiles: 3 } }, activeDistances: ['short'] };
const five = { id: 'five', runsRequired: 5, name: 'Five', reward: 'Shirt', hasGear: true } as MilestoneReward;
const params = { eventId: 'fun', userEmail: user.email, codeWordEntered: 'GOBBLE', activity: 'running' as const, distanceChoice: 'short' };
const calculate = (u = user, ev = event, previous?: CheckInRecord) => calculateCheckIn({ ...params, eventId: ev.id }, u, ev, previous, previous ? [previous] : [], [], [], [ev], [five]);

describe('milestone attendance eligibility', () => {
  it('adds fun runs to total attendance without triggering run-count gear; the next qualifying run earns it', () => {
    const fun = calculate();
    expect(fun.updatedUser).toMatchObject({ totalRuns: 5, milestoneRuns: 4, totalMiles: 3, nonMilestoneRunKeys: ['run:fun'] });
    expect(fun.unlockedMilestones).toEqual([]);
    expect(fun.newCheckIn.countsTowardMilestones).toBe(false);
    const regular = calculate(fun.updatedUser, { ...event, id: 'regular', countsTowardMilestones: true });
    expect(regular.updatedUser).toMatchObject({ totalRuns: 6, milestoneRuns: 5 });
    expect(regular.unlockedMilestones).toMatchObject([{ id: 'm5_runner@example.test', milestoneRuns: 5 }]);
  });
  it('preserves both counters on same-run edits and defaults old events to eligible', () => {
    const first = calculate();
    const edit = calculate(first.updatedUser, event, first.newCheckIn);
    expect(edit.updatedUser).toMatchObject({ totalRuns: 5, milestoneRuns: 4 });
    expect(edit.unlockedMilestones).toEqual([]);
    expect(calculate(user, { ...event, countsTowardMilestones: undefined }).updatedUser.milestoneRuns).toBe(5);
  });
  it('excludes the same historical/app fun run once across claims and app attendance', () => {
    const record = calculate().newCheckIn;
    const events = [{ r: 'fun', d: event.date, countsTowardMilestones: false }, { r: 'fun', d: event.date, countsTowardMilestones: false }];
    const excluded = excludedAttendanceKeys(events, [record]);
    expect(excluded).toEqual(['run:fun']);
    expect(withMilestoneTotals({ totalRuns: 6, nonMilestoneRunKeys: excluded }).milestoneRuns).toBe(5);
    expect(claimGearMilestones([{ id: 'main', oldCount: 4, events: [] }, { id: 'other', oldCount: 0, events }], [five]).milestones).toEqual([]);
  });
  it('uses milestone count for run-count badges while retaining the special-event badge', () => {
    const badges = [{ id: 'five', triggerConfig: { type: 'milestone', minTotalRuns: 5 } }, { id: 'thanksgiving', triggerConfig: { type: 'special_event', specialEventId: 'turkey_trot' } }] as Parameters<typeof recomputeBadges>[1];
    const result = recomputeBadges({ ...user, totalRuns: 5, milestoneRuns: 4 }, badges, [{ date: event.date, specialEventIds: ['turkey_trot'] }]);
    expect(result.unlockedBadgeIds).not.toContain('five');
    expect(result.unlockedBadgeIds).toContain('thanksgiving');
  });
  it('imports explicit eligibility into runs, meetup events and legacy attendance without inferring it from a code word', () => {
    const runs = planRunsImport('Date,Title,Special Event,Count toward milestone accumulation\n2026-11-26,Thanksgiving Run,turkey_trot,No\n', new Date('2026-11-30'), [{ id: 'turkey_trot', name: 'Turkey Trot' }]);
    const checks = planCheckinsImport('Name,Date\nRunner,2026-11-26\n', runs.runs);
    const commit = buildImportCommit(planProfilesImport('Name\nRunner\n'), runs, checks);
    expect(runs.issues.filter(i => i.level === 'error')).toEqual([]);
    expect(commit.runs[0].run.countsTowardMilestones).toBe(false);
    expect(commit.runs[0].meetup.countsTowardMilestones).toBe(false);
    expect(commit.aliases[0].events[0]).toMatchObject({ countsTowardMilestones: false, s: 'turkey_trot' });
    expect(planRunsImport('Date,Count toward milestone accumulation\n2026-11-26,maybe\n').issues).toMatchObject([{ level: 'error' }]);
  });
});
