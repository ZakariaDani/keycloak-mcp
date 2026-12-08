import assert from "node:assert/strict";
import { test } from "node:test";
import { findGroup } from "@/tools/lookup.js";

const group = (path: string, ...subGroups: object[]) => ({ id: path, name: path.split("/").pop(), path, subGroups });

const TREE = [
  group("/team-a", group("/team-a/admins")),
  group("/team-b", group("/team-b/admins")),
  group("/auditors"),
];

/** Like Keycloak, search matches group names, never paths. */
const searched: string[] = [];
const kc = {
  groups: {
    find: async ({ search }: { search: string }) => {
      searched.push(search);
      const holds = (node: (typeof TREE)[number]): boolean =>
        node.name!.includes(search) || (node.subGroups as typeof TREE).some(holds);
      return TREE.filter(holds);
    },
  },
} as never;

test("a name that fits one group resolves to it", async () => {
  assert.equal((await findGroup(kc, "r", "auditors"))?.path, "/auditors");
  assert.equal((await findGroup(kc, "r", "team-b"))?.path, "/team-b");
});

test("a name that fits several groups is refused and lists their paths", async () => {
  await assert.rejects(findGroup(kc, "r", "admins"), /\/team-a\/admins, \/team-b\/admins/);
});

test("a full path picks exactly one group, with or without the leading slash", async () => {
  searched.length = 0;
  assert.equal((await findGroup(kc, "r", "/team-b/admins"))?.path, "/team-b/admins");
  assert.equal((await findGroup(kc, "r", "team-a/admins"))?.path, "/team-a/admins");
  assert.equal((await findGroup(kc, "r", "/auditors"))?.path, "/auditors");
  assert.deepEqual(searched, ["admins", "admins", "auditors"]);
});

test("an unknown name or path resolves to nothing", async () => {
  assert.equal(await findGroup(kc, "r", "nobody"), null);
  assert.equal(await findGroup(kc, "r", "/team-c/admins"), null);
});
