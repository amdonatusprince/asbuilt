import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as s from "@/db/schema";
import type { CurrentUser } from "@/lib/server/session";
import { control, mails, smtp } from "./fake-smtp";

/** Each browser keeps its own cookies. */
let jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: ({ name }: { name: string }) => void jar.delete(name),
  }),
}));

let db: typeof import("@/db").db;
let codes: typeof import("@/lib/server/codes");
let team: typeof import("@/lib/server/team");
let work: typeof import("@/lib/server/work");
beforeAll(async () => {
  await new Promise<void>((done) => smtp.listen(0, "127.0.0.1", done));
  vi.stubEnv("SMTP_URL", `smtp://127.0.0.1:${(smtp.address() as AddressInfo).port}`);
  vi.stubEnv("EMAIL_FROM", "Asbuilt <test@example.com>");
  vi.spyOn(console, "error").mockImplementation(() => {});
  ({ db } = await import("@/db"));
  codes = await import("@/lib/server/codes");
  team = await import("@/lib/server/team");
  work = await import("@/lib/server/work");
});
afterAll(() => { smtp.close(); vi.unstubAllEnvs(); });
beforeEach(() => { jar = new Map(); mails.length = 0; control.refuse = false; });

const address = () => `${crypto.randomUUID()}@example.com`;
const sentCode = () => mails.at(-1)!.text.match(/\b\d{6}\b/)![0];
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
const signup = (email: string) => codes.sendSignupCode({ email, workspace: "Firm", name: "Lead", passwordHash: "x" });
async function lead() {
  const email = address();
  const id = await work.createWorkspace({ workspace: "Firm", name: "Lead", email, passwordHash: "x" });
  const [row] = await db.select().from(s.users).where(eq(s.users.id, id));
  return { id, name: row.name, role: row.role, workspaceId: row.workspaceId, workspaceName: "Firm", email } satisfies CurrentUser & { email: string };
}
async function join(user: CurrentUser, role: "engineer" | "lead" = "engineer") {
  const email = address();
  await team.invite(user, { email, role });
  const token = mails.at(-1)!.text.match(/\/join\/([\w-]+)/)![1];
  const id = await team.acceptInvite(token, "Member", "y");
  return { ...user, id, name: "Member", role, email, token };
}

describe("confirming an email", () => {
  it("creates nothing until the code is right, and takes each code once", async () => {
    const email = address();
    await signup(email);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(email);
    expect(await db.select().from(s.users).where(eq(s.users.email, email))).toHaveLength(0);
    await expect(codes.checkCode("signup", wrong(sentCode()))).rejects.toThrow("The code is wrong.");
    const kept = new Map(jar);
    expect((await codes.checkCode("signup", sentCode())).signup).toMatchObject({ workspace: "Firm" });
    jar = kept;
    await expect(codes.checkCode("signup", sentCode())).rejects.toThrow("expired");
  });
  it("refuses a code asked for in another browser", async () => {
    const email = address();
    await signup(email);
    const mine = jar;
    jar = new Map();
    await signup(email);
    const theirs = sentCode();
    const swap = jar;
    jar = mine;
    if (theirs !== mails[0].text.match(/\b\d{6}\b/)![0]) await expect(codes.checkCode("signup", theirs)).rejects.toThrow("wrong");
    jar = swap;
    await codes.checkCode("signup", theirs);
  });
  it("stops guessing after five attempts, even at the same moment", async () => {
    await signup(address());
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => codes.checkCode("signup", wrong(sentCode()))));
    expect(results.filter((row) => row.status === "rejected" && /wrong/.test(String(row.reason)))).toHaveLength(codes.MAX_ATTEMPTS);
    await expect(codes.checkCode("signup", sentCode())).rejects.toThrow("expired");
  });
  it("refuses an old code, and a code made for something else", async () => {
    const email = address();
    await signup(email);
    await expect(codes.checkCode("reset", sentCode())).rejects.toThrow("expired");
    await db.update(s.emailCodes).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(s.emailCodes.email, email));
    await expect(codes.checkCode("signup", sentCode())).rejects.toThrow("expired");
  });
  it("replaces the old code when a new one is sent", async () => {
    await signup(address());
    const first = sentCode();
    await codes.resendCode();
    if (first !== sentCode()) await expect(codes.checkCode("signup", first)).rejects.toThrow("wrong");
    await codes.checkCode("signup", sentCode());
  });
  it("tells only the owner that an email already has an account", async () => {
    const { email } = await lead();
    await signup(email);
    expect(mails[0].text).toContain("already has an account");
    expect(mails[0].text).not.toMatch(/\b\d{6}\b/);
    expect(await codes.pendingEmail("signup")).toBe(email);
  });
  it("limits how many codes an address can be sent", async () => {
    const email = address();
    for (let sent = 0; sent < 5; sent += 1) await signup(email);
    await expect(signup(email)).rejects.toThrow("Too many attempts");
    expect(mails).toHaveLength(5);
  });
  it("reports a mail service that refuses", async () => {
    control.refuse = true;
    await expect(signup(address())).rejects.toThrow("couldn't be sent");
  });
});

describe("recovering a password", () => {
  it("changes the password and signs out every device", async () => {
    const user = await lead();
    await db.insert(s.sessions).values({ tokenHash: crypto.randomUUID(), userId: user.id, expiresAt: new Date(Date.now() + 60_000) });
    await (await codes.sendResetCode(user.email))();
    const row = await codes.checkCode("reset", sentCode());
    await team.setPassword(row.userId!, row.email, "new");
    expect((await db.select().from(s.users).where(eq(s.users.id, user.id)))[0].passwordHash).toBe("new");
    expect(await db.select().from(s.sessions).where(eq(s.sessions.userId, user.id))).toHaveLength(0);
  });
  it("looks the same for an unknown email, and sends nothing", async () => {
    await (await codes.sendResetCode(address()))();
    expect(mails).toHaveLength(0);
    expect(await codes.pendingEmail("reset")).toBeTruthy();
    await expect(codes.checkCode("reset", "000000")).rejects.toThrow("The code is wrong.");
  });
});

describe("team", () => {
  it("lets several people join by invite, once each", async () => {
    const user = await lead();
    const members = [await join(user), await join(user), await join(user, "lead")];
    expect((await team.listTeam(user, 1)).total).toBe(4);
    await expect(team.acceptInvite(members[0].token, "Again", "y")).rejects.toThrow("no longer works");
    await expect(team.invite(user, { email: members[0].email, role: "engineer" })).rejects.toThrow("already in the workspace");
  });
  it("replaces the old link when someone is invited again, and drops expired ones", async () => {
    const user = await lead();
    const email = address();
    await team.invite(user, { email, role: "engineer" });
    const old = mails[0].text.match(/\/join\/([\w-]+)/)![1];
    await team.invite(user, { email, role: "engineer" });
    const now = mails[1].text.match(/\/join\/([\w-]+)/)![1];
    expect(await team.getInvite(old)).toBeNull();
    expect(await team.getInvite(now)).toMatchObject({ email, workspace: "Firm" });
    await db.update(s.invites).set({ expiresAt: new Date(0) }).where(eq(s.invites.email, email));
    expect(await team.getInvite(now)).toBeNull();
    await expect(team.acceptInvite(now, "Late", "y")).rejects.toThrow("no longer works");
  });
  it("keeps team changes with leads of the same workspace", async () => {
    const user = await lead();
    const member = await join(user);
    const stranger = await lead();
    const target = { memberId: member.id, role: "lead" as const };
    for (const act of [() => team.invite(member, { email: address(), role: "lead" }), () => team.changeRole(member, target), () => team.removeMember(member, user.id)]) {
      await expect(act()).rejects.toThrow("Only a lead");
    }
    await expect(team.changeRole(stranger, target)).rejects.toThrow("no longer available");
    await expect(team.removeMember(stranger, member.id)).rejects.toThrow("no longer available");
    await team.invite(user, { email: address(), role: "engineer" });
    const { invites } = await team.listTeam(user, 1);
    await expect(team.cancelInvite(stranger, invites[0].id)).rejects.toThrow("no longer available");
  });
  it("never leaves a workspace without a lead, even when two act at once", async () => {
    const one = await lead();
    const two = await join(one, "lead");
    await expect(team.removeMember(one, one.id)).rejects.toThrow("another lead");
    const results = await Promise.allSettled([team.changeRole(one, { memberId: two.id, role: "engineer" }), team.changeRole(two, { memberId: one.id, role: "engineer" })]);
    expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
  });
  it("ends access at once when someone is removed, and frees their email", async () => {
    const user = await lead();
    const member = await join(user);
    await db.insert(s.sessions).values({ tokenHash: crypto.randomUUID(), userId: member.id, expiresAt: new Date(Date.now() + 60_000) });
    await team.removeMember(user, member.id);
    expect(await db.select().from(s.sessions).where(eq(s.sessions.userId, member.id))).toHaveLength(0);
    expect((await db.select().from(s.users).where(eq(s.users.id, member.id)))[0]).toMatchObject({ name: "Member", email: null, passwordHash: null });
    await work.createWorkspace({ workspace: "Own", name: "Member", email: member.email, passwordHash: "z" });
  });
  it("keeps no invite when its email could not be sent", async () => {
    const user = await lead();
    control.refuse = true;
    await expect(team.invite(user, { email: address(), role: "engineer" })).rejects.toThrow("couldn't be sent");
    expect((await team.listTeam(user, 1)).invites).toHaveLength(0);
  });
});
