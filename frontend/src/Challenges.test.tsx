import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./auth";
import { bodyOf, hani, mockApi } from "./testUtils";

const loop = {
  id: 101, lang: "Python", difficulty: "easy", error_type: "Logic", title: "Off-by-one Loop", xp: 50,
  description: "Print 1 to 5", lines: ["def go():", "    for i in range(0, 5):", "        print(i)", "", "go()"],
};
const other = { ...loop, id: 202, lang: "Java", difficulty: "hard", title: "Null Pointer Hunt", xp: 120 };
const miss = { correct: false, output: "0\n1\n\n⚠️ Expected:\n1\n2", xp_gained: 0, already_solved: false, bug_line: null, fixed: null, user: null };
const hit = { ...miss, correct: true, output: "1\n2\n3\n4\n5" };

const base = () => ({
  "/auth/me": { status: 200, body: hani },
  "/challenges": { status: 200, body: [loop, other] },
  "/challenges/101": { status: 200, body: loop },
  "/challenges/101/hint": { status: 200, body: { hint: "Check where range starts" } },
});

beforeEach(() => { localStorage.setItem("debugg_token", "tok"); window.location.hash = ""; });
afterEach(() => vi.unstubAllGlobals());
const renderApp = () => render(<AuthProvider><App /></AuthProvider>);

async function fixLine() {
  await userEvent.click(await screen.findByRole("button", { name: /range\(0, 5\)/ }));
  const box = screen.getByLabelText("Edit line 2");
  await userEvent.clear(box);
  await userEvent.type(box, "    for i in range(1, 6):");
  await userEvent.click(screen.getByRole("button", { name: /Apply Fix/ }));
}

// ---------- challenge list ----------

test("the list shows every challenge and marks solved ones", async () => {
  mockApi({ ...base(), "/auth/me": { status: 200, body: { ...hani, solved_challenges: [101] } } });
  renderApp();
  expect(await screen.findByText("Off-by-one Loop")).toBeTruthy();
  expect(screen.getByText("Null Pointer Hunt")).toBeTruthy();
  expect(screen.getByText("1 of 2 solved")).toBeTruthy();
  expect(screen.getAllByLabelText("solved")).toHaveLength(1);
});

test("filters narrow the list by language and difficulty", async () => {
  mockApi(base());
  renderApp();
  await screen.findByText("Off-by-one Loop");
  await userEvent.selectOptions(screen.getByLabelText("Language"), "Java");
  expect(screen.queryByText("Off-by-one Loop")).toBeNull();
  expect(screen.getByText("Null Pointer Hunt")).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Language"), "");
  await userEvent.selectOptions(screen.getByLabelText("Difficulty"), "easy");
  expect(screen.queryByText("Null Pointer Hunt")).toBeNull();
});

test("clicking a card opens that challenge", async () => {
  mockApi(base());
  renderApp();
  await userEvent.click(await screen.findByText("Off-by-one Loop"));
  expect(await screen.findByRole("button", { name: /range\(0, 5\)/ })).toBeTruthy();
  expect(window.location.hash).toBe("#/challenge/101");
});

test("a challenge link works after a page refresh", async () => {
  window.location.hash = "#/challenge/101";
  mockApi(base());
  renderApp();
  expect(await screen.findByRole("button", { name: /range\(0, 5\)/ })).toBeTruthy();
});

test("an unknown challenge shows the server's error", async () => {
  window.location.hash = "#/challenge/999";
  mockApi({ ...base(), "/challenges/999": { status: 404, body: { detail: "Challenge not found" } } });
  renderApp();
  expect((await screen.findByRole("alert")).textContent).toBe("Challenge not found");
});

// ---------- challenge page ----------

test("click a line, edit it, apply the fix", async () => {
  window.location.hash = "#/challenge/101";
  mockApi(base());
  renderApp();
  await fixLine();
  expect(screen.getByRole("button", { name: /range\(1, 6\)/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /range\(0, 5\)/ })).toBeNull();
  expect(screen.queryByLabelText("Edit line 2")).toBeNull(); // editor closes after applying
});

test("Run sends the edited lines; Submit stays locked until a run succeeds", async () => {
  window.location.hash = "#/challenge/101";
  let correct = false;
  const fetchMock = mockApi({ ...base(), "POST /challenges/101/run": () => ({ status: 200, body: correct ? hit : miss }) });
  renderApp();
  const submit = await screen.findByRole("button", { name: /Submit Solution/ });
  expect((submit as HTMLButtonElement).disabled).toBe(true);

  await userEvent.click(screen.getByRole("button", { name: /Run Code/ }));
  expect((await screen.findByText(/Expected/)).textContent).toContain("0");
  expect((submit as HTMLButtonElement).disabled).toBe(true); // wrong output keeps it locked

  await fixLine();
  correct = true;
  await userEvent.click(screen.getByRole("button", { name: /Run Code/ }));
  await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false));
  expect(bodyOf(fetchMock, "/run", 1).lines[1]).toBe("    for i in range(1, 6):");
});

test("Submit scores it: celebration appears and the header XP updates", async () => {
  window.location.hash = "#/challenge/101";
  const solved = { ...hani, xp: 50, solved: 1, streak: 1, solved_challenges: [101] };
  mockApi({
    ...base(),
    "POST /challenges/101/run": { status: 200, body: hit },
    "POST /challenges/101/solve": { status: 200, body: { ...hit, xp_gained: 50, bug_line: 1, fixed: "    for i in range(1, 6):", user: solved } },
  });
  renderApp();
  await fixLine();
  await userEvent.click(screen.getByRole("button", { name: /Run Code/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Submit Solution/ }));

  expect(await screen.findByText(/Bug Squashed/)).toBeTruthy();
  expect(screen.getByText(/\+50 XP earned/)).toBeTruthy();
  expect(document.querySelector(".topbar")?.textContent).toContain("50 XP");
  // after submitting, the fixed line is highlighted and further editing is off
  expect(document.querySelector(".code-line.correct")?.textContent).toContain("range(1, 6)");
});

test("solving an already-solved challenge says no extra XP", async () => {
  window.location.hash = "#/challenge/101";
  mockApi({
    ...base(),
    "POST /challenges/101/run": { status: 200, body: hit },
    "POST /challenges/101/solve": { status: 200, body: { ...hit, already_solved: true, bug_line: 1, fixed: "x", user: hani } },
  });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Submit Solution/ }));
  expect(await screen.findByText(/no extra XP/)).toBeTruthy();
});

test("the hint is fetched on demand and can be hidden", async () => {
  window.location.hash = "#/challenge/101";
  const fetchMock = mockApi(base());
  renderApp();
  expect(fetchMock.mock.calls.some(([u]) => u.endsWith("/hint"))).toBe(false); // not loaded up front
  await userEvent.click(await screen.findByRole("button", { name: /Show Hint/ }));
  expect(await screen.findByText("Check where range starts")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: /Hide Hint/ }));
  expect(screen.queryByText("Check where range starts")).toBeNull();
});

test("a server rejection while running is shown to the user", async () => {
  window.location.hash = "#/challenge/101";
  mockApi({ ...base(), "POST /challenges/101/run": { status: 422, body: { detail: "Only the buggy line may be changed" } } });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  expect(await screen.findByText(/Only the buggy line may be changed/)).toBeTruthy();
  expect((screen.getByRole("button", { name: /Submit Solution/ }) as HTMLButtonElement).disabled).toBe(true);
});
