export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://127.0.0.1:8000";

const TOKEN_KEY = "debugg_token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string | null) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

export interface User {
  id: number;
  name: string;
  email: string;
  avatar: string;
  role: "user" | "dev";
  xp: number;
  solved: number;
  streak: number;
  last_solved_date: string | null;
  solved_challenges: number[];
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// FastAPI sends `detail` as a string for our own errors and as a list for validation errors.
function messageFrom(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((d) => (d as { msg?: string })?.msg ?? "Invalid input").join("; ");
  return "Something went wrong";
}

export async function request<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const hasBody = options.body !== undefined;
  if (hasBody) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: options.method ?? (hasBody ? "POST" : "GET"),
      headers,
      body: hasBody ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Is the back-end running?");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, messageFrom(data?.detail));
  return data as T;
}

export interface Challenge {
  id: number;
  lang: string;
  difficulty: "easy" | "medium" | "hard";
  error_type: string;
  title: string;
  xp: number;
  description: string;
  lines: string[];
  kind?: "snippet" | "dsa"; // "dsa" = real problem judged by test cases
  topic?: string | null;
}

export interface Sample {
  input: string;
  expected: string;
}

export type ChallengeDetail = Challenge & { samples?: Sample[] };

/** One test's outcome. Hidden tests carry a verdict only (input/expected/actual stay null). */
export interface CaseResult {
  index: number;
  visible: boolean;
  verdict: "passed" | "wrong_answer" | "runtime_error" | "time_limit" | "compile_error";
  input: string | null;
  expected: string | null;
  actual: string | null;
}

/** Result of /run (no scoring) and /solve (scoring). The answer fields are only set after a correct /solve. */
export interface SolveResult {
  correct: boolean;
  output: string;
  xp_gained: number;
  already_solved: boolean;
  bug_line: number | null;
  fixed: string | null;
  user: User | null;
  tests?: CaseResult[] | null; // DSA challenges: one entry per test that was run
}

export interface LeaderboardEntry {
  rank: number;
  id: number;
  name: string;
  avatar: string;
  xp: number;
  solved: number;
  streak: number;
  is_you: boolean;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null; // your own rank, even when you are outside `entries`; null for dev accounts
  total_players: number;
}
