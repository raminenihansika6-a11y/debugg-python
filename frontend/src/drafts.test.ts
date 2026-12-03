import { beforeEach, expect, test, vi } from "vitest";
import { clearDraft, loadDraft, saveDraft } from "./drafts";

const START = "def f():\n    pass";
beforeEach(() => localStorage.clear());

test("a saved draft comes back", () => {
  saveDraft(1, 1001, START, START + "\n# mine");
  expect(loadDraft(1, 1001, START)).toBe(START + "\n# mine");
});

test("there is nothing to load before anything was saved", () => {
  expect(loadDraft(1, 1001, START)).toBeNull();
});

test("drafts are separate per account and per problem", () => {
  saveDraft(1, 1001, START, "mine");
  expect(loadDraft(2, 1001, START)).toBeNull();
  expect(loadDraft(1, 1002, START)).toBeNull();
});

test("a draft equal to the starting code is not stored, and removes an older draft", () => {
  saveDraft(1, 1001, START, "changed");
  expect(localStorage.length).toBe(1);
  saveDraft(1, 1001, START, START);
  expect(localStorage.length).toBe(0);
});

test("a draft written for an older version of the problem is ignored", () => {
  saveDraft(1, 1001, "old starting code", "my edit of the old one");
  expect(loadDraft(1, 1001, "new starting code")).toBeNull();
});

test("clearDraft removes it", () => {
  saveDraft(1, 1001, START, "x");
  clearDraft(1, 1001);
  expect(loadDraft(1, 1001, START)).toBeNull();
});

test("corrupted or wrongly shaped stored data counts as no draft", () => {
  for (const bad of ["not json", "null", "42", JSON.stringify({ code: 5, start: START }), JSON.stringify({ code: "x" })]) {
    localStorage.setItem("debugg_draft_1_1001", bad);
    expect(loadDraft(1, 1001, START)).toBeNull();
  }
});

test("blocked or full storage never throws", () => {
  const boom = () => { throw new Error("QuotaExceededError"); };
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(boom);
  expect(() => saveDraft(1, 1001, START, "x")).not.toThrow();
  expect(loadDraft(1, 1001, START)).toBeNull();
  expect(() => clearDraft(1, 1001)).not.toThrow();
  vi.restoreAllMocks();
});
