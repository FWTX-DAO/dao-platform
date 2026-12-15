import { expect, test } from "bun:test";
import {
  issueBoardTicket,
  verifyBoardTicket,
} from "../apps/api/src/boards/ticket";

test("socket tickets bind both identities and expire exactly sixty seconds after issue", () => {
  const token = issueBoardTicket("dao-ops", "member-1", "fixture", 100);
  expect(verifyBoardTicket(token, "dao-ops", "fixture", 159)?.member).toBe(
    "member-1",
  );
  expect(verifyBoardTicket(token, "dao-ops", "fixture", 160)).toBeNull();
  expect(verifyBoardTicket(token, "research", "fixture", 120)).toBeNull();
  expect(verifyBoardTicket(token, "dao-ops", "other", 120)).toBeNull();
  expect(verifyBoardTicket(token, "dao-ops", "fixture", 99)).toBeNull();
});
