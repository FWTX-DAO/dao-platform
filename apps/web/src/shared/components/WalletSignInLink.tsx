"use client";

/** For members who joined with a wallet; see useSignIn. */
export function WalletSignInLink({
  onSignIn,
  className = "",
}: {
  onSignIn: () => void;
  className?: string;
}) {
  return (
    <p className={`text-sm text-dao-cool/70 ${className}`}>
      Joined with a wallet?{" "}
      <button
        type="button"
        onClick={onSignIn}
        className="text-dao-gold/80 underline underline-offset-4 hover:text-dao-gold focus-visible:outline-2 focus-visible:outline-dao-gold"
      >
        Sign in with your wallet
      </button>
    </p>
  );
}
