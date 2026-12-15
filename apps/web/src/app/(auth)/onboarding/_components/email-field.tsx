"use client";

import { useState } from "react";
import { useLinkAccount, usePrivy } from "@privy-io/react-auth";

/**
 * The email Privy verified at sign-in, with a way out for anyone on the wrong
 * account. Only members who joined with a wallet still have an email to add.
 */
export function EmailField({
  email,
  error,
}: {
  email: string | null;
  error?: string;
}) {
  const { logout } = usePrivy();
  const [linkError, setLinkError] = useState("");
  const { linkEmail } = useLinkAccount({
    onSuccess: () => setLinkError(""),
    onError: (code) => {
      // Closing the pop-up needs no message, and a mistyped code is retried in it.
      if (code === "exited_link_flow" || code === "invalid_credentials") return;
      setLinkError(
        code === "linked_to_another_user" ||
          code === "account_transfer_required"
          ? "That email already has its own account. Sign out, then sign in with that email."
          : "We couldn't add that email. Please try again.",
      );
    },
  });
  const message = email ? "" : linkError || error;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 mb-1.5">
        <p className="text-sm text-dao-cool">
          Email <span className="text-dao-gold/70">*</span>
        </p>
        <button
          type="button"
          onClick={() => void logout()}
          className="text-xs text-dao-cool/70 underline underline-offset-2 hover:text-dao-warm focus-visible:outline-2 focus-visible:outline-dao-gold"
        >
          Not you? Sign out
        </button>
      </div>
      {email ? (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-dao-surface border border-dao-border rounded-sm text-sm text-dao-warm">
          <span className="truncate">{email}</span>
          <span className="ml-auto shrink-0 text-[10px] tracking-wider uppercase text-dao-gold/60 bg-dao-gold/10 px-2 py-0.5 rounded-sm">
            verified
          </span>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => linkEmail()}
            aria-describedby="email-help"
            className={`min-h-11 w-full rounded-sm border px-4 py-2.5 text-sm font-semibold text-dao-gold focus-visible:outline-2 focus-visible:outline-dao-gold ${
              message ? "border-red-500/50" : "border-dao-gold/50"
            }`}
          >
            Add your email
          </button>
          <p id="email-help" className="mt-2 text-xs text-dao-cool">
            We&apos;ll send a 6-digit code to confirm it.
          </p>
        </>
      )}
      {message && (
        <p role="alert" className="mt-1 text-xs text-red-400">
          {message}
        </p>
      )}
    </div>
  );
}
