FROM node:18-alpine AS base

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app

# Install build tools required to compile sqlite3 native module on Alpine (musl)
RUN apk add --no-cache python3 make g++

# Copy package files
COPY package.json package-lock.json* ./

# Use --build-from-source so sqlite3 compiles against Alpine's musl libc
# instead of using a prebuilt glibc binary that would segfault at runtime.
RUN npm install

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Accept build arguments for backend URL (used by server-side API routes)
ARG NEXT_PUBLIC_BACKEND_URL=http://backend:8000
ENV NEXT_PUBLIC_BACKEND_URL=${NEXT_PUBLIC_BACKEND_URL}

# Build the Next.js application
RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
# Runtime env for server-side API routes to reach backend container
ENV NEXT_PUBLIC_BACKEND_URL=http://backend:8000
# Store the SQLite DB in /data so it can be mounted as a volume
ENV DATABASE_PATH=/data/company.db

# Create a non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Create the data directory and give nextjs user ownership
RUN mkdir -p /data && chown nextjs:nodejs /data

# Copy built application
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Copy only the sqlite3 native module (compiled for Alpine musl) into the standalone output.
# The standalone build bundles all JS; only the .node binary needs to be carried over.
COPY --from=deps --chown=nextjs:nodejs /app/node_modules/sqlite3 ./node_modules/sqlite3

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
