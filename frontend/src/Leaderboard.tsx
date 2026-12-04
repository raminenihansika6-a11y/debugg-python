import { useEffect, useState } from "react";
import { request, type LeaderboardEntry, type LeaderboardResponse } from "./api";

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

function Row({ e }: { e: LeaderboardEntry }) {
  return (
    <tr className={e.is_you ? "you" : undefined} aria-current={e.is_you ? "true" : undefined}>
      <td className="rank" aria-label={`rank ${e.rank}`}>{MEDALS[e.rank] ?? e.rank}</td>
      <td>
        {e.avatar} {e.name}
        {e.is_you && <span className="you-tag"> (you)</span>}
      </td>
      <td className="num">{e.xp}</td>
      <td className="num">{e.solved}</td>
      <td className="num">🔥 {e.streak}</td>
    </tr>
  );
}

export default function Leaderboard() {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState("");

  // Fetched fresh every time the page opens, so a solve you just made is already counted.
  useEffect(() => {
    request<LeaderboardResponse>("/leaderboard")
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p role="alert" className="error center-text">{error}</p>;
  if (!data) return <p className="muted center-text">Loading leaderboard…</p>;

  const youAreListed = data.entries.some((e) => e.is_you);
  return (
    <section>
      <div className="toolbar">
        <h1 className="display">Leaderboard</h1>
        <span className="muted">{data.total_players} {data.total_players === 1 ? "player" : "players"}</span>
      </div>

      {data.entries.length === 0 ? (
        <p className="muted">Nobody has joined yet. Solve a challenge to be first!</p>
      ) : (
        <div className="card table-wrap">
          <table className="board" aria-label="leaderboard">
            <thead>
              <tr><th>Rank</th><th>Player</th><th className="num">XP</th><th className="num">Solved</th><th className="num">Streak</th></tr>
            </thead>
            <tbody>
              {data.entries.map((e) => <Row key={e.id} e={e} />)}
              {data.me && !youAreListed && (
                <>
                  <tr className="gap" aria-hidden="true"><td colSpan={5}>⋮</td></tr>
                  <Row e={data.me} />
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
      {data.me === null && <p className="muted">Developer accounts are not ranked.</p>}
    </section>
  );
}
