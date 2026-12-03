"""Grading of DSA challenges: run every test through the judge and turn the results into verdicts."""
import asyncio

from .judge import JudgeResult
from .models import Challenge, ChallengeTest
from .schemas import CaseResult

MAX_SOURCE_CHARS = 20_000
MAX_PARALLEL = 4
VERDICT_TEXT = {
    "wrong_answer": "wrong answer", "runtime_error": "runtime error",
    "time_limit": "time limit exceeded", "compile_error": "compile error",
}


def normalize(text: str) -> str:
    """Ignore trailing spaces on each line and blank lines at the ends."""
    return "\n".join(line.rstrip() for line in text.strip().splitlines())


def classify(result: JudgeResult, expected: str) -> str:
    if result.status_id == 6:
        return "compile_error"
    if result.status_id == 5:
        return "time_limit"
    if result.status_id >= 7:
        return "runtime_error"
    return "passed" if normalize(result.stdout) == normalize(expected) else "wrong_answer"


def _case(index: int, test: ChallengeTest, result: JudgeResult) -> CaseResult:
    verdict = classify(result, test.expected)
    if not test.visible:  # hidden test: verdict only, nothing that could reveal its data
        return CaseResult(index=index, visible=False, verdict=verdict)
    shown = result.compile_output if verdict == "compile_error" else result.stderr if verdict == "runtime_error" else result.stdout
    return CaseResult(index=index, visible=True, verdict=verdict, input=test.stdin,
                      expected=test.expected, actual=shown[-500:])


def summarize(cases: list[CaseResult], results: list[JudgeResult]) -> tuple[bool, str]:
    passed = sum(c.verdict == "passed" for c in cases)
    if passed == len(cases):
        return True, f"✅ All {len(cases)} tests passed"
    first = next(i for i, c in enumerate(cases) if c.verdict != "passed")
    c = cases[first]
    visible_no = sum(1 for x in cases[: first + 1] if x.visible == c.visible)
    label = f"sample test {visible_no}" if c.visible else f"hidden test {visible_no}"
    text = f"❌ Passed {passed}/{len(cases)} tests. First failure: {label} — {VERDICT_TEXT[c.verdict]}"
    if c.verdict == "compile_error" or (c.verdict == "runtime_error" and c.visible):
        detail = results[first].compile_output if c.verdict == "compile_error" else results[first].stderr
        text += "\n" + detail[-400:]
    return False, text


async def grade(challenge: Challenge, source: str, tests: list[ChallengeTest], judge):
    """Returns (correct, message, per-test results), or None if the code runner was unreachable."""
    gate = asyncio.Semaphore(MAX_PARALLEL)

    async def one(t: ChallengeTest):
        async with gate:
            return await judge(challenge.lang, source, stdin=t.stdin, time_limit=challenge.time_limit)

    results = await asyncio.gather(*(one(t) for t in tests))
    if any(r is None for r in results):
        return None
    cases = [_case(i + 1, t, r) for i, (t, r) in enumerate(zip(tests, results))]
    correct, message = summarize(cases, results)
    return correct, message, cases
