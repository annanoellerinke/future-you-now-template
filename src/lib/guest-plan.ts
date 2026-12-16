import { emptyState } from './domain.ts';
import type { LocalEnvelope } from './local-store.ts';
import type { PlannerState } from './types.ts';
import { validateState } from './validate.ts';

export type GuestPlanChoice = 'guest' | 'fresh';

export function needsGuestPlanChoice(
  local: LocalEnvelope | undefined,
  hasRemote: boolean,
  remoteKnown: boolean,
  guest: LocalEnvelope | undefined,
): boolean {
  return !local && !hasRemote && remoteKnown && guest?.state.profile.onboarded === true;
}

export function prepareGuestPlanChoice(choice: GuestPlanChoice, guest: PlannerState): LocalEnvelope {
  return {
    state: choice === 'guest' ? validateState(structuredClone(guest)) : emptyState(),
    revision: 0,
    dirty: choice === 'guest',
  };
}
