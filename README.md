# Debugg (Python)

A bug-fixing challenge platform: users find and fix the bug in a code snippet and earn XP.
Built with FastAPI and SQLAlchemy. Scoring and answers are handled on the server, so they can't be faked from the browser.

## Features
- Register and log in with JWT authentication (bcrypt-hashed passwords)
- 70 challenges across Python, JavaScript, Java, C, C++, HTML and CSS
- Code is run on Judge0 and the output is checked on the server
- XP and daily streak rules applied server-side
- Answers (fixed line, expected output) are never sent before a correct solve
- Automated tests with pytest

## Run locally (Windows PowerShell)

    cd backend
    python -m venv .venv
    .venv\Scripts\Activate.ps1
    pip install -r requirements.txt
    pytest
    uvicorn app.main:app --reload

Then open http://127.0.0.1:8000/docs for the interactive API.

## Main endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | /auth/register, /auth/login | Create an account / log in |
| GET | /auth/me | Current user |
| GET | /challenges | List challenges (filter by lang, difficulty) |
| GET | /challenges/{id} | One challenge (no answer included) |
| POST | /challenges/{id}/solve | Submit a fix, get XP if correct |

## Roadmap
Submissions and a dev approval queue, leaderboard, discussion posts, React + TypeScript front-end, Docker and CI.