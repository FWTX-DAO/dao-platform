import type { VerifyAccessTokenResponse } from "@privy-io/node";
import type { NextApiRequest } from "next";

import { createTokenVerifier } from "./token-verifier";

const verify = createTokenVerifier(
  process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
  process.env.PRIVY_APP_SECRET!,
);

export async function verifyAuthToken(
  token: string,
): Promise<VerifyAccessTokenResponse> {
  try {
    const claims = await verify(token);
    return claims;
  } catch (error: any) {
    throw new Error(`Auth verification failed: ${error.message}`);
  }
}

export async function authenticateRequest(
  req: NextApiRequest,
): Promise<VerifyAccessTokenResponse> {
  const headerAuthToken = req.headers.authorization?.replace(/^Bearer /, "");
  const cookieAuthToken = req.cookies["privy-token"];

  const authToken = cookieAuthToken || headerAuthToken;

  if (!authToken) {
    throw new Error("Missing auth token");
  }

  return verifyAuthToken(authToken);
}

export { type VerifyAccessTokenResponse };
