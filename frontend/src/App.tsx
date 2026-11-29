import AuthPage from "./AuthPage";
import ChallengeList from "./ChallengeList";
import ChallengePage from "./ChallengePage";
import { useAuth } from "./auth";
import { challengeIdFrom, useRoute } from "./router";

export default function App() {
  const { user, loading, logout } = useAuth();
  const route = useRoute();
  if (loading) return <p className="muted center">Loading…</p>;
  if (!user) return <AuthPage />;

  const challengeId = challengeIdFrom(route);
  return (
    <>
      <header className="topbar">
        <a href="#/" className="display logo">🐛 Debugg</a>
        <span>
          {user.avatar} {user.name} · <strong>{user.xp}</strong> XP · 🔥 {user.streak}
        </span>
        <button className="link" onClick={logout}>Log out</button>
      </header>
      <main className="page">
        {challengeId !== null ? <ChallengePage id={challengeId} /> : <ChallengeList />}
      </main>
    </>
  );
}
