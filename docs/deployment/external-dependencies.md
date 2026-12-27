# External dependencies

| Service | Purpose | Requirement |
| --- | --- | --- |
| OpenAI API | Structured agent outputs and embeddings | Owner must create an API key and enable API billing if needed. Set `OPENAI_API_KEY` in the local environment file. |
| Web search provider | Optional research beyond uploaded documents | Optional. Without it, the application discloses that web research is unavailable. |
| PostgreSQL with pgvector | Persistent relational and vector data | Portable local server for development; managed PostgreSQL for deployment. |
| GitHub | Source hosting and CI | Owner approval to create or connect a remote repository. |
| Vercel | Frontend hosting | Owner account and approval before deployment. |
| Render | Backend hosting | Owner account and approval before deployment. Use a persistent instance because background jobs run in the backend process. |
| S3-compatible storage | Persistent production uploads | Required when the backend host has an ephemeral filesystem. |
| SMTP | Email verification and password reset delivery | Optional locally; recommended for a public beta. |
| Tesseract | Optional OCR for scanned PDFs | System installation requiring owner permission. |

No payment gateway is used. The initial release is a controlled free trial.

## Deployment requirements

- Vercel needs the frontend root directory, the backend URL, and HTTPS.
- Render needs the backend build and start commands, database connection, secret key, CORS origins, and storage configuration.
- Database migrations run before the new backend version serves traffic.
- Free-tier limits change over time and must be checked before deployment. See the deployment guide for details.
