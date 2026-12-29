import { createServer, type IncomingMessage } from "node:http";

/** A local stand-in for Composio, used only by tests. The app itself always calls the real service. */
export const KEY = "ak_test";
type Account = { id: string; user_id: string; toolkit: { slug: string }; status: string; created_at: string };
export const state = { accounts: [] as Account[], configs: [] as Record<string, unknown>[], links: [] as Record<string, string>[], runs: [] as Record<string, unknown>[], record: {} as unknown, calls: 0 };

const meta = (name: string, tools: number) => ({
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", description: `${name} description`, logo: "", app_url: null,
  categories: [{ id: "work", name: "Work", slug: "work" }], triggers_count: 0, tools_count: tools, version: "1", available_versions: ["1"],
});
const apps = Array.from({ length: 1203 }, (_, index) => ({ slug: `app${index}`, name: `App ${index}` }));
const field = (name: string, displayName: string) => ({ name, displayName, type: "string", description: "", required: true, is_secret: name.includes("secret"), user_visible: true });
const detail = (mode: string, required: object[] = []) => ({
  mode, name: mode, required_scopes: [], all_scopes: null, is_connection_revoke_supported: false,
  fields: { auth_config_creation: { required, optional: [] }, connected_account_initiation: { required: [], optional: [] } },
});
const page = (items: object[], query: URLSearchParams) => {
  const from = Number(query.get("cursor") ?? 0);
  const size = Number(query.get("limit") ?? 20);
  const next = from + size < items.length ? String(from + size) : null;
  return { items: items.slice(from, from + size), next_cursor: next, total_pages: Math.ceil(items.length / size), current_page: from / size + 1, total_items: items.length };
};
async function body(request: IncomingMessage) {
  let text = "";
  for await (const chunk of request) text += chunk;
  return text ? JSON.parse(text) : {};
}

export const server = createServer(async (request, response) => {
  state.calls += 1;
  const url = new URL(request.url ?? "/", "http://localhost");
  const path = url.pathname.replace(/^\/api\/v3(\.1)?/, "");
  const send = (status: number, value: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };
  const input = await body(request);
  if (request.headers["x-api-key"] !== KEY) return send(401, { error: { message: "Invalid API key: secret-detail", status: 401 } });
  if (path === "/toolkits") {
    return send(200, page(apps.map((app) => ({ ...app, type: "native", app: app.slug, toolkit_type: "api", is_local_toolkit: false, deprecated: { toolkitId: "" }, meta: meta(app.name, 45) })), url.searchParams));
  }
  if (path.startsWith("/toolkits/")) {
    const slug = path.split("/")[2];
    const app = apps.find((row) => row.slug === slug);
    if (!app) return send(404, { error: { message: "Not found", status: 404 } });
    return send(200, {
      ...app, type: "native", toolkit_type: "api", enabled: true, composio_managed_auth_schemes: slug === "app0" ? ["OAUTH2"] : [], composio_managed_auth: [],
      is_local_toolkit: false, docs_url: null, meta: meta(app.name, 45), deprecated: { toolkitId: "" },
      auth_config_details: slug === "app2" ? [] : [detail("API_KEY"), detail("OAUTH2", [field("client_id", "Client ID"), field("client_secret", "Client secret")])],
    });
  }
  if (path === "/tools") {
    const slug = url.searchParams.get("toolkit_slug") ?? "";
    const tools = Array.from({ length: 45 }, (_, index) => ({
      slug: `${slug}_TOOL_${index}`, name: `Tool ${index}`, description: index === 0 ? "Searches messages and returns their full text" : `Does thing ${index}`, toolkit: { slug, name: slug, logo: "" }, input_parameters: {}, output_parameters: {},
      no_auth: false, available_versions: [], version: "1", scopes: [], scope_requirements: null, tags: index === 0 ? ["readOnlyHint"] : index === 1 ? ["readOnlyHint", "destructiveHint"] : [], is_deprecated: index === 44,
      deprecated: { displayName: "", version: "", available_versions: [], is_deprecated: false, toolkit: { logo: "" } },
    }));
    return send(200, page(tools, url.searchParams));
  }
  if (path.startsWith("/tools/execute/")) {
    state.runs.push({ tool: path.split("/")[3], ...input });
    return send(200, { data: state.record, successful: true, error: null, log_id: "log" });
  }
  if (path === "/auth_configs" && request.method === "GET") return send(200, page(state.configs, url.searchParams));
  if (path === "/auth_configs") {
    const id = `ac_${state.configs.length}`;
    const mode = input.auth_config.authScheme ?? "OAUTH2";
    state.configs.push({ id, uuid: id, ...input.auth_config, auth_scheme: mode, status: "ENABLED", toolkit: { slug: input.toolkit.slug, logo: "" }, managed_app_id: null, no_of_connections: 0, tool_access_config: {}, type: "default" });
    return send(201, { toolkit: input.toolkit, auth_config: { id, auth_scheme: mode, is_composio_managed: false, managed_app_id: null } });
  }
  if (path === "/connected_accounts/link") {
    state.links.push(input);
    return send(201, { link_token: "lt", redirect_url: "https://connect.composio.dev/link/lt", expires_at: "2027-01-01T00:00:00Z", connected_account_id: "ca_new" });
  }
  // Ignores the user filter on purpose, so the app's own check is what is tested.
  if (path === "/connected_accounts") return send(200, page(state.accounts, url.searchParams));
  if (path.startsWith("/connected_accounts/") && request.method === "DELETE") {
    state.accounts = state.accounts.filter((row) => row.id !== path.split("/")[2]);
    return send(200, { success: true });
  }
  send(404, { error: { message: "Not found", status: 404 } });
});
