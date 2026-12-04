import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./auth";
import { hani, mockApi } from "./testUtils";

const row = (rank: number, name: string, xp: number, extra: object = {}) =>
  ({ rank, id: rank, name, avatar: "🚀", xp, solved: rank, streak: rank, is_you: false, ...extra });

const board = (over: object = {}) => ({
  entries: [row(1, "Asha", 300), row(2, "Ben", 200), row(3, "Cara", 150), row(4, "Hani", 50, { id: 99, is_you: true })],
  me: row(4, "Hani", 50, { id: 99, is_you: true }),
  total_players: 4,
  ...over,
});
const routes = (b = board()) => ({
  "/auth/me": { status: 200, body: hani },
  "/challenges": { status: 200, body: [] },
  "/leaderboard": { status: 200, body: b },
});

beforeEach(() => { localStorage.clear(); localStorage.setItem("debugg_token", "tok"); window.location.hash = "#/leaderboard"; });
afterEach(() => vi.unstubAllGlobals());
const renderApp = () => render(<AuthProvider><App /></AuthProvider>);
const table = async () => within(await screen.findByRole("table", { name: "leaderboard" }));

test("shows every player with XP, solved count and streak", async () => {
  mockApi(routes());
  renderApp();
  const t = await table();
  expect(t.getAllByRole("row")).toHaveLength(5); // header + 4 players
  const asha = t.getByText(/Asha/).closest("tr")!;
  expect(asha.textContent).toContain("300");
  expect(asha.textContent).toContain("🔥 1");
  expect(screen.getByText("4 players")).toBeTruthy();
});

test("the top three get medals and everyone else a number", async () => {
  mockApi(routes());
  renderApp();
  const t = await table();
  expect(t.getByLabelText("rank 1").textContent).toBe("🥇");
  expect(t.getByLabelText("rank 2").textContent).toBe("🥈");
  expect(t.getByLabelText("rank 3").textContent).toBe("🥉");
  expect(t.getByLabelText("rank 4").textContent).toBe("4");
});

test("your own row is highlighted and marked", async () => {
  mockApi(routes());
  renderApp();
  const t = await table();
  const mine = t.getByText(/Hani/).closest("tr")!;
  expect(mine.className).toBe("you");
  expect(mine.getAttribute("aria-current")).toBe("true");
  expect(mine.textContent).toContain("(you)");
  expect(t.getByText(/Asha/).closest("tr")!.className).toBe("");
});

test("when you are outside the list your rank is shown below a gap", async () => {
  mockApi(routes(board({
    entries: [row(1, "Asha", 300), row(2, "Ben", 200)],
    me: row(57, "Hani", 5, { id: 99, is_you: true }),
    total_players: 120,
  })));
  renderApp();
  const t = await table();
  expect(t.getByLabelText("rank 57")).toBeTruthy();
  expect(t.getByText("⋮")).toBeTruthy();
  expect(t.getByText(/Hani/).closest("tr")!.className).toBe("you");
  expect(screen.getByText("120 players")).toBeTruthy();
});

test("no gap and no duplicate row when you are already in the list", async () => {
  mockApi(routes());
  renderApp();
  const t = await table();
  expect(t.queryByText("⋮")).toBeNull();
  expect(t.getAllByText(/Hani/)).toHaveLength(1);
});

test("a developer account sees a note instead of a rank", async () => {
  mockApi(routes(board({ entries: [row(1, "Asha", 300)], me: null, total_players: 1 })));
  renderApp();
  await table();
  expect(screen.getByText("Developer accounts are not ranked.")).toBeTruthy();
  expect(screen.getByText("1 player")).toBeTruthy(); // singular
});

test("an empty board invites you to be first", async () => {
  mockApi(routes(board({ entries: [], me: row(1, "Hani", 0, { is_you: true }), total_players: 0 })));
  renderApp();
  expect(await screen.findByText(/Solve a challenge to be first/)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

test("a server error is shown instead of an empty page", async () => {
  mockApi({ ...routes(), "/leaderboard": { status: 500, body: { detail: "Something went wrong" } } });
  renderApp();
  expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong");
});

test("the top bar links navigate between the pages and mark the current one", async () => {
  mockApi(routes());
  renderApp();
  await table();
  const nav = within(screen.getByRole("navigation", { name: "Main" }));
  expect(nav.getByText("Leaderboard").getAttribute("aria-current")).toBe("page");
  expect(nav.getByText("Challenges").getAttribute("aria-current")).toBeNull();

  await userEvent.click(nav.getByText("Challenges"));
  expect(await screen.findByRole("heading", { name: "Challenges" })).toBeTruthy();
  expect(nav.getByText("Challenges").getAttribute("aria-current")).toBe("page");

  await userEvent.click(nav.getByText("Leaderboard"));
  await table();
  expect(window.location.hash).toBe("#/leaderboard");
});

test("the board is fetched again each time you open it, so a fresh solve is counted", async () => {
  const fetchMock = mockApi(routes());
  renderApp();
  await table();
  await userEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByText("Challenges"));
  await screen.findByRole("heading", { name: "Challenges" });
  await userEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByText("Leaderboard"));
  await table();
  expect(fetchMock.mock.calls.filter(([u]) => u.endsWith("/leaderboard"))).toHaveLength(2);
});
