# syntax=docker/dockerfile:1

# ---- deps: install production-resolved node_modules ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

# ---- builder: compile the Next.js standalone output ----
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- runner: minimal runtime image ----
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Non-root user
RUN addgroup -g 1001 nodejs && adduser -u 1001 -G nodejs -S nextjs

# Standalone server + static assets + public files
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Writable data dirs owned by the runtime user. Docker initializes a named
# volume's ownership from the image dir it's mounted over, so pre-creating these
# (uploads + alert/config state) keeps the non-root user able to write to the
# violet-files / violet-state volumes from docker-compose.yml.
RUN mkdir -p /app/.violet-files /app/.violet-state \
  && chown nextjs:nodejs /app/.violet-files /app/.violet-state

USER nextjs
EXPOSE 3000

# VIOLET_AGENT_URL is injected at runtime (see docker-compose.yml / DEPLOYMENT.md).
CMD ["node", "server.js"]
