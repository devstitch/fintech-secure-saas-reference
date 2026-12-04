# FinTech Secure SaaS — multi-stage production image (Next.js standalone).
# Secrets are injected at runtime via env; never COPY .env into the image.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Prisma Client must be generated before `next build` (Role/Status enums).
RUN npx prisma generate
# The build needs NO app configuration or secrets (FJ2): nothing reads env at import time and
# config is validated when the server starts (src/instrumentation.ts). Never add keys here.
# STANDALONE_OUTPUT enables next.config `output: "standalone"` for this image.
ENV STANDALONE_OUTPUT=1 \
    NODE_ENV=production
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# Identifies images built from this Dockerfile (J2-T4 rejects foreign retags).
LABEL com.devstitch.fintech-secure-saas="1"

# Non-root user (J2-T4). npm/npx/corepack are not needed at runtime (CMD is `node server.js`);
# removing them shrinks the attack surface and keeps their bundled deps out of the Trivy scan (F-18).
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
            /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
