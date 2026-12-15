"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";
export type {
  RoundtableCheckInStatus,
  RoundtableCheckInResult,
  RoundtableEvent,
} from "@shared/types/check-in";

export async function getRoundtableCheckInStatus() {
  return runPlatformAction((client) =>
    client.content.checkIn.getRoundtableCheckInStatus({}),
  );
}

export async function checkInToRoundtable() {
  return runPlatformMutation((client) =>
    client.content.checkIn.checkInToRoundtable({}),
  );
}
