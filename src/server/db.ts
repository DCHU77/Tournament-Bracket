// The only file that talks to the database. Runs on the server, never in the browser.
import { Pool, type PoolClient } from "pg";
import { buildBracket, clearResult, reportResult, type Results } from "../lib/bracket";

let pool: Pool | undefined;
let schemaReady = false;

export const hasDatabase = () => Boolean(process.env.DATABASE_URL);

export interface Tournament {
  teams: string[]; // in seed order
  results: Results; // match id -> who won
}

/** Runs some queries as one transaction: either all of them happen, or none do. */
async function transaction<T>(write: boolean, work: (db: PoolClient) => Promise<T>): Promise<T> {
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const db = await pool.connect();
  try {
    await db.query(write ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ");
    // Writers wait in line, so two staff members can't change the bracket at the same moment.
    if (write) await db.query("SELECT pg_advisory_xact_lock(1)");
    const value = await work(db);
    await db.query("COMMIT");
    return value;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

/** Creates the two tables the first time the site runs. */
async function ensureSchema() {
  if (schemaReady) return;
  await transaction(true, async (db) => {
    await db.query(`
      CREATE TABLE IF NOT EXISTS teams (
        seed INT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE
      )`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS results (
        match_id    INT PRIMARY KEY,
        winner      TEXT NOT NULL,
        score_a     INT,
        score_b     INT,
        reported_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
  });
  schemaReady = true;
}

async function read(db: PoolClient): Promise<Tournament> {
  const teams = await db.query("SELECT name FROM teams ORDER BY seed");
  const rows = await db.query("SELECT match_id, winner, score_a, score_b FROM results");
  const results: Results = {};
  for (const row of rows.rows) {
    results[row.match_id] = {
      winner: row.winner,
      score: row.score_a === null ? undefined : [row.score_a, row.score_b],
    };
  }
  return { teams: teams.rows.map((row) => row.name), results };
}

export async function loadTournament(): Promise<Tournament> {
  await ensureSchema();
  return transaction(false, read);
}

/** Replaces the team list. This also wipes all results. */
export async function saveTeams(names: string[], replaceResults: boolean) {
  buildBracket(names); // throws if the list is too short, too long, or has duplicates
  await ensureSchema();
  await transaction(true, async (db) => {
    const { results } = await read(db);
    if (Object.keys(results).length > 0 && !replaceResults) {
      throw new Error("Matches have already been played. Tick the box to erase them and start over.");
    }
    await db.query("DELETE FROM results");
    await db.query("DELETE FROM teams");
    for (const [i, name] of names.entries()) {
      // $1 and $2 keep user input separate from the SQL, which prevents SQL injection.
      await db.query("INSERT INTO teams (seed, name) VALUES ($1, $2)", [i + 1, name]);
    }
  });
}

export async function saveResult(matchId: number, winner: string, score?: [number, number]) {
  await ensureSchema();
  await transaction(true, async (db) => {
    const { teams, results } = await read(db);
    // The engine checks that the report makes sense before anything is saved.
    reportResult(buildBracket(teams), results, matchId, winner, score);
    await db.query("INSERT INTO results (match_id, winner, score_a, score_b) VALUES ($1, $2, $3, $4)", [
      matchId,
      winner,
      score?.[0] ?? null,
      score?.[1] ?? null,
    ]);
  });
}

export async function deleteResult(matchId: number) {
  await ensureSchema();
  await transaction(true, async (db) => {
    const { teams, results } = await read(db);
    clearResult(buildBracket(teams), results, matchId); // refuses if later matches depend on it
    await db.query("DELETE FROM results WHERE match_id = $1", [matchId]);
  });
}
