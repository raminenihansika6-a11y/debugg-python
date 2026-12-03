import { lazy, Suspense, useEffect, useState } from "react";
import { ApiError, request, type CaseResult, type ChallengeDetail, type SolveResult } from "./api";
import { useAuth } from "./auth";
import { clearDraft, loadDraft, saveDraft } from "./drafts";
import { go } from "./router";

// The editor is big (CodeMirror), so it is only downloaded when a DSA problem is opened.
const CodeEditor = lazy(() => import("./CodeEditor"));

type Status = "idle" | "running" | "success" | "fail";

export default function ChallengePage({ id }: { id: number }) {
  const [challenge, setChallenge] = useState<ChallengeDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setChallenge(null);
    setError("");
    request<ChallengeDetail>(`/challenges/${id}`)
      .then(setChallenge)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <p role="alert" className="error center-text">{error}</p>;
  if (!challenge) return <p className="muted center-text">Loading…</p>;
  return <Editor key={challenge.id} challenge={challenge} />;
}

const VERDICT: Record<string, string> = {
  wrong_answer: "wrong answer", runtime_error: "runtime error", time_limit: "time limit exceeded", compile_error: "compile error",
};

function CaseList({ tests }: { tests: CaseResult[] }) {
  return (
    <ul className="cases" aria-label="test results">
      {tests.map((t) => (
        <li key={t.index} className={t.verdict === "passed" ? "ok" : "bad"}>
          {t.verdict === "passed" ? "✅" : "❌"} Test {t.index} ({t.visible ? "sample" : "hidden"})
          {t.verdict !== "passed" && ` — ${VERDICT[t.verdict]}`}
          {t.visible && t.verdict !== "passed" && (
            <pre className="case-detail">{`Input:\n${t.input}\nExpected: ${t.expected}\nGot: ${t.actual || "(nothing)"}`}</pre>
          )}
        </li>
      ))}
    </ul>
  );
}

function Editor({ challenge }: { challenge: ChallengeDetail }) {
  const { user, updateUser } = useAuth();
  const uid = user?.id ?? 0;
  const startCode = challenge.lines.join("\n");
  const [lines, setLines] = useState(challenge.lines);
  // DSA problems are edited as plain text in the code editor; a saved draft (if any) is the starting point.
  const [restored] = useState(() => (challenge.kind === "dsa" ? loadDraft(uid, challenge.id, startCode) : null));
  const [code, setCode] = useState(restored ?? startCode);
  const [notice, setNotice] = useState(restored !== null ? "Restored your saved draft." : "");
  const [selLine, setSelLine] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");
  const [output, setOutput] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [hint, setHint] = useState<string | null>(null);
  const [hintOn, setHintOn] = useState(false);
  const [tests, setTests] = useState<CaseResult[] | null>(null); // per-test results of the last Run / Submit
  const [result, setResult] = useState<SolveResult | null>(null); // set after a successful Submit
  const isDsa = challenge.kind === "dsa";
  const payload = isDsa ? code.split("\n") : lines; // what Run / Submit send
  const [seconds, setSeconds] = useState(0);
  const submitted = result !== null;

  useEffect(() => {
    if (submitted) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [submitted]);

  function reset() {
    if (!window.confirm("Discard your changes and go back to the starting code?")) return;
    setCode(startCode);
    clearDraft(uid, challenge.id);
    setNotice("");
    setOutput(null);
    setTests(null);
    setStatus("idle");
  }

  function selectLine(i: number) {
    if (submitted) return;
    setSelLine(i);
    setEditVal(lines[i]);
    setOutput(null);
  }

  function applyFix() {
    if (selLine === null) return;
    // A fix may span several lines: Enter in the editor adds lines.
    setLines([...lines.slice(0, selLine), ...editVal.split("\n"), ...lines.slice(selLine + 1)]);
    setSelLine(null);
    setOutput(null);
    setTests(null);
    setStatus("idle");
  }

  async function toggleHint() {
    setHintOn((on) => !on);
    if (hint === null) {
      try {
        setHint((await request<{ hint: string }>(`/challenges/${challenge.id}/hint`)).hint);
      } catch (e) {
        setHint((e as Error).message);
      }
    }
  }

  async function run() {
    setStatus("running");
    setOutput(null);
    setTests(null);
    try {
      const r = await request<SolveResult>(`/challenges/${challenge.id}/run`, { body: { lines: payload } });
      setOutput(r.output);
      setTests(r.tests ?? null);
      setStatus(r.correct ? "success" : "fail");
    } catch (e) {
      setOutput("⚠️ " + (e instanceof ApiError ? e.message : "Something went wrong"));
      setStatus("fail");
    }
  }

  async function submit() {
    if (status !== "success") return;
    try {
      const r = await request<SolveResult>(`/challenges/${challenge.id}/solve`, { body: { lines: payload } });
      if (r.correct && r.user) {
        setResult(r);
        clearDraft(uid, challenge.id); // solved: the draft has done its job
        updateUser(r.user);
      } else {
        setOutput(r.output);
        setTests(r.tests ?? null);
        setStatus("fail");
      }
    } catch (e) {
      setOutput("⚠️ " + (e instanceof ApiError ? e.message : "Something went wrong"));
      setStatus("fail");
    }
  }

  const timerClass = seconds > 120 ? "t-red" : seconds > 60 ? "t-orange" : "t-green";
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <section>
      <button className="link" onClick={() => go("/")}>← Back</button>
      <div className="toolbar">
        <h1 className="display">{challenge.title}</h1>
        <span className={`tag tag-${challenge.difficulty}`}>{challenge.difficulty.toUpperCase()}</span>
        <span className="muted">{challenge.lang}</span>
        <span className="muted">+{challenge.xp} XP</span>
        <span className={`timer ${timerClass}`} aria-label="timer">⏱️ {time}</span>
      </div>
      <p className="muted statement">{challenge.description}</p>
      {challenge.samples && challenge.samples.length > 0 && (
        <div className="samples">
          {challenge.samples.map((sm, i) => (
            <div key={i} className="card">
              <strong>Sample {i + 1}</strong>
              <pre>{`Input:\n${sm.input}\nOutput: ${sm.expected}`}</pre>
            </div>
          ))}
        </div>
      )}
      <p className="muted">
        {isDsa ? (
          <>
            Edit the code below: fix the bug anywhere, add or remove as many lines as you need. <strong>Run</strong> checks the
            sample tests; <strong>Submit</strong> runs all tests, including hidden ones.
          </>
        ) : (
          <>
            <strong>Click the buggy line</strong> to select and edit it. Run to verify, then Submit.
          </>
        )}
      </p>

      <div className="two-col">
        <div>
          {isDsa ? (
            <>
            {(notice || (code !== startCode && !submitted)) && (
              <div className="editor-bar">
                <span className="muted">{notice}</span>
                {code !== startCode && !submitted && (
                  <button type="button" className="btn-ghost" onClick={reset}>↺ Reset to starting code</button>
                )}
              </div>
            )}
            <Suspense fallback={<p className="muted">Loading editor…</p>}>
              <CodeEditor
                value={code}
                readOnly={submitted}
                onChange={(v) => {
                  setCode(v);
                  saveDraft(uid, challenge.id, startCode, v);
                  setNotice("");
                  setOutput(null); // earlier results belong to the earlier code
                  setTests(null);
                  setStatus("idle");
                }}
              />
            </Suspense>
            </>
          ) : (
          <>
          <div className="card code-card">
            {lines.map((ln, i) => (
              <button
                key={i}
                type="button"
                className={`code-line${selLine === i ? " selected" : ""}${submitted && i === result?.bug_line ? " correct" : ""}`}
                onClick={() => selectLine(i)}
              >
                <span className="ln">{i + 1}</span>
                <span>{ln || " "}</span>
              </button>
            ))}
          </div>
          {selLine !== null && !submitted && (
            <div className="card">
              <strong>✏️ Edit line {selLine + 1}</strong>
              <textarea aria-label={`Edit line ${selLine + 1}`} rows={3} value={editVal} onChange={(e) => setEditVal(e.target.value)} />
              <div className="row">
                <button className="btn-lime" onClick={applyFix}>Apply Fix ✓</button>
                <button className="btn-ghost" onClick={() => setSelLine(null)}>Cancel</button>
              </div>
            </div>
          )}
          </>
          )}
        </div>

        <div className="stack">
          <div className="card">
            <button className="btn-ghost" onClick={toggleHint}>💡 {hintOn ? "Hide Hint" : "Show Hint"}</button>
            {hintOn && <p className="hint">{hint ?? "Loading…"}</p>}
          </div>
          <div className="card stack">
            <button className="btn-lime" onClick={run} disabled={status === "running" || submitted}>
              {status === "running" ? "Running…" : "▶ Run Code"}
            </button>
            {output && <pre className={`output ${status === "success" ? "ok" : "bad"}`}>{output}</pre>}
            {tests && <CaseList tests={tests} />}
            <button className="btn-lime" onClick={submit} disabled={status !== "success" || submitted}>
              🚀 Submit Solution
            </button>
          </div>
          {result && (
            <div className="card celebrate">
              <h2 className="display">🎉 Bug Squashed!</h2>
              <p>{result.already_solved ? "Already solved — no extra XP this time." : `+${result.xp_gained} XP earned 🏆`}</p>
              {result.tests && <CaseList tests={result.tests} />}
              <p className="muted">⏱️ Solved in {time}</p>
              <button className="btn-lime" onClick={() => go("/")}>Next Challenge →</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
