# Use Node.js 22 because pdfjs-dist requires Node >=22.13.
FROM node:22-bookworm-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libcairo2 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libjpeg62-turbo \
    libgif7 \
    librsvg2-2 \
  && rm -rf /var/lib/apt/lists/*

# Install dependencies only when needed
FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    pkg-config \
    libcairo2-dev \
    libpango1.0-dev \
    libjpeg-dev \
    libgif-dev \
    librsvg2-dev \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG APP_RELEASE=local

# Environment variables must be provided at build time if needed by Next.js
# For standalone output, they are mostly needed at runtime.
ENV NEXT_TELEMETRY_DISABLED 1

RUN printf '%s\n' "${APP_RELEASE}" > .release

RUN npx prisma generate
RUN npm run build
RUN npm run check:runtime-deps

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app
ARG APP_RELEASE=local

LABEL org.opencontainers.image.title="ORI CRUIT HUB" \
      org.opencontainers.image.source="https://github.com/ib4d/folga-intermediario-hub" \
      org.opencontainers.image.revision="${APP_RELEASE}"

ARG APP_RELEASE=local
LABEL org.opencontainers.image.title="ORI CRUIT HUB" \
      org.opencontainers.image.source="https://github.com/ib4d/folga-intermediario-hub" \
      org.opencontainers.image.revision="${APP_RELEASE}"

ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1
ENV HOME /tmp
ENV NPM_CONFIG_CACHE /tmp/.npm

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Empty named volumes inherit ownership from these mount points. Keep both the
# production default and synthetic local-storage path writable by the runtime
# user before Compose mounts a fresh volume over either directory.
RUN mkdir -p /app/private-uploads /tmp/ori-synthetic-private-uploads \
  && chown nextjs:nodejs /app/private-uploads /tmp/ori-synthetic-private-uploads \
  && chmod 700 /app/private-uploads /tmp/ori-synthetic-private-uploads

COPY --from=builder /app/public ./public
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/.release ./.release
COPY --from=builder --chown=nextjs:nodejs /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma/migrations ./prisma/migrations
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.bin ./node_modules/.bin
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/bmp-js ./node_modules/bmp-js
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/is-url ./node_modules/is-url
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/node-fetch ./node_modules/node-fetch
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/regenerator-runtime ./node_modules/regenerator-runtime
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/tesseract.js ./node_modules/tesseract.js
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/tesseract.js-core ./node_modules/tesseract.js-core
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/wasm-feature-detect ./node_modules/wasm-feature-detect
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/zlibjs ./node_modules/zlibjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-production-env.mjs ./scripts/check-production-env.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-permissions.mjs ./scripts/check-permissions.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-production-smoke.mjs ./scripts/check-production-smoke.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-monitoring.mjs ./scripts/check-monitoring.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-release.mjs ./scripts/check-release.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-smtp.mjs ./scripts/check-smtp.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-broker-regressions.mjs ./scripts/check-broker-regressions.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/tenant-audit.mjs ./scripts/tenant-audit.mjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/tenant-prune.mjs ./scripts/tenant-prune.mjs
COPY --from=builder --chown=nextjs:nodejs /app/src/lib/permissions.ts ./src/lib/permissions.ts
COPY --from=builder --chown=nextjs:nodejs /app/src/lib/brokers ./src/lib/brokers
COPY --from=builder --chown=nextjs:nodejs /app/src/lib/providers ./src/lib/providers

# Set the correct permission for production prerender/cache output.
RUN mkdir .next-prod
RUN chown nextjs:nodejs .next-prod

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder --chown=nextjs:nodejs /app/.next-prod/standalone ./
# PDF.js loads the worker, fonts and its native canvas dynamically at runtime.
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/pdfjs-dist ./node_modules/pdfjs-dist
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@napi-rs ./node_modules/@napi-rs
COPY --from=builder --chown=nextjs:nodejs /app/.next-prod/static ./.next-prod/static

RUN chown -R nextjs:nodejs public

USER nextjs

COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-pdf-runtime.mjs ./scripts/check-pdf-runtime.mjs
RUN node scripts/check-pdf-runtime.mjs

EXPOSE 3000

ENV PORT 3000
# set hostname to localhost
ENV HOSTNAME "0.0.0.0"

# server.js is created by next build from the standalone output
# https://nextjs.org/docs/pages/api-reference/next-config-js/output
CMD ["node", "server.js"]

# The synthetic-only image is a separate target so the production runner never
# contains the synthetic seed script.
FROM runner AS synthetic-runner
COPY --from=builder --chown=nextjs:nodejs /app/prisma/seed-synthetic.mjs ./prisma/seed-synthetic.mjs
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/bcryptjs ./node_modules/bcryptjs
