// The shared vocabulary for the bracket code.
// Read this file first. Everything else is built from these shapes.

export type TeamId = string;

/**
 * Where one side of a match gets its team from.
 * - seed:     a starting seed (only used in the very first round)
 * - winnerOf: whoever wins another match
 * - loserOf:  whoever loses another match (this is how teams drop into the losers bracket)
 */
export type Source =
  | { kind: "seed"; seed: number }
  | { kind: "winnerOf"; match: number }
  | { kind: "loserOf"; match: number };

/** W = winners bracket, L = losers bracket, GF = grand final */
export type BracketSide = "W" | "L" | "GF";

export interface Match {
  id: number;
  side: BracketSide;
  /** Round number inside its own side, starting at 1 */
  round: number;
  /** Position inside the round, starting at 0 */
  index: number;
  a: Source;
  b: Source;
  /** 1 means a single game, 3 means first to 2 wins, and so on */
  bestOf: number;
  /**
   * Only set on the grand final "reset" match. It holds the id of the first grand final.
   * The reset is only played if the losers bracket champion wins the first one.
   */
  resetOf: number | null;
}

/** The fixed shape of a tournament. It never changes once built. */
export interface Bracket {
  /** Team ids in seed order, so teams[0] is seed 1 */
  teams: TeamId[];
  /** The bracket is padded up to a power of two (8 teams stays 8, 10 teams becomes 16) */
  size: number;
  /** Listed so that every match comes after the matches it depends on */
  matches: Match[];
}

/** The only thing we store while a tournament runs: who won which match. */
export interface Result {
  winner: TeamId;
  /** [score for side a, score for side b], optional */
  score?: [number, number];
}

/** match id -> result */
export type Results = Record<number, Result>;

/** Who is standing in one slot of a match right now */
export type Entrant =
  | { kind: "team"; id: TeamId }
  | { kind: "bye" } // a slot that will never have a team in it (empty because of padding)
  | { kind: "tbd" }; // a team will be here, but the earlier match isn't finished yet

export type MatchStatus =
  | "waiting" // can't be played yet, still waiting on earlier matches
  | "ready" // both teams known, no result yet. These are the matches staff can report.
  | "done" // a result has been recorded
  | "bye" // one real team and one empty slot, so the team advances automatically
  | "void" // both slots empty, nobody plays here
  | "skipped"; // the grand final reset, not needed because the undefeated team won

/** A match combined with who is in it right now. This is what the website will display. */
export interface MatchView {
  match: Match;
  a: Entrant;
  b: Entrant;
  status: MatchStatus;
  winner: Entrant;
  loser: Entrant;
}

export interface BracketOptions {
  /** Games per match for everything except the grand final. Default 1. */
  bestOf?: number;
  /** Games per match for the grand final. Default 3. */
  grandFinalBestOf?: number;
}
