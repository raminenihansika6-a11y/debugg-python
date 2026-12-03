"""Runs code on Judge0 (same public instance the React app called from the browser)."""
from dataclasses import dataclass

import httpx

JUDGE0_URL = "https://ce.judge0.com/submissions?base64_encoded=false&wait=true"
LANG_IDS = {"Python": 71, "JavaScript": 63, "Java": 62, "C": 50, "C++": 54}  # HTML/CSS aren't executable


@dataclass
class JudgeResult:
    stdout: str = ""
    stderr: str = ""
    compile_output: str = ""
    status: str = ""
    status_id: int = 3  # Judge0: 3 ok, 5 time limit, 6 compile error, 7+ runtime errors


async def run_code(lang: str, source: str, stdin: str = "", time_limit: float | None = None) -> JudgeResult | None:
    """Return the run result, or None if Judge0 couldn't be reached."""
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            payload = {"source_code": source, "language_id": LANG_IDS[lang], "stdin": stdin}
            if time_limit:
                payload["cpu_time_limit"] = time_limit
            r = await client.post(JUDGE0_URL, json=payload)
            r.raise_for_status()
            data = r.json()
    except (httpx.HTTPError, ValueError):
        return None
    return JudgeResult(
        stdout=(data.get("stdout") or "").strip(),
        stderr=(data.get("stderr") or "").strip(),
        compile_output=(data.get("compile_output") or "").strip(),
        status=(data.get("status") or {}).get("description", ""),
        status_id=(data.get("status") or {}).get("id", 3),
    )


def get_judge():
    """FastAPI dependency, so tests can swap in a fake judge."""
    return run_code
