# Development roadmap

Each phase ends with tests, a review, documentation updates, and a Git checkpoint.

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Environment discovery and planning | Complete |
| 1 | Backend, frontend, database, migrations, Docker | Implemented; local setup verified; Docker pending |
| 2 | Authentication, projects, dashboard, workspace | Implemented; verified locally |
| 3 | Document intelligence | Implemented; verified locally |
| 4 | AI provider and agent foundation | Implemented; verified with test provider; live AI pending |
| 5 | LangGraph orchestration | Implemented; verified with test provider; live AI pending |
| 6 | Specialist agents | Implemented; verified with test provider; live AI pending |
| 7 | RAG and research | Implemented; live web research pending credentials |
| 8 | Architecture, BOM, and costs | Implemented; verified locally |
| 9 | Proposals and exports | Implemented; verified locally |
| 10 | QA and evaluation | Implemented; verified locally |
| 11 | SaaS trials, usage, and administration | Implemented; verified locally |
| 12 | Dashboard and final user experience | Implemented; verified locally |
| 13 | Security, performance, and final testing | Local tests and browser verification completed; Docker pending |
| 14 | Deployment preparation | Configuration prepared; container verification pending |
| 15 | Public beta preparation | Requires owner approval for publishing |

Default trial: 14 days, 2 projects, and 3 RFP analyses per user. Limits are stored in platform settings and can be changed by an administrator.

## Risks

- Live AI behavior cannot be verified until the owner supplies an OpenAI API key.
- Docker is unavailable on this computer, limiting container verification.
- The computer has 8 GB of memory; concurrent builds and workers should be limited.
- Free hosting tiers may sleep, have ephemeral disks, or expire databases.
- Prompt injection, cross-tenant access, and uncontrolled model spending require server-side enforcement.
