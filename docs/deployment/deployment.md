# Deployment

Deploy only after the owner approves. Run a single backend instance because workflow workers run inside the backend process.

## 1. GitHub

Create a private repository with the owner's approval and push the reviewed branch.

## 2. Database and storage

- Create managed PostgreSQL 16 with permission to enable the `vector` extension. Render's `render.yaml` defines a free database.
- Create a private S3-compatible bucket for uploaded files. Keep public access disabled.
- Free Render web services have ephemeral filesystems, so local file storage is unsuitable there.

## 3. Render backend

1. Create a Blueprint from `render.yaml`.
2. Set `FRONTEND_URL` and `CORS_ORIGINS` to the HTTPS frontend URL.
3. Set `OPENAI_API_KEY` and the S3 configuration in Render's environment settings.
4. Deploy. The container runs database migrations before starting the API.
5. Check `/api/v1/health/ready`.
6. In Render, open the backend's environment settings and copy the generated `INITIAL_SETUP_TOKEN`. Enter it on the frontend's `/setup` page to create the administrator. Do this before inviting users. After the administrator is created, the token can no longer create another administrator, and you can remove `INITIAL_SETUP_TOKEN` from Render.

## 4. Vercel frontend

1. Import the repository and set the root directory to `frontend`.
2. Set the server-side environment variable `BACKEND_URL` to the Render backend's HTTPS URL.
3. Deploy and verify HTTPS.
4. Browser requests use the same-origin `/api/v1` proxy, keeping session cookies first-party.

## Hosting limitations

Check current provider terms before deployment.

- Vercel Functions limit request bodies to approximately 4.5 MB on applicable plans. Set `MAX_UPLOAD_MB` accordingly or use a proxy that supports larger uploads.
- Render free web services sleep when idle. Interrupted workflows can be resumed after the service restarts.
- Free managed PostgreSQL may have limited storage, retention, and backups.
- Render free instances may not provide shell access.

## Production checklist

- `ENVIRONMENT=production`
- `COOKIE_SECURE=true`
- Unique `SECRET_KEY`
- HTTPS for frontend and backend
- Private database and storage
- SMTP configured and `REQUIRE_EMAIL_VERIFICATION=true` recommended
- Initial administrator created
- Spending limits reviewed
- Backups configured and restore tested

## Backup and restore

Create a backup:

```powershell
& "$env:LOCALAPPDATA\SolutionForgeAI\venv\Scripts\python.exe" scripts\backup.py
```

To restore, stop the application, extract the backup archive, and restore `database.dump` into an empty PostgreSQL database with `pg_restore`. Then copy the extracted `storage` contents into the configured storage directory. Restore only into a database you intend to replace.

## Monitoring

The backend writes structured JSON logs. Administrators can view system errors, failed workflows, and usage in the administration interface. Configure hosting-provider alerts for failed health checks.
