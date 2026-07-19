# syntax=docker/dockerfile:1

# --- Stage 1: Build ---
FROM node:22-alpine AS builder

WORKDIR /app

# Install dependencies (including dev deps for the TypeScript build)
COPY package*.json ./
RUN npm ci

# Compile TypeScript to dist/
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Prune dev dependencies so only production deps remain
RUN npm prune --omit=dev

# --- Stage 2: Runtime ---
FROM node:22-alpine AS runner

ENV NODE_ENV=production
WORKDIR /app

# Run as the built-in non-root user for better security
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/package.json ./package.json

USER node

EXPOSE 3000

CMD ["node", "dist/server.js"]
