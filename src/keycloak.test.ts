import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

test("signs in with a client_credentials answer that has no refresh token, and reuses the token", async () => {
  const requests: { url: string; authorization?: string; body: string }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", chunk => (body += chunk));
    request.on("end", () => {
      requests.push({ url: request.url!, authorization: request.headers.authorization, body });
      response.setHeader("content-type", "application/json");
      const token = request.url!.endsWith("/token");
      response.end(JSON.stringify(token ? { access_token: "the-token", expires_in: 60 } : []));
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  process.env.KEYCLOAK_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  process.env.KEYCLOAK_REALM = "master";
  process.env.KEYCLOAK_CLIENT_ID = "mcp";
  process.env.KEYCLOAK_CLIENT_SECRET = "s3cret";

  try {
    const { getKc } = await import("./keycloak.js");
    await (await getKc()).realms.find();
    await (await getKc()).realms.find();

    assert.deepEqual(requests.map(request => request.url), [
      "/realms/master/protocol/openid-connect/token",
      "/admin/realms/",
      "/admin/realms/",
    ]);
    assert.equal(requests[0]!.body, "grant_type=client_credentials&client_id=mcp&client_secret=s3cret");
    assert.equal(requests[1]!.authorization, "Bearer the-token");
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
