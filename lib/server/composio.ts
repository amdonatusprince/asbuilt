import "server-only";
import Composio, { Auth } from "@composio/client";
import { paginate } from "@composio/client/pagination";
import { env } from "./env";
import { UserError } from "./errors";

/** Composio could not be used. The message is safe to show. */
export class ConnectionError extends UserError {}

export type App = { slug: string; name: string; logo: string; description: string; tools: number; categories: string[]; noAuth: boolean };
export type Tool = { slug: string; name: string; description: string; readOnly: boolean; input: string };
export type AppField = { name: string; label: string; secret: boolean };
export type AppMethod = { mode: string; label: string; managed: boolean; fields: AppField[] };
export type AppAccount = { id: string; app: string; status: string; createdAt: Date };

const HOUR = 3_600_000;
const SLUG = /^[a-z0-9_-]{1,80}$/i;
export const isAppSlug = (slug: string) => SLUG.test(slug);

const MODE_LABEL: Record<string, string> = {
  OAUTH2: "Sign in", OAUTH1: "Sign in", DCR_OAUTH: "Sign in", CIMD_OAUTH: "Sign in", S2S_OAUTH2: "App credentials", API_KEY: "API key",
  BEARER_TOKEN: "Access token", BASIC: "Username and password", BASIC_WITH_JWT: "Username and password",
  GOOGLE_SERVICE_ACCOUNT: "Service account", SERVICE_ACCOUNT: "Service account", SAML: "Company sign-in",
};

let shared: Composio | undefined;
function client() {
  if (!env.COMPOSIO_API_KEY) throw new ConnectionError("Add a Composio project API key to the .env file to see your apps.");
  return (shared ??= new Composio({
    auth: Auth.project(env.COMPOSIO_API_KEY),
    ...(process.env.COMPOSIO_BASE_URL && { baseURL: process.env.COMPOSIO_BASE_URL }),
  }));
}

/** Turns Composio's errors into something a person can act on, without leaking details. */
async function call<T>(run: (composio: Composio) => Promise<T>): Promise<T> {
  try {
    return await run(client());
  } catch (error) {
    if (error instanceof UserError) throw error;
    const status = (error as { status?: number } | null)?.status;
    console.error("Composio call failed", status ?? (error instanceof Error ? error.name : "unknown"));
    if (status === 401 || status === 403) {
      throw new ConnectionError("Composio rejected the API key. Use a project API key from Project Settings in the Composio dashboard.");
    }
    if (status === 404) throw new ConnectionError("Composio doesn't have this app.");
    if (status === 400 || status === 422) throw new ConnectionError("Composio didn't accept these details. Check them and try again.");
    if (status === 429) throw new ConnectionError("Composio is busy. Try again in a minute.");
    throw new ConnectionError("Composio can't be reached. Try again.");
  }
}

/** The catalog is the same for everyone, so it is read once an hour. Failures are not kept. */
const kept = new Map<string, { until: number; value: Promise<unknown> }>();
function keep<T>(key: string, load: () => Promise<T>): Promise<T> {
  const found = kept.get(key);
  if (found && found.until > Date.now()) return found.value as Promise<T>;
  if (kept.size > 300) kept.clear();
  const value = load();
  kept.set(key, { until: Date.now() + HOUR, value });
  value.catch(() => kept.delete(key));
  return value;
}

export function listApps(): Promise<App[]> {
  return keep("apps", () =>
    call(async (composio) => {
      const items = await paginate(({ cursor }) => composio.toolkits.list({ cursor, limit: 500, sort_by: "usage" })).toArray();
      return items.map((item) => ({
        slug: item.slug, name: item.name, logo: item.meta.logo, description: item.meta.description, tools: item.meta.tools_count,
        categories: item.meta.categories.map((category) => category.name), noAuth: item.no_auth ?? false,
      }));
    }),
  );
}

export function listTools(slug: string): Promise<Tool[]> {
  return keep(`tools:${slug}`, () =>
    call(async (composio) => {
      const items = await paginate(({ cursor }) => composio.tools.list({ toolkit_slug: slug, cursor, limit: 500 })).toArray();
      return items
        .filter((item) => !item.is_deprecated)
        .map((item) => ({
          slug: item.slug, name: item.name, description: item.human_description ?? item.description,
          readOnly: item.tags.includes("readOnlyHint") && !item.tags.includes("destructiveHint"),
          input: JSON.stringify(item.input_parameters ?? {}),
        }));
    }),
  );
}

/** One app and every way to connect it. Managed ways need no setup, so they come first. */
export function getApp(slug: string) {
  return keep(`app:${slug}`, () =>
    call(async (composio) => {
      const app = await composio.toolkits.retrieve(slug);
      const managed = new Set(app.composio_managed_auth_schemes ?? []);
      const details = (app.auth_config_details ?? []).filter((detail) => detail.mode !== "NO_AUTH");
      const methods: AppMethod[] = details.map((detail) => ({
        mode: detail.mode,
        label: MODE_LABEL[detail.mode] ?? detail.name,
        managed: managed.has(detail.mode),
        fields: managed.has(detail.mode)
          ? []
          : detail.fields.auth_config_creation.required.map((field) => ({ name: field.name, label: field.displayName, secret: field.is_secret ?? /secret|key|token|password/i.test(field.name) })),
      }));
      methods.sort((a, b) => Number(b.managed) - Number(a.managed) || a.fields.length - b.fields.length);
      return { slug: app.slug, name: app.name, logo: app.meta.logo, description: app.meta.description, guide: app.auth_guide_url ?? null, methods };
    }),
  );
}

/** A workspace is one Composio user, so its accounts are never mixed with another's. */
export function listAccounts(workspaceId: string, slug?: string): Promise<AppAccount[]> {
  return call(async (composio) => {
    const items = await paginate(({ cursor }) =>
      composio.connectedAccounts.list({ user_ids: [workspaceId], cursor, limit: 100, ...(slug && { toolkit_slugs: [slug] }) }),
    ).toArray();
    return items
      .filter((item) => item.user_id === workspaceId && !["INITIALIZING", "INITIATED"].includes(item.status))
      .map((item) => ({ id: item.id, app: item.toolkit.slug, status: item.status, createdAt: new Date(item.created_at) }));
  });
}

type AuthConfigParams = Parameters<Composio["authConfigs"]["create"]>[0];

/** Returns the Composio page where the person signs in to the app or enters its key. */
export async function startConnection(workspaceId: string, slug: string, mode: string, values: Record<string, string>) {
  const app = await getApp(slug);
  const method = app.methods.find((row) => row.mode === mode);
  if (!method) throw new ConnectionError("This app can't be connected this way.");
  const missing = method.fields.find((field) => !values[field.name]);
  if (missing) throw new UserError(`Enter the ${missing.label}.`);

  return call(async (composio) => {
    // Credentials one workspace enters must never be used by another, so its setup carries its ID.
    const name = method.managed ? `asbuilt ${mode}` : `asbuilt ${workspaceId} ${mode}`;
    const configs = await paginate(({ cursor }) => composio.authConfigs.list({ toolkit_slug: slug, cursor, limit: 100 })).toArray();
    let id = method.fields.length
      ? undefined // new details were entered, so an older setup must not win
      : configs.find((config) => config.name === name && config.status === "ENABLED" && config.auth_scheme === mode)?.id;
    if (!id) {
      const params = {
        toolkit: { slug },
        auth_config: method.managed
          ? { type: "use_composio_managed_auth", name }
          : { type: "use_custom_auth", name, authScheme: mode, credentials: Object.fromEntries(method.fields.map((field) => [field.name, values[field.name]])) },
      } as AuthConfigParams;
      id = (await composio.authConfigs.create(params)).auth_config.id;
    }
    const link = await composio.link.create({
      auth_config_id: id, user_id: workspaceId, callback_url: `${env.APP_URL}/connections/${encodeURIComponent(slug)}`,
    });
    if (!/^https:\/\//.test(link.redirect_url)) throw new ConnectionError("Composio can't be reached. Try again.");
    return link.redirect_url;
  });
}

export async function removeAccount(workspaceId: string, accountId: string) {
  const mine = await listAccounts(workspaceId);
  const account = mine.find((row) => row.id === accountId);
  if (!account) throw new UserError("This is no longer available.");
  await call((composio) => composio.connectedAccounts.delete(accountId));
  return account.app;
}

/** Runs one tool that only reads. Anything that could change the app is refused here, whoever asked. */
export async function readFromApp(workspaceId: string, slug: string, toolSlug: string, input: Record<string, unknown>) {
  const [tools, accounts] = await Promise.all([listTools(slug), listAccounts(workspaceId, slug)]);
  if (!tools.some((tool) => tool.slug === toolSlug && tool.readOnly)) throw new UserError("This app can't be read this way.");
  const account = accounts.find((row) => row.status === "ACTIVE");
  if (!account) throw new UserError("Connect this app first.");
  const result = await call((composio) => composio.tools.execute(toolSlug, { user_id: workspaceId, connected_account_id: account.id, arguments: input }));
  if (!result.successful) throw new UserError("The app couldn't find this. Describe it another way.");
  return result.data;
}
