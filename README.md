# TopEnd

Open source personal fitness app, built in public. Every feature ships alongside a short
write-up of what was learned building it.

Where the product is going and why: [STRATEGY.md](STRATEGY.md).

The API is a Spring Boot (WebFlux) service that talks to **both Claude and OpenAI** through
separate connectors, switchable by config.

Current features:

- `POST /api/nutrition/proposals` (multipart photo, or JSON `{text}`) — an AI agent identifies the
  foods on a meal photo or in typed words and resolves them against **USDA FoodData Central** via a
  tool the model calls, returning a structured nutrient breakdown, stored as an unconfirmed
  proposal (article #2)
- `POST /api/nutrition/meals` (JSON) — confirms a proposal into a meal, stored in MongoDB with every
  later version (the data model lives in `docs/dbml/`)

## Project structure

```
topend.app/
├── api/                                    # Spring Boot service
│   ├── compose.yaml                        # backing services for local dev
│   ├── pom.xml
│   ├── config/
│   │   └── application.yaml.example        # local config template — copy and fill in
│   └── src/main/resources/application.yaml # committed defaults
├── docs/
│   ├── adr/                                # architecture decision records
│   ├── dbml/                               # data model (DBML)
│   ├── architecture/                       # C4 model (Structurizr DSL) and sequence pages
│   └── FUNCTIONAL_SPEC.md
├── medium/                                 # article drafts and publishing assets
└── STRATEGY.md                             # product strategy
```

Each published article is tagged, so a tag always points at the repo state described by
that article.

## Prerequisites

- JDK 26 (`java.version` in `api/pom.xml`)
- Docker
- An Anthropic and/or OpenAI API key
- A (free) USDA FoodData Central API key — <https://fdc.nal.usda.gov/api-key-signup> —
  for the nutrition endpoints

## Run locally

Create your local config from the template and fill in your keys:

```bash
cd api
cp config/application.yaml.example config/application.yaml
```

Then edit `api/config/application.yaml`:

```yaml
spring:
  ai:
    default: openai          # anthropic | openai
    anthropic:
      api-key: <your Anthropic key>
    openai:
      api-key: <your OpenAI key>

fdc:
  api-key: <your FoodData Central key>
```

Only the key for the provider named in `default` has to be set (plus the FDC key if you
use the nutrition endpoints). `api/config/` is
gitignored — real keys never leave your machine. Spring Boot loads this file over the
committed defaults in `src/main/resources/application.yaml`.

Start the service:

```bash
./mvnw spring-boot:run
```

`spring-boot-docker-compose` starts the containers from `api/compose.yaml` on startup and
stops them on shutdown — no manual `docker compose up` needed.

The service listens on <http://localhost:8080>.

## API docs

With the app running:

- Swagger UI — <http://localhost:8080/swagger-ui.html> (redirects to `/swagger-ui/index.html`)
- OpenAPI JSON — <http://localhost:8080/v3/api-docs>

## Build

```bash
cd api && ./mvnw clean package
```

Produces a runnable jar under `api/target/`, startable with `java -jar`.

## Health

Actuator is on: <http://localhost:8080/actuator/health>

## Deploy

Every push to `main` that changes more than `docs/` deploys the API to an Oracle Cloud VM: `.github/workflows/deploy.yml`
runs on a self-hosted runner on the VM, builds `api/Dockerfile` through
`docker-compose.prod.yml`, restarts the stack and waits for `/actuator/health` to report
`UP`. The VM is reachable only through a Cloudflare Tunnel. One-time setup, the secrets and
variables, and the security notes are in [deployment/README.md](deployment/README.md).

## License

See [LICENSE](LICENSE).
