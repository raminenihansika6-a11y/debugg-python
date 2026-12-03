// Unsent code is kept in the browser so a refresh, "Back" or a closed tab doesn't lose it.
// A draft is stored per account and per problem, together with the starting code it was based on:
// if the problem changes later, the old draft no longer applies and is ignored.

const key = (userId: number, challengeId: number) => `debugg_draft_${userId}_${challengeId}`;

export function loadDraft(userId: number, challengeId: number, start: string): string | null {
  try {
    const raw = localStorage.getItem(key(userId, challengeId));
    if (!raw) return null;
    const d = JSON.parse(raw) as { code?: unknown; start?: unknown } | null;
    return d && typeof d.code === "string" && d.start === start ? d.code : null;
  } catch {
    return null; // corrupted data or storage unavailable: behave as if there is no draft
  }
}

export function saveDraft(userId: number, challengeId: number, start: string, code: string): void {
  try {
    if (code === start) localStorage.removeItem(key(userId, challengeId)); // nothing worth keeping
    else localStorage.setItem(key(userId, challengeId), JSON.stringify({ code, start }));
  } catch {
    /* storage full or blocked: drafts are a convenience, never an error */
  }
}

export function clearDraft(userId: number, challengeId: number): void {
  try {
    localStorage.removeItem(key(userId, challengeId));
  } catch {
    /* ignore */
  }
}
