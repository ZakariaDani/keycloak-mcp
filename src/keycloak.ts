import KeycloakAdminClient from "@keycloak/keycloak-admin-client";

const log = console.error;

const baseUrl = process.env.KEYCLOAK_BASE_URL ?? "http://localhost:8080";
const realmName = process.env.KEYCLOAK_REALM ?? "master";

const kc = new KeycloakAdminClient({ baseUrl, realmName });

let accessToken = "";
let renewAt = 0;

// Signs in here because the library's auth() needs a refresh token, which client_credentials does not return.
async function currentToken(): Promise<string> {
  if (Date.now() < renewAt) return accessToken;

  const response = await fetch(
    `${baseUrl.replace(/\/+$/, "")}/realms/${encodeURIComponent(realmName)}/protocol/openid-connect/token`,
    {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: process.env.KEYCLOAK_CLIENT_ID!,
        client_secret: process.env.KEYCLOAK_CLIENT_SECRET!
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Keycloak sign-in failed: HTTP ${response.status} ${await response.text()}`);
  }

  const token = (await response.json()) as { access_token: string; expires_in?: number };
  accessToken = token.access_token;
  // Renewed well before expiry, and often enough to pick up newly granted roles.
  renewAt = Date.now() + Math.min((token.expires_in ?? 60) - 10, 48) * 1000;
  log("keycloak-mcp: authenticated against admin API");
  return accessToken;
}

kc.registerTokenProvider({ getAccessToken: currentToken });

export async function getKc(): Promise<KeycloakAdminClient> {
  await currentToken();
  return kc;
}
