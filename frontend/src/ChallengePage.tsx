import { useEffect, useState } from "react";
import { ApiError, request, type Challenge, type SolveResult } from "./api";
import { useAuth } from "./auth";
import { go } from "./router";

type Status = "idle" | "running" | "success" | "fail";

export default function ChallengePage({ id }: { id: number }) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setChallenge(null);
    setError("");
    request<Challenge>(`/challenges/${id}`)
      .then(setChallenge)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <p role="alert" className="error center-text">{error}</p>;
  if (!challenge) return <p className="muted center-text">Loading…</p>;
  return <Editor key={challenge.id} challenge={challenge} />;
}

function Editor({ challenge }: { challenge: Challenge }) {
  const { updateUser } = useAuth();
  const [lines, setLines] = useState(challenge.lines);
  const [selLine, setSelLine] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");
  const [output, setOutput] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [hint, setHint] = useState<string | null>(null);
  const [hintOn, setHintOn] = useState(false);
  const [result, setResult] = useState<SolveResult | null>(null); // set after a successful Submit
  const [seconds, setSeconds] = useState(0);
  const submitted = result !== null;

  useEffect(() => {
    if (submitted) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [submitted]);

  function selectLine(i: number) {
    if (submitted) return;
    setSelLine(i);
    setEditVal(lines[i]);
    setOutput(null);
  }

  function applyFix() {
    if (selLine === null) return;
    setLines(lines.map((l, i) => (i === selLine ? editVal : l)));
    setSelLine(null);
    setOutput(null);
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
    try {
      const r = await request<SolveResult>(`/challenges/${challenge.id}/run`, { body: { lines } });
      setOutput(r.output);
      setStatus(r.correct ? "success" : "fail");
    } catch (e) {
      setOutput("⚠️ " + (e instanceof ApiError ? e.message : "Something went wrong"));
      setStatus("fail");
    }
  }

  async function submit() {
    if (status !== "success") return;
    try {
      const r = await request<SolveResult>(`/challenges/${challenge.id}/solve`, { body: { lines } });
      if (r.correct && r.user) {
        setResult(r);
        updateUser(r.user);
      } else {
        setOutput(r.output);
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
      <p className="muted">{challenge.description}</p>
      <p className="muted"><strong>Click the buggy line</strong> to select and edit it. Run to verify, then Submit.</p>

      <div className="two-col">
        <div>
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
            <button className="btn-lime" onClick={submit} disabled={status !== "success" || submitted}>
              🚀 Submit Solution
            </button>
          </div>
          {result && (
            <div className="card celebrate">
              <h2 className="display">🎉 Bug Squashed!</h2>
              <p>{result.already_solved ? "Already solved — no extra XP this time." : `+${result.xp_gained} XP earned 🏆`}</p>
              <p className="muted">⏱️ Solved in {time}</p>
              <button className="btn-lime" onClick={() => go("/")}>Next Challenge →</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
