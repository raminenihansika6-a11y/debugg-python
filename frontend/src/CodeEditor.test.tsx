import { render, screen } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { beforeAll, expect, test, vi } from "vitest";
import CodeEditor from "./CodeEditor";

// jsdom has no layout engine; CodeMirror only needs these to exist.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) };
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
});

const viewOf = (container: HTMLElement) => EditorView.findFromDOM(container.querySelector(".cm-editor") as HTMLElement)!;
const CODE = "def f(a):\n    return a[0]\n\nprint(f([1]))";

test("shows the starting code with line numbers", () => {
  const { container } = render(<CodeEditor value={CODE} onChange={() => {}} />);
  expect(container.querySelector(".cm-content")?.textContent).toContain("return a[0]");
  expect(viewOf(container).state.doc.lines).toBe(4);
  expect(container.querySelector(".cm-lineNumbers")).toBeTruthy();
});

test("reports the whole text whenever it changes", () => {
  const onChange = vi.fn();
  const { container } = render(<CodeEditor value={CODE} onChange={onChange} />);
  const view = viewOf(container);
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "x = 1\ny = 2" } });
  expect(onChange).toHaveBeenLastCalledWith("x = 1\ny = 2");
  expect(view.state.doc.lines).toBe(2);
});

test("a new value from the parent replaces the text without echoing it back as an edit", () => {
  const onChange = vi.fn();
  const { container, rerender } = render(<CodeEditor value="a" onChange={onChange} />);
  rerender(<CodeEditor value={"b\nc"} onChange={onChange} />);
  expect(viewOf(container).state.doc.toString()).toBe("b\nc");
  expect(onChange).not.toHaveBeenCalledWith("b\nc"); // a replace from the parent is not reported back as a user edit
});

test("user edits are still reported after the parent replaced the text", () => {
  const onChange = vi.fn();
  const { container, rerender } = render(<CodeEditor value="a" onChange={onChange} />);
  rerender(<CodeEditor value="b" onChange={onChange} />);
  viewOf(container).dispatch({ changes: { from: 1, insert: "!" } });
  expect(onChange).toHaveBeenLastCalledWith("b!");
});

test("read-only turns editing off, and back on", () => {
  const { container, rerender } = render(<CodeEditor value={CODE} onChange={() => {}} readOnly />);
  const content = container.querySelector(".cm-content") as HTMLElement;
  expect(content.getAttribute("contenteditable")).toBe("false");
  expect(viewOf(container).state.readOnly).toBe(true);
  rerender(<CodeEditor value={CODE} onChange={() => {}} readOnly={false} />);
  expect(content.getAttribute("contenteditable")).toBe("true");
  expect(viewOf(container).state.readOnly).toBe(false);
});

test("Tab indents by 4 spaces (the width the Python problems use) and Shift-Tab takes it back", () => {
  const { container } = render(<CodeEditor value={"if x:\npass"} onChange={() => {}} />);
  const view = viewOf(container);
  view.dispatch({ selection: { anchor: view.state.doc.line(2).from } }); // start of line 2
  const press = (shiftKey: boolean) => view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }));
  press(false);
  expect(view.state.doc.toString()).toBe("if x:\n    pass");
  press(true);
  expect(view.state.doc.toString()).toBe("if x:\npass");
});

test("undo brings back the previous text", () => {
  const { container } = render(<CodeEditor value="a = 1" onChange={() => {}} />);
  const view = viewOf(container);
  view.dispatch({ changes: { from: 5, insert: "0" } });
  expect(view.state.doc.toString()).toBe("a = 10");
  view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }));
  expect(view.state.doc.toString()).toBe("a = 1");
});

test("is reachable by assistive tech through its label", () => {
  render(<CodeEditor value={CODE} onChange={() => {}} label="Solution" />);
  expect(screen.getByLabelText("Solution")).toBeTruthy();
});

test("is cleaned up when removed", () => {
  const { container, unmount } = render(<CodeEditor value={CODE} onChange={() => {}} />);
  const root = container.querySelector(".code-editor") as HTMLElement;
  unmount();
  expect(root.querySelector(".cm-editor")).toBeNull();
});
