# syntax=docker/dockerfile:1

# Builds the Yams server and packs it into a small JRE image.
# Build stage: Zulu JDK 21 + sbt 1.13.1 (same toolchain as AGENTS.md) produce `server/stage`.
# Runtime stage: Zulu JRE 21 runs the staged launcher as a non-root user.

ARG SBT_VERSION=1.13.1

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
COPY --from=build --chown=yams:yams /app/modules/server/target/universal/stage /opt/yams
USER yams
WORKDIR /opt/yams

ENV YAMS_HTTP_HOST=0.0.0.0 \
    YAMS_HTTP_PORT=8080
EXPOSE 8080

ENTRYPOINT ["/opt/yams/bin/yams-server"]
