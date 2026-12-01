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
# Dummy build-time env so server modules that import env.ts can compile. It must pass the
# production checks (TLS: sslmode=verify-full); nothing connects at build time.
# STANDALONE_OUTPUT enables next.config `output: "standalone"` for this image.
ENV STANDALONE_OUTPUT=1 \
    NODE_ENV=production \
    APP_ORIGIN=http://localhost:3000 \
    PORT=3000 \
    LOG_LEVEL=info \
    POSTGRES_PASSWORD=build-postgres-password \
    SF_APP_PASSWORD=build-app-password \
    SF_MIGRATOR_PASSWORD=build-migrator-password \
    DATABASE_URL=postgresql://sf_app:build-app-password@127.0.0.1:5432/fintech_secure_saas?sslmode=verify-full \
    DATABASE_MIGRATOR_URL=postgresql://sf_migrator:build-migrator-password@127.0.0.1:5432/fintech_secure_saas?sslmode=verify-full \
    FIELD_ENCRYPTION_KEY_VERSION=v1 \
    FIELD_ENCRYPTION_KEYRING='{"v1":"BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc="}' \
    AUDIT_SEARCH_HMAC_KEY=CAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAg= \
    STRIPE_SECRET_KEY=rk_test_xxxxxxxxxxxxxxxxxxxxxxxx \
    STRIPE_WEBHOOK_SECRET=whsec_xxxxxxxxxxxxxxxxxxxxxxxx \
    STRIPE_MODE=test \
    KYC_ADAPTER=mock \
    KYC_WEBHOOK_SECRET=kyc-xxxxxxxxxxxxxxxxxxxxxxxx \
    COOKIE_SECURE=true \
    TRUST_PROXY=false
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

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
