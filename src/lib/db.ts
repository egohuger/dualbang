import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type {
  ConclusionVersion,
  DebateDetail,
  DebateMessage,
  DebateRole,
  DebateStatus,
  DebateSummary,
  ResearchItem,
  SearchRegion,
  SearchSourceItem,
} from "@/types/debate";

let dbInstance: DatabaseSync | null = null;

function getDbPath(): string {
  const configured = process.env.DATABASE_PATH?.trim() || "./data/debates.db";
  return path.isAbsolute(configured)
    ? configured
    : path.join(process.cwd(), configured);
}

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name?: string;
  }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS debates (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      context TEXT NOT NULL DEFAULT '',
      max_turns INTEGER NOT NULL DEFAULT 12,
      status TEXT NOT NULL DEFAULT 'active',
      pro_model TEXT NOT NULL DEFAULT '',
      con_model TEXT NOT NULL DEFAULT '',
      judge_model TEXT NOT NULL DEFAULT '',
      pro_context_tokens INTEGER NOT NULL DEFAULT 0,
      con_context_tokens INTEGER NOT NULL DEFAULT 0,
      conclusion TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debate_id TEXT NOT NULL,
      turn_index INTEGER NOT NULL DEFAULT 1,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      interrupted INTEGER NOT NULL DEFAULT 0,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (debate_id) REFERENCES debates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS research_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debate_id TEXT NOT NULL,
      query TEXT NOT NULL,
      region TEXT NOT NULL,
      provider TEXT NOT NULL,
      summary TEXT NOT NULL,
      sources_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (debate_id) REFERENCES debates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conclusions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debate_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      content TEXT NOT NULL,
      based_on_turns INTEGER NOT NULL DEFAULT 0,
      judge_model TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (debate_id) REFERENCES debates(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_debate_id ON messages(debate_id, id);
    CREATE INDEX IF NOT EXISTS idx_research_debate_id ON research_items(debate_id, id);
    CREATE INDEX IF NOT EXISTS idx_conclusions_debate_id ON conclusions(debate_id, version);
    CREATE INDEX IF NOT EXISTS idx_debates_created_at ON debates(created_at DESC);
  `);

  // Safe migrations if upgrading from v1 DB
  ensureColumn(db, "debates", "max_turns", "INTEGER NOT NULL DEFAULT 12");
  ensureColumn(db, "debates", "pro_context_tokens", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "debates", "con_context_tokens", "INTEGER NOT NULL DEFAULT 0");

  // If upgrading from v1 messages table (which had NOT NULL round/stage columns), migrate cleanly
  const msgCols = db.prepare(`PRAGMA table_info(messages)`).all() as Array<{
    name?: string;
  }>;
  if (msgCols.some((c) => c.name === "round")) {
    db.exec(`
      CREATE TABLE messages_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        debate_id TEXT NOT NULL,
        turn_index INTEGER NOT NULL DEFAULT 1,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        interrupted INTEGER NOT NULL DEFAULT 0,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (debate_id) REFERENCES debates(id) ON DELETE CASCADE
      );
      INSERT INTO messages_v2 (id, debate_id, turn_index, role, content, interrupted, prompt_tokens, completion_tokens, created_at)
      SELECT id, debate_id, COALESCE(round, 1), role, content, 0, 0, 0, created_at FROM messages;
      DROP TABLE messages;
      ALTER TABLE messages_v2 RENAME TO messages;
      CREATE INDEX IF NOT EXISTS idx_messages_debate_id ON messages(debate_id, id);
    `);
  } else {
    ensureColumn(db, "messages", "turn_index", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn(db, "messages", "interrupted", "INTEGER NOT NULL DEFAULT 0");
    ensureColumn(db, "messages", "prompt_tokens", "INTEGER NOT NULL DEFAULT 0");
    ensureColumn(db, "messages", "completion_tokens", "INTEGER NOT NULL DEFAULT 0");
  }

  dbInstance = db;
  return db;
}

export function createDebate(params: {
  id: string;
  topic: string;
  context: string;
  max_turns: number;
  pro_model: string;
  con_model: string;
  judge_model: string;
}): DebateDetail {
  const db = getDb();
  const now = Date.now();
  db.prepare(
    `INSERT INTO debates (
      id, topic, context, max_turns, status,
      pro_model, con_model, judge_model,
      pro_context_tokens, con_context_tokens,
      conclusion, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, 0, 0, '', ?, ?)`
  ).run(
    params.id,
    params.topic,
    params.context,
    params.max_turns,
    params.pro_model,
    params.con_model,
    params.judge_model,
    now,
    now
  );

  return {
    ...params,
    status: "active",
    pro_context_tokens: 0,
    con_context_tokens: 0,
    conclusion: "",
    conclusions: [],
    messages: [],
    research: [],
    created_at: now,
    updated_at: now,
  };
}

export function addDebateMessage(params: {
  debate_id: string;
  turn_index: number;
  role: DebateRole;
  content: string;
  interrupted?: boolean;
  prompt_tokens?: number;
  completion_tokens?: number;
}): DebateMessage {
  const db = getDb();
  const now = Date.now();
  const interrupted = params.interrupted ? 1 : 0;
  const promptTokens = params.prompt_tokens || 0;
  const completionTokens = params.completion_tokens || 0;

  const info = db
    .prepare(
      `INSERT INTO messages (debate_id, turn_index, role, content, interrupted, prompt_tokens, completion_tokens, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.debate_id,
      params.turn_index,
      params.role,
      params.content,
      interrupted,
      promptTokens,
      completionTokens,
      now
    );

  if (params.role === "pro" && promptTokens > 0) {
    db.prepare(
      `UPDATE debates SET pro_context_tokens = ?, updated_at = ? WHERE id = ?`
    ).run(promptTokens + completionTokens, now, params.debate_id);
  } else if (params.role === "con" && promptTokens > 0) {
    db.prepare(
      `UPDATE debates SET con_context_tokens = ?, updated_at = ? WHERE id = ?`
    ).run(promptTokens + completionTokens, now, params.debate_id);
  } else {
    db.prepare(`UPDATE debates SET updated_at = ? WHERE id = ?`).run(
      now,
      params.debate_id
    );
  }

  return {
    id: Number(info.lastInsertRowid),
    debate_id: params.debate_id,
    turn_index: params.turn_index,
    role: params.role,
    content: params.content,
    interrupted,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    created_at: now,
  };
}

export function addResearchItem(params: {
  debate_id: string;
  query: string;
  region: SearchRegion;
  provider: string;
  summary: string;
  sources: SearchSourceItem[];
}): ResearchItem {
  const db = getDb();
  const now = Date.now();
  const info = db
    .prepare(
      `INSERT INTO research_items (debate_id, query, region, provider, summary, sources_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.debate_id,
      params.query,
      params.region,
      params.provider,
      params.summary,
      JSON.stringify(params.sources),
      now
    );

  db.prepare(`UPDATE debates SET updated_at = ? WHERE id = ?`).run(
    now,
    params.debate_id
  );

  return {
    id: Number(info.lastInsertRowid),
    ...params,
    created_at: now,
  };
}

export function addConclusionVersion(params: {
  debate_id: string;
  content: string;
  based_on_turns: number;
  judge_model: string;
  status?: DebateStatus;
}): ConclusionVersion {
  const db = getDb();
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(version), 0) AS max_ver FROM conclusions WHERE debate_id = ?`
    )
    .get(params.debate_id) as { max_ver?: number } | undefined;
  const nextVersion = Number(row?.max_ver || 0) + 1;

  const info = db
    .prepare(
      `INSERT INTO conclusions (debate_id, version, content, based_on_turns, judge_model, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.debate_id,
      nextVersion,
      params.content,
      params.based_on_turns,
      params.judge_model,
      now
    );

  db.prepare(
    `UPDATE debates SET conclusion = ?, status = ?, updated_at = ? WHERE id = ?`
  ).run(params.content, params.status || "completed", now, params.debate_id);

  return {
    id: Number(info.lastInsertRowid),
    debate_id: params.debate_id,
    version: nextVersion,
    content: params.content,
    based_on_turns: params.based_on_turns,
    judge_model: params.judge_model,
    created_at: now,
  };
}

export function updateDebateConclusion(
  id: string,
  conclusion: string,
  status: DebateStatus = "completed"
): void {
  const db = getDb();
  const now = Date.now();
  db.prepare(
    `UPDATE debates SET conclusion = ?, status = ?, updated_at = ? WHERE id = ?`
  ).run(conclusion, status, now, id);
}

export function updateDebateModels(
  id: string,
  models: { pro_model?: string; con_model?: string; judge_model?: string }
): void {
  const db = getDb();
  const now = Date.now();
  if (models.pro_model) {
    db.prepare(`UPDATE debates SET pro_model = ?, updated_at = ? WHERE id = ?`).run(
      models.pro_model,
      now,
      id
    );
  }
  if (models.con_model) {
    db.prepare(`UPDATE debates SET con_model = ?, updated_at = ? WHERE id = ?`).run(
      models.con_model,
      now,
      id
    );
  }
  if (models.judge_model) {
    db.prepare(`UPDATE debates SET judge_model = ?, updated_at = ? WHERE id = ?`).run(
      models.judge_model,
      now,
      id
    );
  }
}

export function updateDebateMaxTurns(id: string, maxTurns: number): boolean {
  const db = getDb();
  const now = Date.now();
  const clamped = Math.min(30, Math.max(4, Math.round(maxTurns)));
  const info = db
    .prepare(`UPDATE debates SET max_turns = ?, updated_at = ? WHERE id = ?`)
    .run(clamped, now, id);
  return Number(info.changes) > 0;
}

export function listDebates(limit = 60): DebateSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, topic, context, max_turns, status, pro_model, con_model, judge_model,
              pro_context_tokens, con_context_tokens, created_at, updated_at
       FROM debates
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit) as unknown as DebateSummary[];
  return rows.map((row) => ({ ...row }));
}

export function getDebateById(id: string): DebateDetail | null {
  const db = getDb();
  const debate = db
    .prepare(
      `SELECT id, topic, context, max_turns, status, pro_model, con_model, judge_model,
              pro_context_tokens, con_context_tokens, conclusion, created_at, updated_at
       FROM debates
       WHERE id = ?`
    )
    .get(id) as unknown as (DebateSummary & { conclusion: string }) | undefined;

  if (!debate) return null;

  const messages = (
    db
      .prepare(
        `SELECT id, debate_id, turn_index, role, content, interrupted, prompt_tokens, completion_tokens, created_at
         FROM messages
         WHERE debate_id = ?
         ORDER BY id ASC`
      )
      .all(id) as unknown as DebateMessage[]
  ).map((m) => ({ ...m }));

  const researchRows = db
    .prepare(
      `SELECT id, debate_id, query, region, provider, summary, sources_json, created_at
       FROM research_items
       WHERE debate_id = ?
       ORDER BY id ASC`
    )
    .all(id) as unknown as Array<{
    id: number;
    debate_id: string;
    query: string;
    region: SearchRegion;
    provider: string;
    summary: string;
    sources_json: string;
    created_at: number;
  }>;

  const research: ResearchItem[] = researchRows.map((r) => {
    let sources: SearchSourceItem[] = [];
    try {
      sources = JSON.parse(r.sources_json || "[]");
    } catch {
      sources = [];
    }
    return {
      id: r.id,
      debate_id: r.debate_id,
      query: r.query,
      region: r.region,
      provider: r.provider,
      summary: r.summary,
      sources,
      created_at: r.created_at,
    };
  });

  const conclusionRows = (
    db
      .prepare(
        `SELECT id, debate_id, version, content, based_on_turns, judge_model, created_at
         FROM conclusions
         WHERE debate_id = ?
         ORDER BY version ASC`
      )
      .all(id) as unknown as ConclusionVersion[]
  ).map((c) => ({ ...c }));

  // Backfill legacy single conclusion if conclusions table has no entry yet
  if (conclusionRows.length === 0 && debate.conclusion?.trim()) {
    const aiTurns = messages.filter((m) => m.role !== "user").length;
    conclusionRows.push({
      debate_id: id,
      version: 1,
      content: debate.conclusion,
      based_on_turns: aiTurns,
      judge_model: debate.judge_model || "",
      created_at: debate.updated_at,
    });
  }

  return {
    ...debate,
    conclusions: conclusionRows,
    messages,
    research,
  };
}

export function deleteDebate(id: string): boolean {
  const db = getDb();
  const info = db.prepare(`DELETE FROM debates WHERE id = ?`).run(id);
  return Number(info.changes) > 0;
}
