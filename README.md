# RewriteForge

A lightweight service that transforms plain text into different styles (pirate, haiku, formal) using LLM adapters.

## Quick Start

### Running the Production Version with docker-compose (Recommended)

1. Copy `.env.example` to `.env` and fill in the values with your LLM API keys.
2. Run the following command to build the app and start the redis container:
```bash
docker compose up
```

The service will be available at `http://localhost:3000` where you will see the OpenAPI documentation and you will be able to test the endpoints from there.

### Local Development

1. Copy `.env.example` to `.env` and fill in the values
2. `pnpm install`
3. `pnpm dev` - This will start the node.js server in dev mode and it will also start the redis container.

The service will be available at `http://localhost:3000`. When you make changes to the code, the service will automatically restart.

## Design Decisions

### Technology Stack
- **Hono**: Fast, lightweight web framework for Node.js
- **TypeScript**: Type safety and better developer experience
- **Docker**: Containerization for consistent deployment
- **pnpm**: Fast package manager with better dependency resolution
- **Zod**: Schema validation for request/response bodies
- **Zod-OpenAPI**: OpenAPI spec generation from Zod schemas
- **Scalar**: UI for API reference documentation generator
- **Hono-OpenAPI**: OpenAPI spec generation for Hono
- **Vitest**: Testing framework
- **ESLint**: Linting for code quality

### Architecture
- **Separation of concerns**: HTTP layer, business logic, and LLM adapters
  - The HTTP layer endpoints are in the `src/routes` directory.
  - The business logic is in the `src/lib` directory.
  - The LLM adapters are in the `src/lib/ai-models.ts` file; each provider has its own class (`OpenAIAdapter`, `AnthropicAdapter`, `StubAdapter`) implementing a common `LLMAdapter` interface/class.
- **Environment-based configuration**: All settings via environment variables
- **Health checks**: Built-in endpoint for container orchestration
- **Multi-stage Docker build**: Optimized production images

### LLM Adapter Pattern
- Interface-based design allows switching between different LLM providers
- Local stub implementation for development without API keys
- Extensible architecture for adding new providers

### Caching
- Identical `(text, style, model)` requests are cached in Redis for 24 hours and served instantly on subsequent calls.
- Keys are prefixed with `rewrite:` and include a sanitized, truncated text segment to avoid oversized keys.
- Admin endpoints:
  - `GET /v1/cache/stats` — cache size and memory usage
  - `DELETE /v1/cache/clear` — clear all cached entries

### Observability
- Request logging (method, path, status, response time) via Hono logger middleware.
- Cache hit/miss are logged to help analyze effectiveness.


## API Endpoints

- `GET /` - API Reference UI (Scalar) that renders the OpenAPI spec from `/openapi`
- `GET /openapi` - OpenAPI 3.1 JSON schema for the API
- `GET /health` - Health check for container probes
- `POST /v1/rewrite` - Rewrite text in different styles (defaults to `formal` when not provided; rejects unknown styles; rejects `text` > 5000 chars)
- `GET /v1/cache/stats` - Cache statistics (keys count and memory usage)
- `DELETE /v1/cache/clear` - Clear cached rewrite results

### Request/Response Examples

Request:

```bash
curl -X POST http://localhost:3000/v1/rewrite \
  -H 'Content-Type: application/json' \
  -d '{
    "text": "Hello, how are you doing today?",
    "style": "pirate",
    "model": "openai"
  }'
```

Successful response (200):

```json
{
  "original": "Hello, how are you doing today?",
  "rewritten": "...",
  "style": "pirate",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "cached": false
}
```

## Project Structure

```
src/
  index.ts          # Main Hono application
  routes/           # HTTP routes (rewrite, health, cache admin)
  lib/              # Business logic (LLM adapters, Redis cache)
dist/               # Compiled JavaScript (generated)
Dockerfile          # Multi-stage Docker build
docker-compose.yml          # Production setup (app + redis)
docker-compose-dev.yml      # Dev setup with watch mode
docker-compose.services.yml # Services-only (e.g., Redis)
```

## Configuration

Copy `.env.example` to `.env` and fill in the values with your LLM API keys.

- `OPENAI_API_KEY` (optional): Use OpenAI for rewriting when set; otherwise stub is used.
- `ANTHROPIC_API_KEY` (optional): Use Anthropic for rewriting when set; otherwise stub is used.
- `REDIS_URL` (optional): Redis connection string. Defaults to `redis://localhost:6379`.

If neither `OPENAI_API_KEY` nor `ANTHROPIC_API_KEY` is set, a local stub adapter returns a simple wrapped transformation so the service works offline.

## Development

### Running Tests

```bash
# Unit tests only (fast, no external dependencies)
pnpm test:run

# Integration tests (This will start the redis container and the application server and then run the tests)
pnpm test:integration

# Test coverage (unit tests only)
pnpm test:coverage
```

**Test Types:**
- **Unit tests** (`*.test.ts`): Fast tests with mocked dependencies
- **Integration tests** (`*.integration.test.ts`): Full-stack tests against real running application

The integration tests automatically start Redis container and application server, then run tests against `localhost:3000`.

### Code Quality

```bash
# Lint code
pnpm lint

# Auto-fix lint issues
pnpm lint:fix
```

## Future Enhancements (If I had more time)

- **Rate limiting and abuse prevention**: Sliding-window/token-bucket per IP and per API key, burst handling, and global concurrency caps to protect upstream LLMs.
- **Authentication and multi-tenancy**: First-class API keys, per-tenant quotas, usage metering, and model access policies; optional JWT support.
- **Idempotency and retries**: Idempotency keys for `POST /v1/rewrite`, exponential backoff with jitter, and request deduplication in Redis.
- **Provider resilience**: Sensible timeouts, circuit breakers, and automatic failover between providers; hedged requests for tail-latency reduction.
- **Streaming responses**: Optional SSE/HTTP chunked streaming for faster TTFB; client cancellation and partial-result semantics.
- **Prompt safety and content controls**: Input/output moderation, prompt shielding, jailbreak-detection heuristics, and audit trails for flagged events.
- **Deep observability**: OpenTelemetry traces, structured logs with correlation IDs, RED/USE metrics, p50/p95/p99 latency dashboards, SLOs and error budgets.
- **Cost governance**: Per-tenant budget caps, cost attribution by provider/model, adaptive model selection (quality/latency/cost-aware), and scheduled reports.
- **Cache hardening**: Stampede protection (single-flight), background refresh, probabilistic early expiration, and TTL tuning per style/model.
- **Performance and load testing**: k6/Gatling scenarios, baseline throughput and tail-latency tracking, regression gates in CI.
- **Security posture**: Stricter CORS and security headers, request size limits, dependency and container scanning, and managed secrets.
- **Data privacy and compliance**: PII redaction before provider calls, encryption at rest/in transit, regional routing, and configurable retention policies.
- **Operational maturity**: Blue/green and canary deploys, feature flags for model rollouts, chaos experiments for provider outages, and runbooks.
- **Async workflows**: Queue-based batch rewrites with webhooks/callbacks, backpressure-aware workers, and dead-letter queues.
- **Redis reliability**: HA (Sentinel/Cluster), persistence tuning (AOF/RDB), connection pooling, and eviction policy validation.
- **SDKs and examples**: Lightweight TypeScript/Python SDKs, Postman collection, and a small web demo with live streaming.
- **Contract and e2e tests**: OpenAPI contract tests across versions and smoke tests against a staged environment.
