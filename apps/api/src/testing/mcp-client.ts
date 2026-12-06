import { Effect, Schema } from "effect";

const PROTOCOL_VERSION = "2026-07-28";

export type Json =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

export const mcpRequest = (
  resource: string,
  method: "tools/list" | "tools/call",
  params: { readonly name?: string; readonly arguments?: { readonly [key: string]: Json } },
  authorization?: string,
): Request =>
  new Request(resource, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": PROTOCOL_VERSION,
      "mcp-method": method,
      ...(params.name === undefined ? undefined : { "mcp-name": params.name }),
      ...(authorization === undefined ? undefined : { authorization }),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
        },
      },
    }),
  });

export const ToolResult = <S extends Schema.Top>(structuredContent: S) =>
  Schema.Struct({
    result: Schema.Struct({
      isError: Schema.optional(Schema.Boolean),
      structuredContent,
      content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
    }),
  });

const lastMessage = (body: string, contentType: string | null) =>
  contentType?.startsWith("text/event-stream") === true
    ? (body
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .at(-1)
        ?.slice("data: ".length) ?? "")
    : body;

export const read = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.map((body) => lastMessage(body, response.headers.get("content-type"))),
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

export const send = (handler: (request: Request) => Promise<Response>, request: Request) =>
  Effect.promise(() => handler(request));
