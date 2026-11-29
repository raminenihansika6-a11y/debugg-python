import AuthPage from "./AuthPage";
import { useAuth } from "./auth";

export default function App() {
  const { user, loading, logout } = useAuth();
  if (loading) return <p className="muted center">Loading…</p>;
  if (!user) return <AuthPage />;

  // Placeholder home screen: proves login works end to end. The real dashboard comes next.
  return (
    <main className="auth-wrap">
      <section className="card auth-card">
        <h1 className="display">
          {user.avatar} Hi, {user.name}!
        </h1>
        <p className="muted">{user.role === "dev" ? "Developer account" : "You're logged in."}</p>
        <p>
          <strong>{user.xp}</strong> XP · <strong>{user.solved}</strong> solved · 🔥 <strong>{user.streak}</strong> day streak
        </p>
        <button className="btn-lime" onClick={logout}>Log out</button>
      </section>
    </main>
  );
}
