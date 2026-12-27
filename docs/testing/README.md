# Testing

## Backend

From the repository root:

```powershell
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\local_db.py start
cd backend
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" -m pytest -q
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" -m ruff check app tests
```

Tests use a separate PostgreSQL database, `solutionforge_test`, or the database specified by `TEST_DATABASE_URL`. The database name must end in `_test`. Each test clears the test database. Uploaded test files use a temporary directory.

Workflow and agent tests replace the AI provider with deterministic test responses from `backend/tests/fake_ai.py`. These tests do not call OpenAI or incur API charges. They verify orchestration, persistence, validation, and error handling; they do not establish the quality of live model output.

| File | Coverage |
| --- | --- |
| `backend/tests/test_api.py` | Authentication, CSRF, projects, document formats, isolation, administration, trials, and rate limits |
| `backend/tests/test_units.py` | Every agent, prompt injection handling, provider errors, budgets, costs, diagrams, retrieval, and research URL restrictions |
| `backend/tests/test_workflows.py` | Complete workflows across domains, analysis-only runs, failure recovery, quality failures, and missing credentials |

## Frontend

From the `frontend` directory:

```powershell
npm run typecheck
npm run lint
npm run build
```

## Continuous integration

`.github/workflows/ci.yml` runs backend and frontend checks, dependency audits, and Docker builds after the repository is connected to GitHub.

## Live verification

After configuring an OpenAI API key, create a project with a nonconfidential requirements document and run a complete analysis. Review extracted requirements, selected agents, sources, costs, proposal, quality findings, approvals, and exported files.

## Latest backend verification

On 28 December 2026, all 55 backend tests passed against PostgreSQL, and backend lint checks passed.

## Browser verification

Chrome was used to verify the production frontend against an isolated test database with simulated AI responses. The checks covered administrator setup, registration, the project wizard, document uploads, workflow approvals, project tabs, proposal editing, downloads, knowledge search, archiving, trial limits, administration, isolation, mobile navigation, and sign-in. The owner's application database was not used for these tests.
