# Repository structure

```text
SolutionForge AI/
├── frontend/
│   ├── app/             Next.js routes and layouts
│   ├── components/      Shared and shadcn/ui components
│   ├── features/        Feature-specific interface modules
│   ├── hooks/           Client data and interaction hooks
│   ├── lib/             Formatting and utility functions
│   ├── services/        API client
│   ├── types/           Shared TypeScript types
│   └── public/          Static assets
├── backend/
│   ├── app/
│   │   ├── api/         REST routers and authorization dependencies
│   │   ├── core/        Configuration, security, logging, errors
│   │   ├── database/    Engine and sessions
│   │   ├── models/      SQLAlchemy models
│   │   ├── schemas/     Request and response schemas
│   │   ├── services/    Application services
│   │   ├── agents/      Agent registry and specialist agents
│   │   ├── workflows/   LangGraph orchestration and shared state
│   │   ├── providers/   AI provider abstraction
│   │   ├── document_processing/
│   │   ├── retrieval/
│   │   ├── research/
│   │   ├── evaluation/
│   │   ├── exports/
│   │   ├── usage_management/
│   │   └── utils/
│   ├── migrations/      Alembic migrations
│   └── tests/
├── docs/                Architecture, API, agents, setup, testing, deployment, decisions
├── scripts/             Local setup, startup, and maintenance
├── infrastructure/      Container and hosting configuration
├── .github/workflows/   Continuous integration
├── .env.example
├── docker-compose.yml
└── README.md
```
