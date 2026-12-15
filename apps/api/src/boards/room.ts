import type {
  DurableObjectState,
  WebSocket as RoomSocket,
} from "@cloudflare/workers-types";
import { sql } from "drizzle-orm";
import { withRequestDatabase } from "@core/database";
import type { Bindings } from "../procedures";

interface Cursor {
  member: string;
  after: number;
  expires: number;
}
declare const WebSocketPair: { new (): { 0: RoomSocket; 1: RoomSocket } };
export class BoardRoom {
  constructor(
    private readonly state: DurableObjectState,
    private readonly env: Bindings,
  ) {}
  async fetch(req: Request) {
    const url = new URL(req.url);
    if (url.pathname === "/wake") {
      await this.schedule(1);
      return new Response(null, { status: 204 });
    }
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: 426 });
    const board = req.headers.get("x-room-board"),
      member = req.headers.get("x-room-member");
    if (!board || !member) return new Response(null, { status: 403 });
    const stored = await this.state.storage.get<string>("board");
    if (stored && stored !== board) return new Response(null, { status: 403 });
    if (!stored) await this.state.storage.put("board", board);
    const after = Number(url.searchParams.get("after"));
    if (!Number.isSafeInteger(after) || after < 0)
      return new Response(null, { status: 400 });
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({
      member,
      after,
      expires: Date.now() + 60000,
    } satisfies Cursor);
    this.presence();
    await this.schedule(1);
    return new Response(null, {
      status: 101,
      webSocket: pair[0],
      headers: { "sec-websocket-protocol": "board.v1" },
    } as ResponseInit);
  }
  private presence(exclude?: RoomSocket) {
    const sockets = this.state
      .getWebSockets()
      .filter((s) => s !== exclude && s.readyState === 1);
    const members = [
      ...new Set(
        sockets.map((s) => (s.deserializeAttachment() as Cursor).member),
      ),
    ];
    for (const socket of sockets)
      this.send(socket, { type: "presence", members });
  }
  private send(socket: RoomSocket, value: unknown) {
    try {
      socket.send(JSON.stringify(value));
    } catch {
      socket.close(1011, "Reconnect");
    }
  }
  private async schedule(delay: number) {
    if (!this.state.getWebSockets().length) return;
    const time = Date.now() + delay;
    if (((await this.state.storage.getAlarm()) ?? Infinity) > time)
      await this.state.storage.setAlarm(time);
  }
  async alarm() {
    const sockets = this.state.getWebSockets().filter((socket) => {
      const cursor = socket.deserializeAttachment() as Cursor;
      if (cursor.expires <= Date.now()) {
        socket.close(4001, "Renew board access");
        return false;
      }
      return socket.readyState === 1;
    });
    if (!sockets.length) return;
    const board = await this.state.storage.get<string>("board");
    if (!board) return;
    // One read of the committed log per room. Lagging clients refetch an atomic snapshot.
    try {
      const { latest, events } = await withRequestDatabase(
        this.env.HYPERDRIVE.connectionString,
        async (db) =>
          db.transaction(
            async (tx) => {
              const [row] = (
                await tx.execute<{ sequence: string }>(
                  sql`SELECT event_sequence::text AS sequence FROM work.boards WHERE id=${board}`,
                )
              ).rows;
              const latest = Number(row?.sequence ?? 0);
              const cursors = sockets
                .map((s) => (s.deserializeAttachment() as Cursor).after)
                .filter((n) => n >= latest - 500 && n <= latest);
              const min = cursors.length ? Math.min(...cursors) : latest;
              const events =
                min === latest
                  ? []
                  : (
                      await tx.execute<{
                        sequence: string;
                        kind: string;
                        taskId: string | null;
                      }>(
                        sql`SELECT sequence::text,kind,task_id AS "taskId" FROM work.board_events WHERE board_id=${board} AND sequence>${min} AND sequence<=${latest} ORDER BY work.board_events.sequence LIMIT 500`,
                      )
                    ).rows;
              return { latest, events };
            },
            { isolationLevel: "repeatable read", accessMode: "read only" },
          ),
      );
      for (const socket of sockets) {
        const cursor = socket.deserializeAttachment() as Cursor;
        if (cursor.after === latest) continue;
        const slice = events.filter((e) => Number(e.sequence) > cursor.after);
        if (
          cursor.after > latest ||
          latest - cursor.after > 500 ||
          slice.length !== latest - cursor.after
        )
          this.send(socket, { type: "reset", sequence: latest });
        else
          this.send(socket, {
            type: "events",
            events: slice,
            sequence: latest,
          });
        socket.serializeAttachment({ ...cursor, after: latest });
      }
    } finally {
      await this.schedule(4000);
    }
  }
  webSocketMessage(socket: RoomSocket) {
    socket.close(1008, "Read-only event stream");
  }
  webSocketClose(socket: RoomSocket, code: number) {
    try {
      socket.close(code === 1000 ? 1000 : 1001);
    } finally {
      this.presence(socket);
    }
  }
  webSocketError(socket: RoomSocket) {
    socket.close(1011, "Reconnect");
    this.presence(socket);
  }
}
