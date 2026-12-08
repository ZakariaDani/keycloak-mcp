import { fail } from "@/tools/result.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp";

/**
 * Parameters whose text is only ever stored or searched for, so any value is harmless. Everything
 * else may end up in a request address or pick a target, and is checked.
 */
const FREE_TEXT = new Set([
  "attributes",
  "bindCredential",
  "config",
  "data",
  "defaultLocale",
  "description",
  "displayName",
  "firstName",
  "fromDisplayName",
  "lastName",
  "loginTheme",
  "password",
  "passwordPolicy",
  "redirectUrl",
  "search",
  "settings"
]);

// An empty name matches everything in a search, and "." or ".." point an address at the parent object.
const isUnsafe = (text: string): boolean => text.trim() === "" || text === "." || text === "..";

/** The path of the first unsafe string among the arguments, or null when there is none. */
function findUnsafeArgument(value: unknown, path = ""): string | null {
  if (typeof value === "string") return isUnsafe(value) ? path : null;
  if (value === null || typeof value !== "object") return null;

  for (const [key, child] of Object.entries(value)) {
    if (FREE_TEXT.has(key)) continue;
    const childPath = Array.isArray(value) ? `${path}[${key}]` : path ? `${path}.${key}` : key;
    const found = findUnsafeArgument(child, childPath);
    if (found !== null) return found;
  }
  return null;
}

/** A view of the server whose tools check their arguments before running. */
export function guardArguments(server: McpServer): McpServer {
  const register = server.registerTool.bind(server) as (name: string, config: unknown, handler: unknown) => unknown;

  const registerTool = (
    name: string,
    config: unknown,
    handler: (args: unknown, extra: unknown) => Promise<unknown>
  ) =>
    register(name, config, async (args: unknown, extra: unknown) => {
      const unsafe = findUnsafeArgument(args);
      return unsafe === null
        ? handler(args, extra)
        : fail(`Refused: ${unsafe} must not be empty, "." or ".."`);
    });

  return { registerTool } as unknown as McpServer;
}
