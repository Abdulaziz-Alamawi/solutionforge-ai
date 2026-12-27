# Environment report

Inspected on 28 December 2026. The project directory is `C:\Users\96659\OneDrive\المستندات\SolutionForge AI`. It was empty before initialization.

| Component | Finding |
| --- | --- |
| Operating system | Windows 11 Home, 64-bit, version 10.0.22621 |
| Resources | 8 GB RAM, approximately 292 GB free disk space |
| Python | 3.13.5 (used), 3.12 also installed; pip 25.1.1 |
| Node.js | 22.17.1; npm 10.9.2 |
| Git | 2.50.1 |
| Docker / Docker Compose | Not installed |
| PostgreSQL | Not installed as a system service |
| WSL | No Linux distribution installed |
| Tesseract OCR | Not installed |
| OpenAI and web search credentials | Not present in process or user environment variables |

## Local storage

The repository is inside OneDrive. Python environments, frontend dependencies, caches, generated secrets, PostgreSQL data, uploaded files, and logs are stored under `%LOCALAPPDATA%\SolutionForgeAI`.

## Missing software

- A project-local Python virtual environment can provide portable PostgreSQL with pgvector through `pixeltable-pgserver`, without administrator privileges.
- Docker Desktop is needed to verify containers. Installing it requires the owner's permission and may require enabling WSL. Container configuration can still be prepared and checked statically.
- OCR requires Tesseract. The application must explain when OCR is unavailable.
- Live AI execution requires an OpenAI API key supplied by the owner. Creating an account, creating a key, or enabling billing requires the owner's action.
- Web research can optionally use a search provider. Without one, research uses uploaded documents and stored knowledge and discloses the limitation.
- No global packages were installed.

## Installation update

The owner approved installing the free dependencies required by SolutionForge AI.

| Component | Current status |
| --- | --- |
| Python backend and test dependencies | Installed in `%LOCALAPPDATA%\SolutionForgeAI\venv` |
| Frontend dependencies | Installed in `%LOCALAPPDATA%\SolutionForgeAI\frontend\node_modules` |
| PostgreSQL 16 with pgvector | Running locally on `127.0.0.1:55432`; migrations applied |
| Docker Desktop | Installer downloaded. Per-user installation failed because Windows Virtual Machine Platform is disabled. An administrator must enable this Windows feature and WSL, restart Windows, and install Docker Desktop. |
| Tesseract OCR | Installer downloaded to `%LOCALAPPDATA%\SolutionForgeAI\installers\tesseract-setup.exe`; not installed. The owner can run this installer. Digital PDF, DOCX, XLSX, CSV, and TXT files work without OCR. |

Local application development and testing use PostgreSQL directly and do not require Docker.
