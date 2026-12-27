# Administration

## Initial administrator

Follow [setup](../../SETUP.md) and create the first administrator at http://localhost:3000/setup using the local setup token. Public registration always creates standard users. Administrators sign in through the normal login page and open http://localhost:3000/admin.

The backend checks administrator permissions on every administration request. Administrators can view account information and aggregate activity. Private project content remains restricted to the project owner.

## Managing users and trials

- Search for users by email address.
- Suspend an account to revoke its sessions and request cancellation of its workflows. Reactivate it to restore access. Administrators cannot suspend their own account.
- Extend or immediately expire an individual trial.
- Change an individual user's project, analysis, AI cost, and token limits.
- Enable or disable new registrations.

## Platform settings

Initial values come from environment variables. After an administrator saves platform settings, the values stored in the database take precedence.

| Setting | Default |
| --- | --- |
| Trial duration | 14 days |
| Projects per trial | 2 |
| RFP analyses per trial | 3 |
| Estimated AI cost per workflow | $3 |
| Estimated AI cost per project | $6 |
| Estimated AI cost per user | $10 |
| Total estimated AI cost | $100 |
| Daily estimated AI cost | $20 |
| Tokens per user | 2,000,000 |
| Maximum revisions | 2 |
| Maximum agent executions per workflow | 60 |
| Maximum workflow duration | 1,800 seconds |
| Minimum quality score | 70 |

Changes to default trial allowances apply to newly created accounts. Edit an existing user's trial to change that user's allowances.

Pause AI processing globally to prevent new model calls. Individual specialist and research agents can also be disabled; core workflow agents remain enabled.

## Monitoring

The administration dashboard shows users, trials, projects, analyses, AI usage, estimated costs, failed workflows, recent registrations, system errors, and platform activity. System health reports database, pgvector, storage, AI, research, OCR, and email availability. Sensitive administrative changes are recorded in the audit log.

Local logs are in `%LOCALAPPDATA%\SolutionForgeAI\logs`.

## Password recovery

When SMTP is configured, users can request a password reset by email. If email delivery is unavailable, verify the user's identity and run the following from the `backend` directory:

```powershell
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" -m app.cli reset-link user@example.com
```

The command writes a link valid for 30 minutes to `%LOCALAPPDATA%\SolutionForgeAI\password-reset-link.txt`. Deliver it privately to the user and delete the file afterward.

## Backups

Stop the application before creating a consistent backup, while leaving PostgreSQL running:

```powershell
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\dev.py stop
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\backup.py
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\dev.py start
```

Backups are ZIP files in `%LOCALAPPDATA%\SolutionForgeAI\backups`. Each contains a PostgreSQL custom-format dump named `database.dump` and locally stored uploads under `storage/`. Store copies securely because they contain customer data. Back up S3 objects separately.

To restore, extract the archive and restore `database.dump` with `pg_restore` into a new PostgreSQL database that has pgvector available. Copy the extracted `storage` contents to the configured storage directory, point `DATABASE_URL` at the restored database, and start the application. Keep the original database until the restored application has been checked.
