import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/lib/domain.ts';
import { needsGuestPlanChoice, prepareGuestPlanChoice } from '../src/lib/guest-plan.ts';

const guestPlan = () => {
  const state = emptyState();
  state.profile.onboarded = true;
  state.profile.name = 'Guest owner';
  state.goals = [{ id: 'personal', title: 'A personal goal', why: '' }];
  state.photos = [{ id: 'photo', src: 'data:image/png;base64,AA==', alt: 'Personal photo', favorite: false }];
  return { state, revision: 0, dirty: true };
};

test('an empty account must choose before adopting a completed guest plan', () => {
  const guest = guestPlan();
  assert.equal(needsGuestPlanChoice(undefined, false, true, guest), true);
  assert.equal(needsGuestPlanChoice(undefined, true, true, guest), false);
  assert.equal(needsGuestPlanChoice(undefined, false, false, guest), false);
  assert.equal(needsGuestPlanChoice(guest, false, true, guest), false);
  assert.equal(needsGuestPlanChoice(undefined, false, true, undefined), false);
  assert.equal(needsGuestPlanChoice(undefined, false, true, { ...guest, state: emptyState() }), false);
});

test('starting fresh preserves the guest original and queues no guest data or photo upload', () => {
  const guest = guestPlan();
  const original = structuredClone(guest);
  const account = prepareGuestPlanChoice('fresh', guest.state);
  assert.deepEqual(account, { state: emptyState(), revision: 0, dirty: false });
  assert.deepEqual(guest, original);
  assert.equal(needsGuestPlanChoice(account, false, true, guest), false);
});

test('explicitly using the browser plan makes an independent copy ready for the new account', () => {
  const guest = guestPlan();
  const account = prepareGuestPlanChoice('guest', guest.state);
  assert.equal(account.revision, 0);
  assert.equal(account.dirty, true);
  assert.deepEqual(account.state.goals, guest.state.goals);
  assert.deepEqual(account.state.photos, guest.state.photos);
  account.state.goals[0].title = 'Changed in account';
  assert.equal(guest.state.goals[0].title, 'A personal goal');
});
