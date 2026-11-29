import { vi } from "vitest";
import type { User } from "./api";

export const hani: User = {
  id: 1, name: "Hani", email: "hani@example.com", avatar: "🚀", role: "user",
  xp: 0, solved: 0, streak: 0, last_solved_date: null, solved_challenges: [],
};

type Route = { status: number; body: unknown };

/** Fake fetch. Keys are "/path" (any method) or "POST /path" (a specific method). */
export function mockApi(routes: Record<string, Route | ((body: unknown) => Route)>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const method = init?.method ?? "GET";
    const found = routes[`${method} ${path}`] ?? routes[path];
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const r = typeof found === "function" ? found(body) : found ?? { status: 404, body: { detail: "Not Found" } };
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The JSON body sent in the n-th call whose path matches. */
export function bodyOf(fetchMock: ReturnType<typeof mockApi>, path: string, n = 0) {
  const calls = fetchMock.mock.calls.filter(([u]) => u.endsWith(path));
  return JSON.parse(String(calls[n][1]?.body));
}
