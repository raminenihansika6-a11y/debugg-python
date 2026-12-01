import { useEffect, useState } from "react";
import { request, type Challenge } from "./api";
import { useAuth } from "./auth";
import { go } from "./router";

const LANGS = ["Python", "JavaScript", "Java", "C", "C++", "HTML", "CSS"];

export default function ChallengeList() {
  const { user } = useAuth();
  const [challenges, setChallenges] = useState<Challenge[] | null>(null);
  const [error, setError] = useState("");
  const [lang, setLang] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [topic, setTopic] = useState("");

  useEffect(() => {
    request<Challenge[]>("/challenges")
      .then(setChallenges)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p role="alert" className="error center-text">{error}</p>;
  if (!challenges) return <p className="muted center-text">Loading challenges…</p>;

  const solved = new Set(user?.solved_challenges ?? []);
  const topics = [...new Set(challenges.map((c) => c.topic).filter((t): t is string => !!t))].sort();
  const shown = challenges.filter(
    (c) => (!lang || c.lang === lang) && (!difficulty || c.difficulty === difficulty) && (!topic || c.topic === topic)
  );

  return (
    <section>
      <div className="toolbar">
        <h1 className="display">Challenges</h1>
        <select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="">All languages</option>
          {LANGS.map((l) => <option key={l}>{l}</option>)}
        </select>
        {topics.length > 0 && (
          <select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            {topics.map((t) => <option key={t}>{t}</option>)}
          </select>
        )}
        <select aria-label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="">All levels</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </div>
      <p className="muted">{solved.size} of {challenges.length} solved</p>

      <div className="grid">
        {shown.map((c) => (
          <button key={c.id} className="card challenge-card" onClick={() => go(`/challenge/${c.id}`)}>
            <span className="row">
              <span className={`tag tag-${c.difficulty}`}>{c.difficulty.toUpperCase()}</span>
              <span className="muted">{c.topic ?? c.lang}</span>
              {solved.has(c.id) && <span aria-label="solved" className="solved">✅</span>}
            </span>
            <strong>{c.title}</strong>
            <span className="muted">+{c.xp} XP</span>
          </button>
        ))}
        {shown.length === 0 && <p className="muted">No challenges match these filters.</p>}
      </div>
    </section>
  );
}
