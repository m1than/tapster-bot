import { getPrisma } from "../provider/prisma.provider.js";
import { createLogger } from "../shared/logger.js";

const log = createLogger("user-repo");

export interface UserRecord {
  id: number;
  telegramId: bigint;
  username: string | null;
  firstName: string | null;
  totalClicks: bigint;
  createdAt: Date;
  updatedAt: Date;
}

// Raw row shape coming back from PostgreSQL (snake_case)
interface UserRow {
  id: number;
  telegram_id: bigint;
  username: string | null;
  first_name: string | null;
  total_clicks: bigint;
  created_at: Date;
  updated_at: Date;
}

const COLUMNS = `id, telegram_id, username, first_name, total_clicks, created_at, updated_at`;

function mapRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    telegramId: row.telegram_id,
    username: row.username,
    firstName: row.first_name,
    totalClicks: row.total_clicks,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function upsertByTelegramId(
  telegramId: bigint,
  username: string | null,
  firstName: string | null,
): Promise<UserRecord> {
  const prisma = getPrisma();

  const rows = await prisma.$queryRawUnsafe<UserRow[]>(
    `INSERT INTO users (telegram_id, username, first_name, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (telegram_id)
       DO UPDATE SET username = $2, first_name = $3, updated_at = now()
     RETURNING ${COLUMNS}`,
    telegramId,
    username,
    firstName,
  );

  const record = mapRow(rows[0]);
  log.info(
    { userId: record.id, telegramId: telegramId.toString(), username },
    "User upserted",
  );
  return record;
}

export async function findByTelegramId(
  telegramId: bigint,
): Promise<UserRecord | null> {
  const prisma = getPrisma();

  const rows = await prisma.$queryRawUnsafe<UserRow[]>(
    `SELECT ${COLUMNS} FROM users WHERE telegram_id = $1`,
    telegramId,
  );

  return rows[0] ? mapRow(rows[0]) : null;
}

export async function findById(id: number): Promise<UserRecord | null> {
  const prisma = getPrisma();

  const rows = await prisma.$queryRawUnsafe<UserRow[]>(
    `SELECT ${COLUMNS} FROM users WHERE id = $1`,
    id,
  );

  return rows[0] ? mapRow(rows[0]) : null;
}

export async function findByIds(ids: number[]): Promise<UserRecord[]> {
  if (ids.length === 0) return [];
  const prisma = getPrisma();

  const rows = await prisma.$queryRawUnsafe<UserRow[]>(
    `SELECT ${COLUMNS} FROM users WHERE id = ANY($1::int[])`,
    ids,
  );

  return rows.map(mapRow);
}

export async function batchIncrementClicks(
  increments: Array<{ telegramId: bigint; delta: bigint }>,
): Promise<void> {
  if (increments.length === 0) return;
  const prisma = getPrisma();

  const placeholders: string[] = [];
  const params: bigint[] = [];

  for (let i = 0; i < increments.length; i++) {
    const p = i * 2 + 1;
    placeholders.push(`($${p}::bigint, $${p + 1}::bigint)`);
    params.push(increments[i].telegramId, increments[i].delta);
  }

  await prisma.$executeRawUnsafe(
    `WITH batch(telegram_id, delta) AS (VALUES ${placeholders.join(", ")})
     UPDATE users u
     SET total_clicks = u.total_clicks + b.delta, updated_at = now()
     FROM batch b
     WHERE u.telegram_id = b.telegram_id`,
    ...params,
  );

  const totalDelta = increments.reduce((sum, i) => sum + i.delta, 0n);
  log.info(
    { users: increments.length, totalClicks: totalDelta.toString() },
    "Batch persisted to PostgreSQL",
  );
}
