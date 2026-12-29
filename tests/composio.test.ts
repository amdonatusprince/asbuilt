import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { KEY, server, state } from "./fake-composio";

type Module = typeof import("@/lib/server/composio");
let composio: Module;
async function load(key: string | undefined) {
  vi.resetModules();
  vi.stubEnv("COMPOSIO_API_KEY", key);
  return import("@/lib/server/composio");
}
beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  vi.stubEnv("COMPOSIO_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(() => { server.close(); vi.unstubAllEnvs(); });
beforeEach(async () => {
  Object.assign(state, { accounts: [], configs: [], links: [], runs: [], record: {}, calls: 0 });
  composio = await load(KEY);
});
const account = (id: string, user_id: string, status = "ACTIVE") => ({ id, user_id, status, toolkit: { slug: "app0" }, created_at: "2026-12-28T00:00:00Z" });

describe("catalog", () => {
  it("lists every app across pages and reads it once", async () => {
    expect(await composio.listApps()).toHaveLength(1203);
    const calls = state.calls;
    await composio.listApps();
    expect(state.calls).toBe(calls);
  });
  it("lists an app's tools without retired ones", async () => {
    expect(await composio.listTools("app0")).toHaveLength(44);
  });
  it("explains a missing or wrong key without repeating Composio's message", async () => {
    await expect((await load("ck_wrong")).listApps()).rejects.toThrow(/^Composio rejected the API key\. Use a project API key/);
    await expect((await load(undefined)).listApps()).rejects.toThrow("Add a Composio project API key");
  });
  it("reports an app that doesn't exist", async () => {
    await expect(composio.getApp("nothing")).rejects.toThrow("doesn't have this app");
  });
});

describe("connecting", () => {
  it("offers the way that needs no setup first", async () => {
    expect((await composio.getApp("app0")).methods.map((row) => [row.mode, row.managed])).toEqual([["OAUTH2", true], ["API_KEY", false]]);
    expect((await composio.getApp("app2")).methods).toEqual([]);
  });
  it("starts a managed sign-in for this workspace and reuses the setup", async () => {
    expect(await composio.startConnection("w1", "app0", "OAUTH2", {})).toBe("https://connect.composio.dev/link/lt");
    await composio.startConnection("w2", "app0", "OAUTH2", {});
    expect(state.configs).toHaveLength(1);
    expect(state.links.map((row) => row.user_id)).toEqual(["w1", "w2"]);
    expect(state.links[0].callback_url).toBe("http://localhost:3000/connections/app0");
  });
  it("keeps one workspace's own app credentials away from another", async () => {
    const values = { client_id: "id", client_secret: "secret" };
    await expect(composio.startConnection("w1", "app1", "OAUTH2", { client_id: "id" })).rejects.toThrow("Enter the Client secret.");
    await composio.startConnection("w1", "app1", "OAUTH2", values);
    await composio.startConnection("w2", "app1", "OAUTH2", values);
    expect(new Set(state.links.map((row) => row.auth_config_id)).size).toBe(2);
    await composio.startConnection("w1", "app1", "API_KEY", {});
    await composio.startConnection("w2", "app1", "API_KEY", {});
    expect(new Set(state.links.map((row) => row.auth_config_id)).size).toBe(4);
  });
  it("refuses a way the app doesn't offer", async () => {
    await expect(composio.startConnection("w1", "app0", "SAML", {})).rejects.toThrow("can't be connected this way");
  });
  it("shows and removes only this workspace's accounts", async () => {
    state.accounts = [account("ca_1", "w1"), account("ca_2", "w2"), account("ca_3", "w1", "INITIATED")];
    expect((await composio.listAccounts("w1")).map((row) => row.id)).toEqual(["ca_1"]);
    await expect(composio.removeAccount("w1", "ca_2")).rejects.toThrow("no longer available");
    expect(state.accounts).toHaveLength(3);
    await composio.removeAccount("w1", "ca_1");
    expect(state.accounts.map((row) => row.id)).toEqual(["ca_2", "ca_3"]);
  });
});

describe("reading a record", () => {
  it("uses the workspace's own account", async () => {
    state.accounts = [account("ca_other", "other"), account("ca_mine", "mine")];
    state.record = { subject: "Hello" };
    expect(await composio.readFromApp("mine", "app0", "app0_TOOL_0", { id: 1 })).toEqual({ subject: "Hello" });
    expect(state.runs).toMatchObject([{ tool: "app0_TOOL_0", user_id: "mine", connected_account_id: "ca_mine", arguments: { id: 1 } }]);
  });
  it("refuses any tool that could change the app, and any app that isn't connected", async () => {
    state.accounts = [account("ca_mine", "mine")];
    for (const tool of ["app0_TOOL_1", "app0_TOOL_2", "app1_TOOL_0"]) await expect(composio.readFromApp("mine", "app0", tool, {})).rejects.toThrow("can't be read this way");
    await expect(composio.readFromApp("other", "app0", "app0_TOOL_0", {})).rejects.toThrow("Connect this app first");
    expect(state.runs).toEqual([]);
  });
});
