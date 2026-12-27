# Set up SolutionForge AI

## Local setup on Windows

Install Python 3.12 or later and Node.js 22 or later. Open PowerShell in the SolutionForge AI folder and run:

```powershell
python scripts/setup_local.py
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\dev.py start
```

Open http://localhost:3000. If the initial administrator was created automatically, its login details are saved in `%LOCALAPPDATA%\SolutionForgeAI\administrator-credentials.txt`. If no administrator exists, open http://localhost:3000/setup and enter the contents of:

```text
%LOCALAPPDATA%\SolutionForgeAI\setup-token
```

Choose your own administrator email and password. Do not share this token.

## Stop and restart

```powershell
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\dev.py stop
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\dev.py start
```

Add `--database` to the stop command to also stop PostgreSQL.

To serve a production build locally, run `npm run build` in the `frontend` directory, then start the application with `scripts\dev.py start --production`.

## Enable AI

1. Sign in to the OpenAI API platform at https://platform.openai.com/.
2. Create an API key in the API keys section. API usage is billed separately from ChatGPT subscriptions; review billing and spending limits first.
3. Open `%LOCALAPPDATA%\SolutionForgeAI\.env` in Notepad.
4. Set `OPENAI_API_KEY=` to the key and save the file.
5. Stop and start SolutionForge AI.

Never paste the key into source code, chat messages, or frontend configuration.

## Optional web research

Set `RESEARCH_PROVIDER=tavily` and `TAVILY_API_KEY`, or `RESEARCH_PROVIDER=brave` and `BRAVE_SEARCH_API_KEY`, in the same local environment file. Restart the backend afterward.

## Optional OCR

Install Tesseract OCR. If it is not on PATH, set `TESSERACT_CMD` to the full path of `tesseract.exe`, then restart the backend.

## Local data

| Location | Contents |
| --- | --- |
| `%LOCALAPPDATA%\SolutionForgeAI\.env` | Secrets and configuration |
| `%LOCALAPPDATA%\SolutionForgeAI\venv` | Python dependencies |
| `%LOCALAPPDATA%\SolutionForgeAI\frontend` | Frontend dependencies and build output |
| `%LOCALAPPDATA%\SolutionForgeAI\data\postgres` | PostgreSQL data |
| `%LOCALAPPDATA%\SolutionForgeAI\storage` | Uploaded files |
| `%LOCALAPPDATA%\SolutionForgeAI\logs` | Application logs |
| `%LOCALAPPDATA%\SolutionForgeAI\backups` | Backups |

## Docker

Docker Compose needs the same database password in `POSTGRES_PASSWORD` as in the database URL. Use a URL-safe password.

```powershell
$env:SOLUTIONFORGE_ENV_FILE = "$env:LOCALAPPDATA\SolutionForgeAI\.env"
$env:POSTGRES_PASSWORD = "<the password from your local DATABASE_URL>"
docker compose up --build
```

Docker uses separate database and file volumes. Create the administrator through the setup page, using the setup token inside the backend container:

```powershell
docker compose exec backend cat /data/setup-token
```
