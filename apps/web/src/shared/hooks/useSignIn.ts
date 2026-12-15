"use client";

import { useLogin } from "@privy-io/react-auth";

/**
 * New members join with email, so every account starts with a verified
 * address and onboarding never asks for one. Members who joined with a
 * wallet can still sign in with it, but a wallet cannot create an account.
 */
export function useSignIn(onComplete: () => void) {
  const { login } = useLogin({ onComplete });
  return {
    signIn: () => login({ loginMethods: ["email"] }),
    signInWithWallet: () =>
      login({ loginMethods: ["wallet"], disableSignup: true }),
  };
}
