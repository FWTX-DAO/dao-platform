"use client";
import { useMemo } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { createPlatformClient } from "@/app/_lib/platform-client";

export function usePlatformClient() {
  const { getAccessToken } = usePrivy();
  return useMemo(
    () =>
      createPlatformClient(
        () => new URL("/api/rpc", window.location.origin).href,
        getAccessToken,
      ),
    [getAccessToken],
  );
}
