import '../config';
import { PrismaClient } from '@prisma/client';

const rawDatabaseUrl = process.env.DATABASE_URL || process.env.ALGOSPHERE_DATABASE_URL;
const datasourceUrl =
  rawDatabaseUrl && rawDatabaseUrl.startsWith('sqlite:///')
    ? `file:${rawDatabaseUrl.slice('sqlite:///'.length)}`
    : rawDatabaseUrl;

export const prisma = new PrismaClient(
  datasourceUrl
    ? {
        datasources: {
          db: {
            url: datasourceUrl,
          },
        },
      }
    : undefined
);

