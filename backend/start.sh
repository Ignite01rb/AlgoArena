#!/bin/sh
set -e

# Set DATABASE_URL if it's not defined but ALGOSPHERE_DATABASE_URL is
if [ -z "$DATABASE_URL" ] && [ -n "$ALGOSPHERE_DATABASE_URL" ]; then
  export DATABASE_URL="$ALGOSPHERE_DATABASE_URL"
fi

# Detect database provider
PROVIDER="sqlite"
if [ -n "$DATABASE_URL" ]; then
  if echo "$DATABASE_URL" | grep -q "^postgres"; then
    PROVIDER="postgresql"
  elif echo "$DATABASE_URL" | grep -q "^mysql"; then
    PROVIDER="mysql"
  fi
fi

echo "Detected database provider: $PROVIDER"
node switch-db.js "$PROVIDER"

# Regenerate Prisma Client only if runtime provider differs from Docker build default (postgresql)
if [ "$PROVIDER" != "postgresql" ]; then
  npx prisma generate
fi

echo "Pushing Prisma schema for $PROVIDER..."
npx prisma db push --skip-generate

echo "Starting Node.js application..."
exec node dist/index.js
