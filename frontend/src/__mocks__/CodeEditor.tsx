// Stand-in for the real editor in page tests (jsdom can't lay out CodeMirror): same props, plain textarea.
interface Props { value: string; onChange: (v: string) => void; readOnly?: boolean; label?: string }

export default function CodeEditor({ value, onChange, readOnly = false, label = "Code editor" }: Props) {
  return <textarea aria-label={label} value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />;
}
