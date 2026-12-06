import { m } from "../../paraglide/messages.js";

const MCP_PATH = "/api/mcp";

export const mcpServerUrl = (origin: string) => new URL(MCP_PATH, origin).href;

export type SnippetKind = "command" | "config" | "address";

export interface Snippet {
  readonly kind: SnippetKind;
  readonly caption: string;
  readonly text: string;
}

interface Step {
  readonly title: string;
  readonly body: string;
}

export interface McpClientGuide {
  readonly id: "claude" | "claude-code" | "cursor" | "other";
  readonly name: string;
  readonly steps: readonly [Step, Step, Step];
  readonly snippet: Snippet;
}

const addCommand = (url: string) => `claude mcp add --transport http bodyos ${url}`;

const cursorConfig = (url: string) =>
  JSON.stringify({ mcpServers: { bodyos: { url } } }, undefined, 2);

export const mcpClientGuides = (url: string): ReadonlyArray<McpClientGuide> => [
  {
    id: "claude",
    name: "Claude",
    steps: [
      { title: m.guide_claude_step_1_title(), body: m.guide_claude_step_1_body() },
      { title: m.guide_claude_step_2_title(), body: m.guide_claude_step_2_body() },
      { title: m.guide_claude_step_3_title(), body: m.guide_claude_step_3_body() },
    ],
    snippet: { kind: "command", caption: m.guide_claude_snippet_caption(), text: addCommand(url) },
  },
  {
    id: "claude-code",
    name: "Claude Code",
    steps: [
      { title: m.guide_claude_code_step_1_title(), body: m.guide_claude_code_step_1_body() },
      { title: m.guide_claude_code_step_2_title(), body: m.guide_claude_code_step_2_body() },
      { title: m.guide_claude_code_step_3_title(), body: m.guide_claude_code_step_3_body() },
    ],
    snippet: {
      kind: "command",
      caption: m.guide_claude_code_snippet_caption(),
      text: addCommand(url),
    },
  },
  {
    id: "cursor",
    name: "Cursor",
    steps: [
      { title: m.guide_cursor_step_1_title(), body: m.guide_cursor_step_1_body() },
      { title: m.guide_cursor_step_2_title(), body: m.guide_cursor_step_2_body() },
      { title: m.guide_cursor_step_3_title(), body: m.guide_cursor_step_3_body() },
    ],
    snippet: { kind: "config", caption: m.guide_cursor_snippet_caption(), text: cursorConfig(url) },
  },
  {
    id: "other",
    name: m.guide_client_other(),
    steps: [
      { title: m.guide_other_step_1_title(), body: m.guide_other_step_1_body() },
      { title: m.guide_other_step_2_title(), body: m.guide_other_step_2_body() },
      { title: m.guide_other_step_3_title(), body: m.guide_other_step_3_body() },
    ],
    snippet: { kind: "address", caption: m.guide_other_snippet_caption(), text: url },
  },
];
