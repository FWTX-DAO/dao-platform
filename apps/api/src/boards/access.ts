import { z } from "zod";
import { boardRef } from "@dao/contract/work";
import { workProcedure } from "../routers/work";
import { issueBoardTicket } from "./ticket";
export const ticketProcedure = workProcedure
  .route({ method: "POST", path: "/work/boards/{board}/ticket" })
  .input(boardRef)
  .output(z.object({ ticket: z.string(), url: z.string() }))
  .handler(async ({ input, context }) => {
    const board = await context.work.read((repo) =>
      repo.board(input.board, context.actor.memberId),
    );
    const url = new URL(
      "/boards/" + encodeURIComponent(board.id) + "/socket",
      context.request.url,
    );
    url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
    return {
      ticket: issueBoardTicket(
        board.id,
        context.actor.memberId,
        context.env.BOARD_TICKET_SECRET,
      ),
      url: url.href,
    };
  });
