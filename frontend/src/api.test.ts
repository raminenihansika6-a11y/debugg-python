import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, request, setToken } from "./api";

const reply = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test("sends the stored token as a Bearer header", async () => {
  const fetchMock = reply(200, { ok: true });
  vi.stubGlobal("fetch", fetchMock);
  setToken("abc123");
  await request("/auth/me");
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer abc123");
});

test("sends no Authorization header when logged out", async () => {
  const fetchMock = reply(200, {});
  vi.stubGlobal("fetch", fetchMock);
  await request("/challenges");
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
});

test("posts JSON when a body is given", async () => {
  const fetchMock = reply(200, {});
  vi.stubGlobal("fetch", fetchMock);
  await request("/auth/login", { body: { email: "a@b.com", password: "x" } });
  const [, init] = fetchMock.mock.calls[0];
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body)).toEqual({ email: "a@b.com", password: "x" });
});

test("turns a string error detail into an ApiError message", async () => {
  vi.stubGlobal("fetch", reply(401, { detail: "Invalid email or password" }));
  await expect(request("/auth/login", { body: {} })).rejects.toMatchObject({
    status: 401,
    message: "Invalid email or password",
  });
});

test("turns FastAPI validation errors (a list) into readable text", async () => {
  const detail = [{ msg: "String should have at least 6 characters" }, { msg: "Value is not a valid email" }];
  vi.stubGlobal("fetch", reply(422, { detail }));
  await expect(request("/auth/register", { body: {} })).rejects.toThrow(
    "String should have at least 6 characters; Value is not a valid email"
  );
});

test("reports an unreachable server with status 0", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
  const err = (await request("/health").catch((e: unknown) => e)) as ApiError;
  expect(err).toBeInstanceOf(ApiError);
  expect(err.status).toBe(0);
  expect(err.message).toMatch(/back-end running/);
});
