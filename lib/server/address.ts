import { isIPv4, isIPv6 } from "node:net";

/** One visitor usually controls a whole IPv6 /64, so those count as one address. */
export function visitorAddress(forwardedFor: string | null) {
  // The last entry is the one our own proxy added. Earlier ones can be made up.
  const address = forwardedFor?.split(",").at(-1)?.trim() ?? "";
  if (isIPv4(address)) return address;
  if (!isIPv6(address)) return null;
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [left, right = ""] = address.toLowerCase().split("::");
  const start = left ? left.split(":") : [];
  const end = right ? right.split(":") : [];
  const groups = address.includes("::") ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end] : start;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}
