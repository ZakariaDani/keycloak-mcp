import assert from "node:assert/strict";
import { test } from "node:test";
import { registerTools } from "@/tools/index.js";

type Result = { content: { text: string }[]; isError?: boolean };
type Handler = (args: Record<string, unknown>, extra: unknown) => Promise<Result>;

// Nothing listens here, so a call that gets past the check fails instead of reaching a real server.
process.env.KEYCLOAK_BASE_URL = "http://127.0.0.1:1";

/** Every tool, with the handler exactly as the server would receive it. */
function registeredTools(): Map<string, Handler> {
  const tools = new Map<string, Handler>();
  const server = { registerTool: (name: string, _config: unknown, handler: Handler) => void tools.set(name, handler) };
  registerTools(server as never, "all");
  return tools;
}

const call = (tool: string, args: Record<string, unknown>) => registeredTools().get(tool)!(args, {});

const refused = async (tool: string, args: Record<string, unknown>, field: RegExp) => {
  const result = await call(tool, args);
  assert.equal(result.isError, true, `${tool} ${JSON.stringify(args)}`);
  assert.match(result.content[0]!.text, /^Refused/);
  assert.match(result.content[0]!.text, field);
};

test("every tool refuses a realm that is empty, blank or a dot segment", async () => {
  const tools = registeredTools();
  assert.ok(tools.size > 100);
  for (const [name, handler] of tools) {
    for (const realm of ["", "   ", ".", ".."]) {
      const result = await handler({ realm }, {});
      assert.match(result.content[0]!.text, /^Refused: realm /, `${name} accepted ${JSON.stringify(realm)}`);
    }
  }
});

test("names that would change the target are refused", async () => {
  await refused("delete-realm-role", { realm: "r", name: ".." }, /name/);
  await refused("delete-client-role", { realm: "r", clientId: "app", name: ".." }, /name/);
  await refused("delete-user", { realm: "r", username: "" }, /username/);
  await refused("reset-user-password", { realm: "r", username: "  ", password: "x" }, /username/);
  await refused("delete-client", { realm: "r", clientId: "" }, /clientId/);
});

test("names inside lists are checked too", async () => {
  await refused("add-composite-roles", { realm: "r", roleName: "a", children: [{ roleName: ".." }] }, /children\[0\]\.roleName/);
  await refused("send-user-actions-email", { realm: "r", username: "a", actions: [""] }, /actions\[0\]/);
});

test("free text and ordinary names with dots are let through", async () => {
  for (const [tool, args] of [
    ["create-realm-role", { realm: "r", name: "billing.read", description: "" }],
    ["create-realm-role", { realm: "r", name: "...", description: ".." }],
    ["reset-user-password", { realm: "r", username: "j.doe", password: ".." }],
    ["update-user", { realm: "r", username: "a", lastName: "" }],
    ["create-client-scope", { realm: "r", name: "s", attributes: { "consent.screen.text": "" } }],
  ] as const) {
    // Past the check these try to sign in, and nothing is listening.
    await assert.rejects(call(tool, args), `${tool} was refused`);
  }
});
