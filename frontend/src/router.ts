import { useEffect, useState } from "react";

// Tiny hash router: "#/challenge/101". Gives working back/forward buttons and page refresh without a library.
export function useRoute(): string {
  const read = () => window.location.hash.replace(/^#/, "") || "/";
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export const go = (path: string) => {
  window.location.hash = path;
};

export function challengeIdFrom(route: string): number | null {
  const m = route.match(/^\/challenge\/(\d+)$/);
  return m ? Number(m[1]) : null;
}

export const isLeaderboard = (route: string) => route === "/leaderboard";
