import { PrivyClient } from "@privy-io/node";

export function createTokenVerifier(appId: string, appSecret: string) {
  const client = new PrivyClient({ appId, appSecret });
  return (token: string) => client.utils().auth().verifyAccessToken(token);
}
