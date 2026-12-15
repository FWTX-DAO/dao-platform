import type { Hono } from "hono";
import { z } from "zod";
import { agentTools } from "@dao/contract/agents";
import { type Database, withRequestDatabase } from "@core/database";
import { AgentService } from "@core/agents/tools";
import { AppError } from "@core/errors";
import type { Bindings } from "../procedures";

const versions = ["2025-11-25", "2025-06-18", "2025-03-26"];
const envelope = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number().int()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});
const noStore = { "cache-control": "private, no-store" };
function errorResponse(
  id: string | number | null,
  status: number,
  code: number,
  message: string,
) {
  return Response.json(
    { jsonrpc: "2.0", id, error: { code, message } },
    {
      status,
      headers: {
        ...noStore,
        ...(status === 401
          ? { "www-authenticate": 'Bearer realm="DAO member agents"' }
          : {}),
      },
    },
  );
}
async function readMessage(request: Request) {
  const ceiling = 65536;
  if (Number(request.headers.get("content-length")) > ceiling)
    throw new AppError(413, "Request too large");
  const reader = request.body?.getReader();
  if (!reader) throw new AppError(400, "Missing JSON body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0,
    body = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > ceiling) {
        await reader.cancel();
        throw new AppError(413, "Request too large");
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
}
const toolCall = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});
export async function handleMcp(
  request: Request,
  db: Database,
  pepper: string | undefined,
) {
  if (!pepper) return new Response(null, { status: 404, headers: noStore });
  const origin = request.headers.get("origin");
  if (
    origin &&
    origin !== new URL(request.url).origin &&
    origin !== "https://dao.fwtx.city"
  )
    return errorResponse(null, 403, -32000, "Untrusted origin");
  if (request.method !== "POST")
    return new Response(null, {
      status: 405,
      headers: { ...noStore, allow: "POST" },
    });
  const token = /^Bearer ([^\s,]+)$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!token) return errorResponse(null, 401, -32000, "Agent key required");
  const protocol = request.headers.get("mcp-protocol-version");
  if (protocol && !versions.includes(protocol))
    return errorResponse(null, 400, -32600, "Unsupported protocol version");
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
    "application/json"
  )
    return errorResponse(null, 415, -32600, "Expected application/json");
  let raw: unknown;
  try {
    raw = await readMessage(request);
  } catch (error) {
    return errorResponse(
      null,
      error instanceof AppError ? error.statusCode : 400,
      -32700,
      error instanceof AppError ? error.message : "Invalid JSON",
    );
  }
  const parsed = envelope.safeParse(raw);
  if (!parsed.success)
    return errorResponse(null, 400, -32600, "Invalid JSON-RPC request");
  const { id, method, params } = parsed.data;
  const service = new AgentService(db, pepper);
  try {
    let result: unknown;
    if (method === "tools/call" && id !== undefined) {
      const input = toolCall.safeParse(params);
      if (!input.success)
        return errorResponse(id, 400, -32602, "Invalid tool call");
      const value = await service.call(
        token,
        input.data.name,
        input.data.arguments ?? {},
      );
      result = {
        content: [{ type: "text", text: JSON.stringify(value) }],
        structuredContent: value,
      };
    } else {
      const scopes = await service.describe(token);
      if (id === undefined) {
        if (!method.startsWith("notifications/"))
          return errorResponse(null, 400, -32600, "Request ID required");
        return new Response(null, { status: 202, headers: noStore });
      }
      switch (method) {
        case "initialize": {
          const requested = params?.protocolVersion;
          if (typeof requested !== "string")
            return errorResponse(id, 400, -32602, "Protocol version required");
          result = {
            protocolVersion: versions.includes(requested)
              ? requested
              : versions[0],
            capabilities: { tools: {} },
            serverInfo: { name: "fwtx-dao-work", version: "1.0.0" },
          };
          break;
        }
        case "ping":
          result = {};
          break;
        case "tools/list":
          result = {
            tools: Object.entries(agentTools)
              .filter(([, tool]) => scopes.includes(tool.scope))
              .map(([name, tool]) => ({
                name,
                description: tool.description,
                inputSchema: z.toJSONSchema(tool.input, { io: "input" }),
              })),
          };
          break;
        default:
          return errorResponse(id, 200, -32601, "Method unavailable");
      }
    }
    return Response.json({ jsonrpc: "2.0", id, result }, { headers: noStore });
  } catch (error) {
    if (!(error instanceof AppError))
      return errorResponse(id ?? null, 500, -32603, "Agent request failed");
    if (
      method === "tools/call" &&
      id !== undefined &&
      [400, 403, 404, 409].includes(error.statusCode)
    )
      return Response.json(
        {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: error.message }],
          },
        },
        { headers: noStore },
      );
    return errorResponse(id ?? null, error.statusCode, -32000, error.message);
  }
}
export function mountMcp(api: Hono<{ Bindings: Bindings }>) {
  api.all("/mcp", (c) => {
    if (!c.env.API_KEY_PEPPER) return c.notFound();
    if (!c.env.HYPERDRIVE?.connectionString) return c.body(null, 503);
    return withRequestDatabase(c.env.HYPERDRIVE.connectionString, (db) =>
      handleMcp(c.req.raw, db, c.env.API_KEY_PEPPER),
    );
  });
}
