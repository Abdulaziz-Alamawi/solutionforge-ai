# Development roadmap

Each phase ends with tests, a review, documentation updates, and a Git checkpoint.

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Environment discovery and planning | Complete |
| 1 | Backend, frontend, database, migrations, Docker | Planned |
| 2 | Authentication, projects, dashboard, workspace | Planned |
| 3 | Document intelligence | Planned |
| 4 | AI provider and agent foundation | Planned |
| 5 | LangGraph orchestration | Planned |
| 6 | Specialist agents | Planned |
| 7 | RAG and research | Planned |
| 8 | Architecture, BOM, and costs | Planned |
| 9 | Proposals and exports | Planned |
| 10 | QA and evaluation | Planned |
| 11 | SaaS trials, usage, and administration | Planned |
| 12 | Dashboard and final user experience | Planned |
| 13 | Security, performance, and final testing | Planned |
| 14 | Deployment preparation | Planned |
| 15 | Public beta preparation | Requires owner approval for publishing |

Default trial: 14 days, 2 projects, and 3 RFP analyses per user. Limits are stored in platform settings and can be changed by an administrator.

## Risks

- Live AI behavior cannot be verified until the owner supplies an OpenAI API key.
- Docker is unavailable on this computer, limiting container verification.
- The computer has 8 GB of memory; concurrent builds and workers should be limited.
- Free hosting tiers may sleep, have ephemeral disks, or expire databases.
- Prompt injection, cross-tenant access, and uncontrolled model spending require server-side enforcement.
