# Stage 1: Build & Prisma Client Generation
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma/

RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src/

RUN npm run build

# Stage 2: Production Runtime
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Install openssl for Prisma runtime & wget for container healthcheck
RUN apk add --no-cache openssl wget

COPY package*.json ./
COPY prisma ./prisma/

RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi
RUN npm install --no-save prisma@5.22.0
RUN ./node_modules/.bin/prisma generate

COPY --from=builder /app/dist ./dist

# Security: Run as non-privileged node user
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:5000/api/health || exit 1

CMD ["sh", "-c", "node prisma/ensure-base-schema.mjs && ./node_modules/.bin/prisma migrate deploy && node dist/server.js"]
