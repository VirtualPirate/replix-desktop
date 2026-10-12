// Claude Code CLI: detection lives in the main process (`api.cli.detect`).
export const INSTALL_COMMAND = "npm install -g @anthropic-ai/claude-code";

/** "/home/ada/.local/bin/claude" → "~/.local/bin/claude", for display. */
// ponytail: matches the usual home roots (/home, /Users, C:\Users); expose os.homedir() via app.info if one is missed.
export const tildePath = (path: string) => path.replace(/^(\/home\/[^/]+|\/Users\/[^/]+|\/root|[A-Za-z]:\\Users\\[^\\]+)(?=[/\\]|$)/, "~");
