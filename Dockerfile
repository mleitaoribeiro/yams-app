# syntax=docker/dockerfile:1

# Builds the Yams app (server + phone web app) and packs it into a small JRE image.
# Web stage: Node 26.14.0 (same as development) builds the frontend into `dist/`.
# Build stage: Zulu JDK 21 + sbt 1.13.1 (same toolchain as AGENTS.md) produce `server/stage`.
# Runtime stage: Zulu JRE 21 runs the staged launcher as a non-root user.

ARG SBT_VERSION=1.13.1

# Frontend tests and lint run in CI, not here: the image only needs the production build.
FROM node:26.14.0-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/ ./
RUN npm run build


FROM azul/zulu-openjdk:21 AS build
ARG SBT_VERSION
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL "https://github.com/sbt/sbt/releases/download/v${SBT_VERSION}/sbt-${SBT_VERSION}.tgz" \
    | tar -xz -C /opt
ENV PATH="/opt/sbt/bin:${PATH}"
WORKDIR /app

# Resolve the build and its dependencies first, so code changes do not re-download them.
COPY project/build.properties project/plugins.sbt project/Dependencies.scala project/
COPY build.sbt ./
RUN --mount=type=cache,target=/root/.cache/coursier \
    --mount=type=cache,target=/root/.sbt \
    --mount=type=cache,target=/root/.ivy2 \
    sbt -batch update

COPY modules modules
RUN --mount=type=cache,target=/root/.cache/coursier \
    --mount=type=cache,target=/root/.sbt \
    --mount=type=cache,target=/root/.ivy2 \
    sbt -batch server/stage


FROM azul/zulu-openjdk:21-jre
RUN groupadd --system yams && useradd --system --gid yams --home-dir /opt/yams yams
# Owned by root, so the server user can read the app but not change it. The game state lives in memory.
COPY --from=build /app/modules/server/target/universal/stage /opt/yams
COPY --from=web /web/dist /opt/yams/static
USER yams
WORKDIR /opt/yams

ENV YAMS_HTTP_HOST=0.0.0.0 \
    YAMS_HTTP_PORT=8080 \
    YAMS_STATIC_DIR=/opt/yams/static
EXPOSE 8080

ENTRYPOINT ["/opt/yams/bin/yams-server"]
