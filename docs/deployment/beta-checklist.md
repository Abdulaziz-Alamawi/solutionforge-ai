# Beta release checklist

The application has not been deployed publicly. Obtain the owner's approval before publishing the repository, creating external accounts, or deploying.

## Before private testing

- [ ] Run the backend tests, frontend lint, type checks, and production build.
- [ ] Build and run the Docker Compose stack.
- [ ] Configure an OpenAI API key and provider spending limits.
- [ ] Run a live workflow for each major technology domain and review the generated content.
- [ ] Create the initial administrator securely.
- [ ] Configure SMTP, email verification, and password recovery.
- [ ] Configure private object storage and HTTPS.
- [ ] Test backup restoration.
- [ ] Verify isolation between two user accounts on the deployed service.
- [ ] Review authentication rate limits for traffic through the frontend proxy.
- [ ] Publish owner-reviewed terms of service and a privacy policy.

## Release stages

1. Local testing by the owner.
2. Private testing with a small invited group.
3. Fix reported issues and repeat verification.
4. Controlled public beta, clearly labeled as beta.
5. Public announcement only after the owner approves.

## Information needed for public policies

The owner must provide the operating organization's legal name, contact address, hosting regions, data retention period, and process for requesting account or data deletion. The privacy policy must disclose that project content is sent to OpenAI for analysis and, when configured, to storage, email, and web research providers. The terms should state that the service is a beta, generated proposals require human review, and cost estimates are not official quotations.
