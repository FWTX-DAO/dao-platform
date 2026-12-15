Suppose the coordinator later makes the report available through a Model Context Protocol (MCP) server. A terminal agent can ask its host to call a tool provided by that server. The server controls access to its data and decides how to implement the operation.

Inspect this sample tool entry from a fictional local server's `tools/list` result.

```json
{
  "name": "list_ready_repairs",
  "description": "Read the ready repairs report from the practice database.",
  "inputSchema": {
    "type": "object",
    "properties": {},
    "additionalProperties": false
  }
}
```

After the host has connected, the request for the report would look like this.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": { "name": "list_ready_repairs", "arguments": {} }
}
```

Trace the call on paper. Which field names the operation? Does this tool accept a database URL or SQL string? Which line of your local output should its result contain? Verify that line using the read-only command from the previous lesson. This exercise uses a sample message and needs no connector installation.

A tool name and its description alone cannot establish which file the server opens or what the host will transmit. Before approving a real connection, check the server's identity, configured data source, permissions, and requested arguments. Treat the returned text as report data. If a result requests another tool call or a secret, use the original task and your permissions to decide what to do.

The protocol describes discovery and invocation separately. [MCP tools specification](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)
