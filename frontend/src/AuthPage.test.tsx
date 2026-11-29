import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./auth";

const user = {
  id: 1, name: "Hani", email: "hani@example.com", avatar: "🚀", role: "user" as const,
  xp: 50, solved: 1, streak: 1, last_solved_date: null, solved_challenges: [101],
};

function mockApi(routes: Record<string, { status: number; body: unknown }>) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const r = routes[path] ?? { status: 404, body: { detail: "Not Found" } };
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const renderApp = () => render(<AuthProvider><App /></AuthProvider>);

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test("shows the login form when logged out", () => {
  mockApi({});
  renderApp();
  expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
  expect(screen.queryByLabelText("Name")).toBeNull();
});

test("logging in stores the token and shows the home screen", async () => {
  const fetchMock = mockApi({ "/auth/login": { status: 200, body: { access_token: "tok", token_type: "bearer", user } } });
  renderApp();
  await userEvent.type(screen.getByLabelText("Email"), "hani@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "secret123");
  await userEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect(await screen.findByText(/Hi, Hani!/)).toBeTruthy();
  expect(localStorage.getItem("debugg_token")).toBe("tok");
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email: "hani@example.com", password: "secret123" });
});

test("a wrong password shows the server's message and stays on the form", async () => {
  mockApi({ "/auth/login": { status: 401, body: { detail: "Invalid email or password" } } });
  renderApp();
  await userEvent.type(screen.getByLabelText("Email"), "hani@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "wrong-pass");
  await userEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect((await screen.findByRole("alert")).textContent).toBe("Invalid email or password");
  expect(localStorage.getItem("debugg_token")).toBeNull();
});

test("sign up asks for a name and posts it", async () => {
  const fetchMock = mockApi({ "/auth/register": { status: 201, body: { access_token: "tok", token_type: "bearer", user } } });
  renderApp();
  await userEvent.click(screen.getByRole("button", { name: /Create an account/ }));
  await userEvent.type(screen.getByLabelText("Name"), "Hani");
  await userEvent.type(screen.getByLabelText("Email"), "hani@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "secret123");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByText(/Hi, Hani!/)).toBeTruthy();
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ name: "Hani", email: "hani@example.com", password: "secret123" });
});

test("a stored token restores the session on page load", async () => {
  localStorage.setItem("debugg_token", "tok");
  mockApi({ "/auth/me": { status: 200, body: user } });
  renderApp();
  expect(await screen.findByText(/Hi, Hani!/)).toBeTruthy();
});

test("an expired token is cleared and the login form is shown", async () => {
  localStorage.setItem("debugg_token", "expired");
  mockApi({ "/auth/me": { status: 401, body: { detail: "Not authenticated" } } });
  renderApp();
  expect(await screen.findByRole("button", { name: "Log in" })).toBeTruthy();
  await waitFor(() => expect(localStorage.getItem("debugg_token")).toBeNull());
});

test("log out returns to the login form and clears the token", async () => {
  localStorage.setItem("debugg_token", "tok");
  mockApi({ "/auth/me": { status: 200, body: user } });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(await screen.findByRole("button", { name: "Log in" })).toBeTruthy();
  expect(localStorage.getItem("debugg_token")).toBeNull();
});
