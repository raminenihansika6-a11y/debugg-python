import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./auth";
import { bodyOf, hani, mockApi } from "./testUtils";

vi.mock("./CodeEditor"); // use src/__mocks__/CodeEditor.tsx (a textarea) for these page tests

const problem = {
  id: 1001, kind: "dsa", topic: "Binary Search", lang: "Python", difficulty: "easy", error_type: "Binary Search",
  title: "First Occurrence", xp: 60, description: "Print the FIRST index of the target.\n\nInput: n, list, target",
  lines: ["def f(a, t):", "    return a.index(t)", "print(f([1], 1))"],
  samples: [{ input: "5\n1 3 5 7 9\n7\n", expected: "3" }, { input: "6\n1 2 2 2 2 3\n2\n", expected: "1" }],
};
const sampleFail = { index: 2, visible: true, verdict: "wrong_answer", input: "6\n1 2 2 2 2 3\n2\n", expected: "1", actual: "2" };
const samplePass = { index: 1, visible: true, verdict: "passed", input: "x", expected: "3", actual: "3" };
const samplePass2 = { ...samplePass, index: 2 }; // the server numbers tests 1, 2, 3...: keep fixtures unique too
const hidden = (index: number, verdict: string) => ({ index, visible: false, verdict, input: null, expected: null, actual: null });
const base = { xp_gained: 0, already_solved: false, bug_line: null, fixed: null, user: null };

const routes = () => ({
  "/auth/me": { status: 200, body: hani },
  "/challenges": { status: 200, body: [problem] },
  "/challenges/1001": { status: 200, body: problem },
});

beforeEach(() => { localStorage.clear(); localStorage.setItem("debugg_token", "tok"); window.location.hash = "#/challenge/1001"; });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const renderApp = () => render(<AuthProvider><App /></AuthProvider>);

test("the list shows a problem's topic", async () => {
  window.location.hash = "";
  mockApi(routes());
  renderApp();
  await screen.findByText("First Occurrence");
  expect(within(document.querySelector(".grid") as HTMLElement).getByText("Binary Search")).toBeTruthy(); // on the card
});

test("a DSA problem shows its statement, the sample tests and DSA-specific instructions", async () => {
  mockApi(routes());
  renderApp();
  expect(await screen.findByText(/Print the FIRST index/)).toBeTruthy();
  expect(screen.getByText("Sample 1")).toBeTruthy();
  expect(screen.getByText("Sample 2")).toBeTruthy();
  expect(document.body.textContent).toContain("including hidden ones");
  expect(document.body.textContent).not.toContain("Click the buggy line");
});

const editor = () => screen.getByLabelText("Code editor") as HTMLTextAreaElement;
const CODE = problem.lines.join("\n");

test("a DSA problem opens in the code editor with the starting code, not the click-a-line view", async () => {
  mockApi(routes());
  renderApp();
  await screen.findByLabelText("Code editor");
  expect(editor().value).toBe(CODE);
  expect(document.querySelector(".code-line")).toBeNull();
  expect(document.body.textContent).toContain("Edit the code below");
});

test("Run and Submit send exactly what is in the editor, however many lines", async () => {
  const fetchMock = mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: true, output: "✅", tests: [samplePass] } },
  });
  renderApp();
  await screen.findByLabelText("Code editor");
  const fixed = "import sys\n\ndef f(a, t):\n    ans = -1\n    return ans\n\nprint(f([1], 1))";
  fireEvent.change(editor(), { target: { value: fixed } });
  await userEvent.click(screen.getByRole("button", { name: /Run Code/ }));
  await screen.findByRole("list", { name: "test results" });
  expect(bodyOf(fetchMock, "/run").lines).toEqual(fixed.split("\n")); // 7 lines now, was 3
});

test("editing the code clears the old results and locks Submit again", async () => {
  mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: true, output: "✅ All 2 tests passed", tests: [samplePass, samplePass2] } },
  });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  const submit = screen.getByRole("button", { name: /Submit Solution/ }) as HTMLButtonElement;
  await waitFor(() => expect(submit.disabled).toBe(false));

  fireEvent.change(editor(), { target: { value: CODE + "\n# changed" } });
  expect(submit.disabled).toBe(true);
  expect(screen.queryByRole("list", { name: "test results" })).toBeNull();
  expect(screen.queryByText(/All 2 tests passed/)).toBeNull();
});

test("after a successful Submit the editor becomes read-only", async () => {
  mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: true, output: "✅", tests: [samplePass] } },
    "POST /challenges/1001/solve": { status: 200, body: { ...base, correct: true, output: "✅", xp_gained: 60, user: hani, tests: [samplePass] } },
  });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  expect(editor().readOnly).toBe(false);
  await userEvent.click(await screen.findByRole("button", { name: /Submit Solution/ }));
  await screen.findByText(/Bug Squashed/);
  expect(editor().readOnly).toBe(true);
});

test("toy challenges still use the click-a-line view, with no code editor", async () => {
  window.location.hash = "#/challenge/101";
  const toy = { ...problem, id: 101, kind: "snippet", topic: null, title: "Toy Loop", samples: [] };
  mockApi({ ...routes(), "/challenges/101": { status: 200, body: toy } });
  renderApp();
  await screen.findByText("Toy Loop");
  expect(screen.queryByLabelText("Code editor")).toBeNull();
  expect(document.querySelectorAll(".code-line")).toHaveLength(3);
  expect(document.body.textContent).toContain("Click the buggy line");
});

test("Run shows per-test results; a failing sample shows its input, expected and actual output", async () => {
  const fetchMock = mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: false, output: "❌ Passed 1/2 tests. First failure: sample test 2 — wrong answer", tests: [samplePass, sampleFail] } },
  });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  const list = await screen.findByRole("list", { name: "test results" });
  expect(within(list).getByText(/Test 1 \(sample\)/)).toBeTruthy();
  expect(within(list).getByText(/Test 2 \(sample\) — wrong answer/)).toBeTruthy();
  expect(list.textContent).toContain("Expected: 1");
  expect(list.textContent).toContain("Got: 2");
  expect(bodyOf(fetchMock, "/run").lines).toHaveLength(3);
  expect((screen.getByRole("button", { name: /Submit Solution/ }) as HTMLButtonElement).disabled).toBe(true);
});

test("a failing hidden test shows only its verdict, never any data", async () => {
  mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: true, output: "✅ All 2 tests passed", tests: [samplePass, samplePass2] } },
    "POST /challenges/1001/solve": { status: 200, body: { ...base, correct: false, output: "❌ Passed 3/4 tests. First failure: hidden test 2 — wrong answer", tests: [samplePass, samplePass2, hidden(3, "passed"), hidden(4, "wrong_answer")] } },
  });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Submit Solution/ }));

  const list = await screen.findByRole("list", { name: "test results" });
  await waitFor(() => expect(within(list).getByText(/Test 4 \(hidden\) — wrong answer/)).toBeTruthy());
  expect(list.textContent).not.toContain("Input:");
  expect(list.textContent).not.toContain("Expected:");
  expect(screen.queryByText(/Bug Squashed/)).toBeNull();
});

test("Submit with all tests passing celebrates, lists every test and updates XP", async () => {
  const solved = { ...hani, xp: 60, solved: 1, streak: 1, solved_challenges: [1001] };
  mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: true, output: "✅", tests: [samplePass] } },
    "POST /challenges/1001/solve": { status: 200, body: { ...base, correct: true, output: "✅ All 3 tests passed", xp_gained: 60, user: solved, tests: [samplePass, samplePass2, hidden(3, "passed")] } },
  });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Submit Solution/ }));
  expect(await screen.findByText(/\+60 XP earned/)).toBeTruthy();
  expect(screen.getByText(/Test 3 \(hidden\)/)).toBeTruthy();
  expect(document.querySelector(".topbar")?.textContent).toContain("60 XP");
});

test("when the code runner is down the user sees the message and can retry", async () => {
  mockApi({ ...routes(), "POST /challenges/1001/run": { status: 503, body: { detail: "The code runner is unavailable right now. Please try again." } } });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /Run Code/ }));
  expect(await screen.findByText(/code runner is unavailable/)).toBeTruthy();
  expect((screen.getByRole("button", { name: /Run Code/ }) as HTMLButtonElement).disabled).toBe(false);
});

test("the topic filter lists the topics that exist and narrows the list", async () => {
  window.location.hash = "";
  const trees = { ...problem, id: 1009, title: "Tree Depth", topic: "Trees" };
  const toy = { ...problem, id: 101, kind: "snippet", topic: null, title: "Toy Loop", lang: "Python" };
  mockApi({ ...routes(), "/challenges": { status: 200, body: [problem, trees, toy] } });
  renderApp();
  await screen.findByText("Tree Depth");
  const select = screen.getByLabelText("Topic") as HTMLSelectElement;
  expect([...select.options].map((o) => o.text)).toEqual(["All topics", "Binary Search", "Trees"]); // sorted, no empty entries

  await userEvent.selectOptions(select, "Trees");
  expect(screen.getByText("Tree Depth")).toBeTruthy();
  expect(screen.queryByText("First Occurrence")).toBeNull();
  expect(screen.queryByText("Toy Loop")).toBeNull();
  await userEvent.selectOptions(select, "");
  expect(screen.getByText("Toy Loop")).toBeTruthy();
});

test("without any topics (only toy challenges) there is no topic filter", async () => {
  window.location.hash = "";
  const toy = { ...problem, id: 101, kind: "snippet", topic: null, title: "Toy Loop" };
  mockApi({ ...routes(), "/challenges": { status: 200, body: [toy] } });
  renderApp();
  await screen.findByText("Toy Loop");
  expect(screen.queryByLabelText("Topic")).toBeNull();
});


// ---------------- drafts and Reset ----------------

const DRAFT_KEY = "debugg_draft_1_1001";
const mine = CODE + "\n# my work";
const askYes = (yes: boolean) => vi.spyOn(window, "confirm").mockReturnValue(yes);

test("typing saves a draft; leaving and coming back restores it with a notice", async () => {
  mockApi(routes());
  renderApp();
  await screen.findByLabelText("Code editor");
  fireEvent.change(editor(), { target: { value: mine } });
  expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!).code).toBe(mine);

  await userEvent.click(screen.getByRole("button", { name: /Back/ }));
  await userEvent.click(await screen.findByText("First Occurrence"));
  await screen.findByLabelText("Code editor");
  expect(editor().value).toBe(mine);
  expect(screen.getByText("Restored your saved draft.")).toBeTruthy();
});

test("a draft survives a full page reload", async () => {
  mockApi(routes());
  const first = renderApp();
  await screen.findByLabelText("Code editor");
  fireEvent.change(editor(), { target: { value: mine } });
  first.unmount();

  renderApp();
  await screen.findByLabelText("Code editor");
  expect(editor().value).toBe(mine);
});

test("the notice goes away once you keep typing", async () => {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ code: mine, start: CODE }));
  mockApi(routes());
  renderApp();
  await screen.findByText("Restored your saved draft.");
  fireEvent.change(editor(), { target: { value: mine + "!" } });
  expect(screen.queryByText("Restored your saved draft.")).toBeNull();
});

test("another account on the same browser does not get your draft", async () => {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ code: mine, start: CODE }));
  mockApi({ ...routes(), "/auth/me": { status: 200, body: { ...hani, id: 2 } } });
  renderApp();
  await screen.findByLabelText("Code editor");
  expect(editor().value).toBe(CODE);
  expect(screen.queryByText("Restored your saved draft.")).toBeNull();
});

test("a draft made for an older version of the problem is ignored", async () => {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ code: "old work", start: "an older starting code" }));
  mockApi(routes());
  renderApp();
  await screen.findByLabelText("Code editor");
  expect(editor().value).toBe(CODE);
});

test("changing the code back to the starting code leaves no draft behind", async () => {
  mockApi(routes());
  renderApp();
  await screen.findByLabelText("Code editor");
  fireEvent.change(editor(), { target: { value: mine } });
  expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();
  fireEvent.change(editor(), { target: { value: CODE } });
  expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
});

test("Reset only appears once the code differs from the starting code", async () => {
  mockApi(routes());
  renderApp();
  await screen.findByLabelText("Code editor");
  expect(screen.queryByRole("button", { name: /Reset/ })).toBeNull();
  fireEvent.change(editor(), { target: { value: mine } });
  expect(screen.getByRole("button", { name: /Reset to starting code/ })).toBeTruthy();
});

test("Reset restores the starting code, deletes the draft and clears old results", async () => {
  const ask = askYes(true);
  mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: true, output: "✅ All 2 tests passed", tests: [samplePass, samplePass2] } },
  });
  renderApp();
  await screen.findByLabelText("Code editor");
  fireEvent.change(editor(), { target: { value: mine } });
  await userEvent.click(screen.getByRole("button", { name: /Run Code/ }));
  await screen.findByRole("list", { name: "test results" });

  await userEvent.click(screen.getByRole("button", { name: /Reset to starting code/ }));
  expect(ask).toHaveBeenCalledOnce();
  expect(editor().value).toBe(CODE);
  expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  expect(screen.queryByRole("list", { name: "test results" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Reset/ })).toBeNull();
  expect((screen.getByRole("button", { name: /Submit Solution/ }) as HTMLButtonElement).disabled).toBe(true);
});

test("declining the Reset question keeps everything", async () => {
  askYes(false);
  mockApi(routes());
  renderApp();
  await screen.findByLabelText("Code editor");
  fireEvent.change(editor(), { target: { value: mine } });
  await userEvent.click(screen.getByRole("button", { name: /Reset to starting code/ }));
  expect(editor().value).toBe(mine);
  expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();
});

test("solving the problem deletes the draft and hides Reset", async () => {
  mockApi({
    ...routes(),
    "POST /challenges/1001/run": { status: 200, body: { ...base, correct: true, output: "✅", tests: [samplePass] } },
    "POST /challenges/1001/solve": { status: 200, body: { ...base, correct: true, output: "✅", xp_gained: 60, user: hani, tests: [samplePass] } },
  });
  renderApp();
  await screen.findByLabelText("Code editor");
  fireEvent.change(editor(), { target: { value: mine } });
  expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /Run Code/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Submit Solution/ }));
  await screen.findByText(/Bug Squashed/);
  expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  expect(screen.queryByRole("button", { name: /Reset/ })).toBeNull();
});

test("toy challenges never create drafts or show Reset", async () => {
  window.location.hash = "#/challenge/101";
  const toy = { ...problem, id: 101, kind: "snippet", topic: null, title: "Toy Loop", samples: [] };
  mockApi({ ...routes(), "/challenges/101": { status: 200, body: toy } });
  renderApp();
  await userEvent.click(await screen.findByRole("button", { name: /return a\.index/ }));
  fireEvent.change(screen.getByLabelText("Edit line 2"), { target: { value: "    return 0" } });
  expect(Object.keys(localStorage).filter((k) => k.startsWith("debugg_draft"))).toEqual([]);
  expect(screen.queryByRole("button", { name: /Reset/ })).toBeNull();
});
