import fs from 'fs';
import path from 'path';
import { prisma } from './db';

function isSqliteDatabase(): boolean {
  const url = process.env.DATABASE_URL || process.env.ALGOSPHERE_DATABASE_URL;
  if (url) {
    return url.startsWith('file:') || url.startsWith('sqlite:///');
  }
  const schemaPath = path.resolve(__dirname, '../../prisma/schema.prisma');
  if (fs.existsSync(schemaPath)) {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    return /provider\s*=\s*"sqlite"/.test(schema);
  }
  return false;
}

/**
 * Prisma generates `"id" BIGINT NOT NULL PRIMARY KEY` for `BigInt @id @default(autoincrement())`
 * on SQLite, which does not auto-increment in SQLite and fails inserts with P2011.
 * This upgrades any affected SQLite tables to `"id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT`.
 */
export async function ensureSqliteAutoincrement(): Promise<void> {
  if (!isSqliteDatabase()) {
    return;
  }

  const tables = await prisma.$queryRaw<Array<{ name: string; sql: string }>>`
    SELECT name, sql
    FROM sqlite_master
    WHERE type = 'table'
      AND name NOT LIKE 'sqlite_%'
      AND sql LIKE '%"id" BIGINT NOT NULL PRIMARY KEY%'
  `;

  if (tables.length === 0) {
    return;
  }

  const indexes = await prisma.$queryRaw<Array<{ name: string; tbl_name: string; sql: string | null }>>`
    SELECT name, tbl_name, sql
    FROM sqlite_master
    WHERE type = 'index'
      AND sql IS NOT NULL
  `;

  const tableNames = new Set(tables.map(t => t.name));

  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = OFF;');
  try {
    for (const table of tables) {
      const tempName = `__tmp_${table.name}`;
      const fixedCreateSql = table.sql
        .replace(
          new RegExp(`^CREATE TABLE\\s+"?${table.name}"?`, 'i'),
          `CREATE TABLE "${tempName}"`
        )
        .replace('"id" BIGINT NOT NULL PRIMARY KEY', '"id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT');

      await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "${tempName}";`);
      await prisma.$executeRawUnsafe(fixedCreateSql);
      await prisma.$executeRawUnsafe(`INSERT INTO "${tempName}" SELECT * FROM "${table.name}";`);
      await prisma.$executeRawUnsafe(`DROP TABLE "${table.name}";`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "${tempName}" RENAME TO "${table.name}";`);
    }

    for (const idx of indexes) {
      if (tableNames.has(idx.tbl_name) && idx.sql) {
        await prisma.$executeRawUnsafe(idx.sql);
      }
    }
  } finally {
    await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
  }
}
