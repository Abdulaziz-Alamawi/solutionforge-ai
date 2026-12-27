# Trials and AI usage

## Free trial

Each registered user receives a private organization and a free trial. The trial starts when the account is activated: immediately by default, or after email verification when `REQUIRE_EMAIL_VERIFICATION=true`.

The default trial lasts 14 days and includes 2 projects and 3 RFP analyses. Archiving a project does not restore the project allowance. Resuming an interrupted workflow reuses the existing analysis. The Usage & Trial page shows remaining allowances, expiration, usage history, and restrictions.

After expiration, users can still sign in and view existing work. Creating projects and running AI operations require an active trial. An administrator can extend the trial or change individual limits. The beta has no payments or paid subscriptions.

## Budget enforcement

Before each model or embedding call, the backend checks the account, trial, and global AI pause. It reserves an estimated amount within a database transaction and checks user, project, workflow, global, and global daily limits, as well as the user's token limit. Concurrent requests are serialized during reservation. After the call, the reservation is replaced with usage reported by the provider. If the outcome of a call is uncertain, the reservation may be retained.

Users receive a notification when estimated usage reaches 80% of their spending limit. Rate limits apply separately to authentication, general API requests, and AI operations. Analysis requests support an `Idempotency-Key` header to prevent duplicate workflows.

## Estimated costs and actual billing

Application costs are estimates calculated from token counts and the prices in `backend/config/models.json`. The provider's invoice is authoritative and can differ because of pricing changes, taxes, retries, or usage outside this application. Configure spending limits and alerts in the OpenAI API platform as well.

Update `backend/config/models.json` or use the `AI_MODEL_*` and `AI_MODEL_PRICES` environment settings to change models and prices. All agents use the same shared provider configuration.

## Administrator controls

See [administration](../deployment/administration.md) for changing limits, suspending accounts, and pausing AI globally.
