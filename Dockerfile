# syntax=docker/dockerfile:1

ARG NODE_VERSION=26
ARG GO_VERSION=1.27
ARG ALPINE_VERSION=3.24

# Frontend base: Node + the pnpm version pinned in package.json's packageManager field
FROM mirror.gcr.io/library/node:${NODE_VERSION}-alpine${ALPINE_VERSION} AS frontend-base
WORKDIR /app
COPY frontend/package.json ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"

# Node dependencies stage
FROM frontend-base AS frontend-dependencies
COPY frontend/pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# Build Nuxt (frontend) stage
FROM frontend-base AS frontend-builder
COPY frontend .
COPY --from=frontend-dependencies /app/node_modules ./node_modules
RUN pnpm build

# Go dependencies stage
FROM mirror.gcr.io/library/golang:${GO_VERSION}-alpine${ALPINE_VERSION} AS builder-dependencies
WORKDIR /go/src/app
COPY ./backend/go.mod ./backend/go.sum ./
RUN go mod download

# Build API stage
FROM builder-dependencies AS builder
ARG TARGETOS
ARG TARGETARCH
ARG BUILD_TIME
ARG COMMIT
ARG VERSION

COPY ./backend .

# Replace any stale embedded frontend with the fresh build
RUN rm -rf ./app/api/static/public
COPY --from=frontend-builder /app/.output/public ./app/api/static/public

# arm and riscv64 build with `nodynamic` (bundled WASM codecs); other arches load
# libwebp/libavif/libheif/libjxl at runtime via purego, so CGO stays disabled everywhere.
RUN --mount=type=cache,target=/root/.cache/go-build \
    case "$TARGETARCH" in arm|riscv64) TAGS=nodynamic ;; *) TAGS= ;; esac; \
    echo "building $TARGETOS/$TARGETARCH tags=[$TAGS]"; \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build \
        -ldflags "-s -w -X main.commit=$COMMIT -X main.buildTime=$BUILD_TIME -X main.version=$VERSION" \
        -tags "$TAGS" -o /go/bin/api -v ./app/api/*.go

# Production stage
FROM mirror.gcr.io/library/alpine:${ALPINE_VERSION}
ARG TARGETARCH
ENV HBOX_MODE=production
ENV HBOX_STORAGE_CONN_STRING=file:///?no_tmp_dir=true
ENV HBOX_STORAGE_PREFIX_PATH=data
ENV HBOX_DATABASE_SQLITE_PATH=/data/homecrate.db?_pragma=busy_timeout=2000&_pragma=journal_mode=WAL&_fk=1&_time_format=sqlite

# Runtime dependencies; image codec libraries only where the binary loads them dynamically
RUN apk --no-cache add ca-certificates wget mosquitto-clients && \
    case "$TARGETARCH" in arm|riscv64) ;; *) apk --no-cache add libwebp libavif libheif libjxl ;; esac

COPY --from=builder --chmod=755 /go/bin/api /app/api

# Labels and configuration for the final image
LABEL Name=homecrate Version=0.0.1
LABEL org.opencontainers.image.source="https://github.com/frozenbug-dev/homecrate"

# Expose necessary ports for Homecrate
EXPOSE 7745
WORKDIR /app

# Healthcheck configuration
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD [ "wget", "--no-verbose", "--tries=1", "-O", "-", "http://localhost:7745/api/v1/status" ]

# Persist volume
VOLUME [ "/data" ]

# HBOX_AUTH_API_KEY_PEPPER (>= 32 bytes) must be provided at runtime; the server refuses to start without it.
ENTRYPOINT [ "/app/api" ]
CMD [ "/data/config.yml" ]
