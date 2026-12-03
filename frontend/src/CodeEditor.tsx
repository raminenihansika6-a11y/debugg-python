import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { bracketMatching, indentOnInput, indentUnit } from "@codemirror/language";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view";
import { useEffect, useRef } from "react";

// Marks edits that came from the parent (not the user), so they are not reported back as user edits.
const fromParent = Annotation.define<boolean>();

// Matches the app's dark cards (the base highlighting comes from oneDark).
const appTheme = EditorView.theme(
  {
    "&": { backgroundColor: "#0f0f1d", color: "#f0f0ff", fontSize: "13px", maxHeight: "70vh", borderRadius: "10px" },
    ".cm-scroller": { fontFamily: "var(--mono)", overflow: "auto", minHeight: "320px" },
    ".cm-gutters": { backgroundColor: "#0f0f1d", color: "#6b7280", border: "none" },
    ".cm-activeLine": { backgroundColor: "rgba(255, 255, 255, 0.04)" },
    ".cm-activeLineGutter": { backgroundColor: "rgba(255, 255, 255, 0.04)" },
    "&.cm-focused": { outline: "2px solid #00e5ff" },
  },
  { dark: true }
);

interface Props {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  label?: string;
}

/** A small code editor: line numbers, Python highlighting, Tab to indent, bracket matching, undo/redo. */
export default function CodeEditor({ value, onChange, readOnly = false, label = "Code editor" }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const access = useRef(new Compartment()); // lets us switch read-only on without rebuilding the editor
  onChangeRef.current = onChange;

  const accessExtensions = (ro: boolean) => [EditorState.readOnly.of(ro), EditorView.editable.of(!ro)];

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          history(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          python(),
          indentUnit.of("    "), // Python code here uses 4 spaces; mixing widths in one block is an IndentationError
          EditorState.tabSize.of(4),
          oneDark,
          appTheme,
          EditorView.contentAttributes.of({ "aria-label": label }),
          access.current.of(accessExtensions(readOnly)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((t) => t.annotation(fromParent))) onChangeRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // The editor is created once; later changes to value/readOnly are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    view.current?.dispatch({ effects: access.current.reconfigure(accessExtensions(readOnly)) });
  }, [readOnly]);

  // If the parent replaces the text (e.g. a reset), show it without reporting it back; after typing it already matches.
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value }, annotations: fromParent.of(true) });
  }, [value]);

  return <div ref={host} className="code-editor" />;
}
