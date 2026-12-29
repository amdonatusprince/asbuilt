type Params = Record<string, string | string[] | undefined>;

export function textParam(params: Params, key: string, max = 80) {
  const value = params[key];
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function pageParam(params: Params) {
  const page = Number(textParam(params, "page"));
  return Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1;
}

export function hrefWith(path: string, params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value));
  return query.size ? `${path}?${query}` : path;
}
