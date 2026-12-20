import type { Bracket, BracketOptions, Match, BracketSide, Source, TeamId } from "./types";

export const MIN_TEAMS = 4;
export const MAX_TEAMS = 64;

/**
 * The order seeds are placed in the first round, so that strong seeds meet weak seeds
 * and the top seeds can only meet late in the bracket.
 *
 *   seedOrder(4) -> [1, 4, 2, 3]
 *   seedOrder(8) -> [1, 8, 4, 5, 2, 7, 3, 6]
 *
 * Read it in pairs: 1 vs 8, 4 vs 5, 2 vs 7, 3 vs 6.
 * It works by building the smaller bracket first, then pairing each seed with
 * its "mirror" (size + 1 - seed).
 */
export function seedOrder(size: number): number[] {
  if (size === 1) return [1];
  const smaller = seedOrder(size / 2);
  return smaller.flatMap((seed) => [seed, size + 1 - seed]);
}

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

const seed = (n: number): Source => ({ kind: "seed", seed: n });
const winnerOf = (m: Match): Source => ({ kind: "winnerOf", match: m.id });
const loserOf = (m: Match): Source => ({ kind: "loserOf", match: m.id });

/**
 * Builds the full double elimination structure for the given teams.
 * `teams` must be listed in seed order (best team first).
 *
 * Nothing about results lives here. This only answers "who plays whom, and where
 * do the winners and losers go next?"
 */
export function buildBracket(teams: TeamId[], options: BracketOptions = {}): Bracket {
  if (teams.length < MIN_TEAMS || teams.length > MAX_TEAMS) {
    throw new Error(`A bracket needs between ${MIN_TEAMS} and ${MAX_TEAMS} teams, got ${teams.length}`);
  }
  if (new Set(teams).size !== teams.length) {
    throw new Error("Every team needs a unique id");
  }

  const bestOf = options.bestOf ?? 1;
  const grandFinalBestOf = options.grandFinalBestOf ?? 3;
  for (const n of [bestOf, grandFinalBestOf]) {
    if (!Number.isInteger(n) || n < 1 || n % 2 === 0) {
      throw new Error(`bestOf must be an odd whole number (1, 3, 5...), got ${n}`);
    }
  }

  const size = nextPowerOfTwo(teams.length);
  const rounds = Math.log2(size); // 8 teams -> 3 winners rounds

  const matches: Match[] = [];
  let nextId = 1;

  const add = (
    side: BracketSide,
    round: number,
    index: number,
    a: Source,
    b: Source,
    games = bestOf,
    resetOf: number | null = null,
  ): Match => {
    const match: Match = { id: nextId++, side, round, index, a, b, bestOf: games, resetOf };
    matches.push(match);
    return match;
  };

  // W[0] holds winners round 1, W[1] holds winners round 2, and so on. Same idea for L.
  const W: Match[][] = [];
  const L: Match[][] = [];

  // Winners round 1: seeds paired up using the seed order.
  const order = seedOrder(size);
  W[0] = [];
  for (let i = 0; i < size / 2; i++) {
    W[0].push(add("W", 1, i, seed(order[2 * i]), seed(order[2 * i + 1])));
  }

  // Losers round 1: the losers of winners round 1 play each other.
  L[0] = [];
  for (let i = 0; i < W[0].length / 2; i++) {
    L[0].push(add("L", 1, i, loserOf(W[0][2 * i]), loserOf(W[0][2 * i + 1])));
  }

  // Winners round r: winners of the previous round play each other.
  const addWinnersRound = (r: number) => {
    const previous = W[r - 2];
    W[r - 1] = [];
    for (let i = 0; i < previous.length / 2; i++) {
      W[r - 1].push(add("W", r, i, winnerOf(previous[2 * i]), winnerOf(previous[2 * i + 1])));
    }
  };

  // "Drop-down" losers round. Teams that just lost in winners round r fall into the
  // losers bracket here, and each one plays a team that has survived the losers bracket.
  // This is the heart of double elimination.
  const addDropRound = (r: number) => {
    const losersRound = 2 * (r - 1);
    const survivors = L[losersRound - 2];
    const droppers = W[r - 1];
    // On even rounds, flip the order of the droppers. Without this, a team that just
    // lost to someone could be sent straight back to play that same team again.
    const droppingIn = r % 2 === 0 ? [...droppers].reverse() : droppers;
    L[losersRound - 1] = [];
    for (let i = 0; i < survivors.length; i++) {
      L[losersRound - 1].push(
        add("L", losersRound, i, winnerOf(survivors[i]), loserOf(droppingIn[i])),
      );
    }
  };

  // "Consolidation" losers round. Nobody new drops in, the survivors just play each
  // other, which halves the number of teams left in the losers bracket.
  const addConsolidationRound = (r: number) => {
    const losersRound = 2 * r - 3;
    const survivors = L[losersRound - 2];
    L[losersRound - 1] = [];
    for (let i = 0; i < survivors.length / 2; i++) {
      L[losersRound - 1].push(
        add("L", losersRound, i, winnerOf(survivors[2 * i]), winnerOf(survivors[2 * i + 1])),
      );
    }
  };

  // Matches are created in an order where every match comes after the ones it depends on.
  addWinnersRound(2);
  addDropRound(2);
  for (let r = 3; r <= rounds; r++) {
    addWinnersRound(r);
    addConsolidationRound(r);
    addDropRound(r);
  }

  // Grand final: the winners bracket champion vs the losers bracket champion.
  // The winners champion hasn't lost yet, so if the losers champion beats them,
  // both teams now have one loss and a second match (the reset) decides it.
  const winnersFinal = W[rounds - 1][0];
  const losersFinal = L[L.length - 1][0];
  const grandFinal = add("GF", 1, 0, winnerOf(winnersFinal), winnerOf(losersFinal), grandFinalBestOf);
  add("GF", 2, 0, winnerOf(grandFinal), loserOf(grandFinal), grandFinalBestOf, grandFinal.id);

  return { teams: [...teams], size, matches };
}
