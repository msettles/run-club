import { createHash } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { calculateCheckIn } from '../../src/services/store/checkInModel';
import { cleanFirestoreData, meetupFromPublicDoc, toPublicMember } from '../../src/services/store/helpers';
import { assistedStreakWeeks } from '../../src/utils/assistedCheckIn';
import { calculateAge } from '../../src/utils/dateUtils';
import type { LegacyEvent } from '../../src/utils/legacy';
import { ADMIN_EMAILS } from '../../src/utils/roles';
import type { ActivityType, Attendee, Badge, CheckInRecord, MilestoneReward, UserProfile } from '../../src/types';

export interface AdminCreateRunnerInput {
  email: string;
  firstName: string;
  lastName: string;
  shirtSize?: string;
  birthday?: string;
  zipCode?: string;
  preferredPace?: string;
  templatePassword?: string;
}

export interface AdminCreateRunnerResult {
  success: boolean;
  email: string;
  displayName: string;
  authCreated: boolean;
  profileCreated: boolean;
  templatePassword?: string;
  message: string;
}

export interface AdminRetroCheckInInput {
  eventId: string;
  userEmail: string;
  activity: ActivityType;
  distanceChoice: string;
  loops?: number;
  withPet?: boolean;
}

function generateTemplatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `Woodchuck-${suffix}!`;
}

async function assertAdminActor(actorEmail: string | undefined, emailVerified: boolean | undefined) {
  if (!actorEmail || emailVerified !== true) {
    throw new HttpsError('unauthenticated', 'Sign in with a verified admin account.');
  }
  const actor = actorEmail.trim().toLowerCase();
  const db = getFirestore();
  const staff = await db.collection('users').doc(actor).get();
  const isAdmin = ADMIN_EMAILS.includes(actor) || (staff.exists && staff.data()?.role === 'admin');
  if (!isAdmin) {
    throw new HttpsError('permission-denied', 'Only club admins may create runner accounts or record retroactive check-ins.');
  }
  return { actor, db };
}

export const adminCreateRunner = onCall({ region: 'us-central1', maxInstances: 3, timeoutSeconds: 60 }, async (request): Promise<AdminCreateRunnerResult> => {
  const { db } = await assertAdminActor(request.auth?.token.email, request.auth?.token.email_verified);
  const input = request.data as AdminCreateRunnerInput;

  if (
    !input ||
    typeof input.email !== 'string' ||
    !/^[^@/\s]+@[^@/\s]+\.[^@/\s]+$/.test(input.email.trim()) ||
    input.email.trim().length > 150 ||
    typeof input.firstName !== 'string' ||
    !input.firstName.trim() ||
    typeof input.lastName !== 'string' ||
    !input.lastName.trim()
  ) {
    throw new HttpsError('invalid-argument', 'Provide a valid email address, first name, and last name.');
  }

  const email = input.email.trim().toLowerCase();
  const firstName = input.firstName.trim().slice(0, 100);
  const lastName = input.lastName.trim().slice(0, 100);
  const displayName = `${firstName} ${lastName}`.slice(0, 100);
  const shirtSize = (input.shirtSize || 'L').trim().slice(0, 50) || 'L';
  const password = input.templatePassword?.trim() || generateTemplatePassword();
  if (password.length < 6) {
    throw new HttpsError('invalid-argument', 'Template password must be at least 6 characters.');
  }

  const auth = getAuth();
  let authCreated = false;
  try {
    await auth.getUserByEmail(email);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/user-not-found') {
      await auth.createUser({
        email,
        password,
        displayName,
        emailVerified: false,
      });
      authCreated = true;
    } else {
      throw new HttpsError('internal', 'Could not verify or create the authentication account.');
    }
  }

  const userRef = db.collection('users').doc(email);
  const userSnap = await userRef.get();
  let profileCreated = false;
  if (!userSnap.exists) {
    const nowIso = new Date().toISOString();
    const birthday = input.birthday?.trim() || undefined;
    const newUser: UserProfile = {
      email,
      firstName,
      lastName,
      displayName,
      shirtSize,
      ...(birthday ? { birthday, age: calculateAge(birthday) } : {}),
      city: 'Woodland',
      zipCode: (input.zipCode || '95695').trim().slice(0, 20),
      ...(input.preferredPace ? { preferredPace: input.preferredPace.trim().slice(0, 50) } : {}),
      pre2021Runs: 0,
      loggedRuns: 0,
      totalRuns: 0,
      milestoneRuns: 0,
      totalMiles: 0,
      runCount: 0,
      walkCount: 0,
      petRunCount: 0,
      linkedLegacyNames: [],
      unlockedBadgeIds: [],
      role: ADMIN_EMAILS.includes(email) ? 'admin' : 'member',
      createdAt: nowIso,
    };
    const key = createHash('sha256').update(`woodchuckers:${email}`).digest('hex');
    await Promise.all([
      userRef.set(cleanFirestoreData(newUser)),
      db.collection('members').doc(key).set(toPublicMember(newUser, key)),
    ]);
    profileCreated = true;
  }

  return {
    success: true,
    email,
    displayName,
    authCreated,
    profileCreated,
    ...(authCreated ? { templatePassword: password } : {}),
    message: authCreated
      ? `Created account for ${displayName} (${email}) with template password.`
      : `Runner profile ready for ${displayName} (${email}); sign-in account already existed.`,
  };
});

export const adminRetroCheckIn = onCall({ region: 'us-central1', maxInstances: 3, timeoutSeconds: 120 }, async (request) => {
  const { actor, db } = await assertAdminActor(request.auth?.token.email, request.auth?.token.email_verified);
  const input = request.data as AdminRetroCheckInInput;

  if (
    !input ||
    typeof input.eventId !== 'string' ||
    !input.eventId ||
    input.eventId.length > 128 ||
    input.eventId.includes('/') ||
    typeof input.userEmail !== 'string' ||
    !/^[^@/\s]+@[^@/\s]+\.[^@/\s]+$/.test(input.userEmail.trim()) ||
    !['running', 'walking'].includes(input.activity) ||
    typeof input.distanceChoice !== 'string' ||
    !input.distanceChoice ||
    (input.loops !== undefined && (!Number.isInteger(input.loops) || input.loops < 1 || input.loops > 20))
  ) {
    throw new HttpsError('invalid-argument', 'Choose a runner, run, route, activity, and valid loop count.');
  }

  const email = input.userEmail.trim().toLowerCase();
  const key = createHash('sha256').update(`woodchuckers:${email}`).digest('hex');
  const id = `${input.eventId}_${email}`;

  try {
    return await db.runTransaction(async (tx) => {
      const runRef = db.collection('runs').doc(input.eventId);
      const userRef = db.collection('users').doc(email);
      const ciRef = db.collection('checkins').doc(id);
      const [runner, run, eventDoc, secret, existing] = await Promise.all([
        tx.get(userRef),
        tx.get(runRef),
        tx.get(db.collection('meetup_events').doc(input.eventId)),
        tx.get(db.collection('meetup_secrets').doc(input.eventId)),
        tx.get(ciRef),
      ]);

      if (!runner.exists || !run.exists || run.data()?.deleting || !eventDoc.exists) {
        throw new Error('The runner profile or run is unavailable.');
      }
      if (existing.exists) {
        return { success: true, alreadyCheckedIn: true, message: 'This runner is already checked in for that run.' };
      }

      const event = meetupFromPublicDoc({ ...eventDoc.data(), id: input.eventId });
      const profile = runner.data() as UserProfile;
      const route = event.routes[input.distanceChoice];
      if (!route || !event.activeDistances.includes(String(input.distanceChoice)) || !Number.isFinite(route.actualMiles) || route.actualMiles <= 0) {
        throw new Error('This route is unavailable or has invalid mileage.');
      }

      const [history, badgeDocs, milestoneDocs, legacyDocs] = await Promise.all([
        tx.get(db.collection('checkins').where('userEmail', '==', email)),
        tx.get(db.collection('badges')),
        tx.get(db.collection('milestones')),
        Promise.all((profile.linkedLegacyIds || []).map((legacyId) => tx.get(db.collection('legacy_history').doc(legacyId)))),
      ]);

      if (legacyDocs.some((d) => !d.exists)) {
        throw new Error('Historical attendance is unavailable. Reconcile this runner first.');
      }

      const missingMeetups = [
        ...new Set(
          history.docs
            .map((d) => d.data() as CheckInRecord)
            .filter((c) => c.runId && c.eventSpecial === undefined && c.runId !== event.id)
            .map((c) => c.runId!)
        ),
      ];
      const priorEvents = await Promise.all(missingMeetups.map((mid) => tx.get(db.collection('meetup_events').doc(mid))));
      const allEvents = [event, ...priorEvents.filter((d) => d.exists).map((d) => meetupFromPublicDoc({ ...d.data(), id: d.id }))];
      const legacy = legacyDocs.flatMap((d) => (d.data()?.events || []) as LegacyEvent[]);
      const now = new Date();
      const codeWordEntered = (secret.data()?.codeWord as string) || 'ADMIN';
      const params = { ...input, userEmail: email, now, codeWordEntered, source: 'admin' as const };
      const calculated = calculateCheckIn(
        params,
        profile,
        event,
        undefined,
        history.docs.map((d) => d.data() as CheckInRecord),
        legacy,
        badgeDocs.docs.map((d) => ({ ...d.data(), id: d.id }) as Badge),
        allEvents,
        milestoneDocs.docs.map((d) => ({ ...d.data(), id: d.id }) as MilestoneReward)
      );

      Object.assign(calculated.updatedUser, assistedStreakWeeks([...legacy.map((e) => e.d), ...history.docs.map((d) => d.data().date as string), event.date]));
      const alertDocs = await Promise.all(calculated.unlockedMilestones.map((alert) => tx.get(db.collection('milestone_alerts').doc(alert.id))));
      const attendees = ((run.data()?.attendees || []) as Attendee[]).filter((entry) => entry.memberId !== key);
      const previous = ((run.data()?.attendees || []) as Attendee[]).find((entry) => entry.memberId === key);
      attendees.push({
        memberId: key,
        name: profile.displayName,
        checkedIn: true,
        checkedInAt: now.toISOString(),
        rsvpDate: previous?.rsvpDate || now.toISOString(),
      });

      tx.set(ciRef, cleanFirestoreData(calculated.newCheckIn));
      tx.set(userRef, cleanFirestoreData(calculated.updatedUser));
      tx.set(db.collection('members').doc(key), toPublicMember(calculated.updatedUser, key));
      tx.update(runRef, { attendees, attendeeIds: [...new Set([...(run.data()?.attendeeIds || []), key])] });
      calculated.unlockedMilestones.forEach((alert, index) => {
        if (!alertDocs[index].exists) tx.set(db.collection('milestone_alerts').doc(alert.id), cleanFirestoreData(alert));
      });
      tx.set(db.collection('assisted_checkins').doc(id), {
        runId: input.eventId,
        userEmail: email,
        assistedBy: actor,
        assistedAt: now.toISOString(),
        retroactive: true,
        activity: input.activity,
        distanceChoice: input.distanceChoice,
        loops: calculated.newCheckIn.loops,
        actualMiles: calculated.newCheckIn.actualMiles,
        withPet: Boolean(input.withPet),
      });

      return {
        success: true,
        alreadyCheckedIn: false,
        message: `${profile.displayName} checked into ${event.title} (${calculated.newCheckIn.actualMiles} mi).`,
      };
    });
  } catch (error) {
    throw new HttpsError('failed-precondition', error instanceof Error ? error.message : 'Retroactive check-in could not be saved.');
  }
});
