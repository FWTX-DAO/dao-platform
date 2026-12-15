import type { Hono } from "hono";
import type { Bindings } from "../procedures";
import { verifyBoardTicket } from "./ticket";

export function mountBoardSocket(api: Hono<{ Bindings: Bindings }>) {
  api.get("/boards/:board/socket", async (c) => {
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket")
      return c.body(null, 426);
    const board = c.req.param("board");
    const [protocol, ticket] = (c.req.header("sec-websocket-protocol") ?? "")
      .split(",")
      .map((s) => s.trim());
    if (protocol !== "board.v1" || !ticket) return c.body(null, 401);
    const claims = verifyBoardTicket(ticket, board, c.env.BOARD_TICKET_SECRET);
    if (!claims) return c.body(null, 403);
    const stub = c.env.BOARD_ROOM.get(c.env.BOARD_ROOM.idFromName(board));
    const path =
      "https://room/socket?after=" +
      encodeURIComponent(c.req.query("after") ?? "0");
    return stub.fetch(path, {
      headers: {
        upgrade: "websocket",
        "x-room-board": board,
        "x-room-member": claims.member,
      },
    }) as unknown as Promise<Response>;
  });
}
