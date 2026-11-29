# Stage 1: Build & Prisma Client Generation
FROM node:20-alpine AS builder

WORKDIR /app

# Copy root workspace configs if any or package files
COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src/

RUN npm run build

# Stage 2: Production Runtime
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Install openssl for Prisma runtime
RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci --only=production
RUN npx prisma generate

COPY --from=builder /app/dist ./dist

# Security: Run as non-privileged node user
USER node

EXPOSE 5000

CMD ["node", "dist/server.js"]

