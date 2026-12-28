// lib/subscribe-env.ts
// Whether the subscribe box is switched on, read from the environment.
// Spec: plans/lane-41-subscribe.md.
//
// Kept apart from lib/subscribe-store.ts on purpose: the footer of every
// public page asks "is it open?", and it should not have to load the
// service-role database client to find out.
//
// Each variable is read by name, never through the process.env object
// (lib/site.ts explains why).

import { subscribeMissing, subscribeSettings, type SubscribeEnv, type SubscribeSettings } from "@/lib/subscribe";

function env(): SubscribeEnv {
  return {
    SUBSCRIBE_OPEN: process.env.SUBSCRIBE_OPEN,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SUBSCRIBE_FROM: process.env.SUBSCRIBE_FROM,
    SUBSCRIBE_MAILING_ADDRESS: process.env.SUBSCRIBE_MAILING_ADDRESS,
  };
}

export function currentSubscribeSettings(): SubscribeSettings | null {
  return subscribeSettings(env());
}

// True only when the switch is on and the key, the sender and the mailing
// address are all present.
export function isSubscribeOpen(): boolean {
  return currentSubscribeSettings() !== null;
}

// The names of what is missing, for the admin page. Never a value.
export function currentSubscribeMissing(): string[] {
  return subscribeMissing(env());
}
