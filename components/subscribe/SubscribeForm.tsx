// The subscribe form: one field and a button. A plain form posting to a
// server action, so it works with no JavaScript and adds none to the page.
// Spec: plans/lane-41-subscribe.md.

interface Props {
  // Two forms can be on one page (the footer and /subscribe); ids must differ.
  idPrefix: string;
  // The server action the form posts to (app/(public)/subscribe/actions.ts).
  // Passed in so this file has no server-only import and renders in a test.
  action: (formData: FormData) => Promise<void>;
  className?: string;
}

// TODO: user to replace with final copy
export const SUBSCRIBE_PROMISE = "A record of what changed, about once a month. Free. Leave in one click.";

export function SubscribeForm({ idPrefix, action, className = "" }: Props) {
  const emailId = `${idPrefix}-email`;
  return (
    <form action={action} className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={emailId} className="text-sm font-medium text-foreground">
        Get changes by email
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={emailId}
          type="email"
          name="email"
          required
          maxLength={254}
          autoComplete="email"
          placeholder="you@example.com"
          className="min-w-0 flex-1 rounded-sm border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:max-w-xs"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-sm bg-accent px-5 py-2.5 text-sm font-medium leading-none tracking-wide text-white transition-colors hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Subscribe
        </button>
      </div>
      {/* A field no person sees or reaches by keyboard. A script that fills
          every field fills this one, and its sign-up is dropped. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${idPrefix}-website`}>Leave this field empty</label>
        <input id={`${idPrefix}-website`} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <p className="text-xs text-muted">
        {SUBSCRIBE_PROMISE}{" "}
        <a href="/methodology#privacy" className="underline underline-offset-2 hover:text-accent">
          What is stored
        </a>
        .
      </p>
    </form>
  );
}
