import { describe, expect, it } from "vitest";
import {
  buildBracket,
  clearResult,
  getChampion,
  getReadyMatches,
  reportResult,
  resolveBracket,
  seedOrder,
  type Bracket,
  type Entrant,
  type MatchView,
  type Results,
  type TeamId,
} from "./index";

// ---------- helpers ----------

// A tiny seeded random number generator, so a failing test can be reproduced exactly.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const makeTeams = (n: number): TeamId[] => Array.from({ length: n }, (_, i) => `T${i + 1}`);
const seedNumber = (id: TeamId) => Number(id.slice(1));

function idOf(e: Entrant): TeamId {
  if (e.kind !== "team") throw new Error("expected a team");
  return e.id;
}

type Picker = (view: MatchView, rng: () => number) => TeamId;

const coinFlip: Picker = (view, rng) => idOf(rng() < 0.5 ? view.a : view.b);
const bestSeedWins: Picker = (view) =>
  seedNumber(idOf(view.a)) < seedNumber(idOf(view.b)) ? idOf(view.a) : idOf(view.b);

/** Plays a whole tournament by repeatedly reporting a result for a random ready match. */
function playOut(n: number, pick: Picker, rngSeed = 1) {
  const bracket = buildBracket(makeTeams(n));
  const rng = mulberry32(rngSeed);
  let results: Results = {};
  for (let guard = 0; guard < 1000; guard++) {
    const ready = getReadyMatches(bracket, results);
    if (ready.length === 0) break;
    const view = ready[Math.floor(rng() * ready.length)];
    results = reportResult(bracket, results, view.match.id, pick(view, rng));
  }
  return { bracket, results };
}

function countLosses(bracket: Bracket, results: Results) {
  const losses = new Map<TeamId, number>();
  for (const view of resolveBracket(bracket, results)) {
    if (view.status === "done") {
      const loser = idOf(view.loser);
      losses.set(loser, (losses.get(loser) ?? 0) + 1);
    }
  }
  return losses;
}

// ---------- seeding ----------

describe("seedOrder", () => {
  it("pairs top seeds with bottom seeds", () => {
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

// ---------- structure ----------

describe("bracket structure", () => {
  it("has 2n - 1 matches when the team count is a power of two", () => {
    for (const size of [4, 8, 16, 32]) {
      expect(buildBracket(makeTeams(size)).matches).toHaveLength(2 * size - 1);
    }
  });

  it("lists every match after the matches it depends on", () => {
    for (let n = 4; n <= 40; n++) {
      const { matches } = buildBracket(makeTeams(n));
      for (const match of matches) {
        for (const source of [match.a, match.b]) {
          if (source.kind !== "seed") expect(source.match).toBeLessThan(match.id);
        }
      }
    }
  });

  it("matches the 8-team double elimination layout, match numbers included", () => {
    const { matches } = buildBracket(makeTeams(8));
    const m = (id: number) => matches.find((x) => x.id === id)!;

    expect(m(1).a).toEqual({ kind: "seed", seed: 1 });
    expect(m(1).b).toEqual({ kind: "seed", seed: 8 });
    expect(m(7).a).toEqual({ kind: "winnerOf", match: 1 });
    expect(m(7).b).toEqual({ kind: "winnerOf", match: 2 });
    expect(m(5).a).toEqual({ kind: "loserOf", match: 1 });
    expect(m(5).b).toEqual({ kind: "loserOf", match: 2 });
    expect(m(9).a).toEqual({ kind: "winnerOf", match: 5 });
    expect(m(9).b).toEqual({ kind: "loserOf", match: 8 });
    expect(m(12).a).toEqual({ kind: "winnerOf", match: 9 });
    expect(m(12).b).toEqual({ kind: "winnerOf", match: 10 });
    expect(m(13).a).toEqual({ kind: "winnerOf", match: 12 });
    expect(m(13).b).toEqual({ kind: "loserOf", match: 11 });
    expect(m(14).a).toEqual({ kind: "winnerOf", match: 11 });
    expect(m(14).b).toEqual({ kind: "winnerOf", match: 13 });
    expect(m(14).bestOf).toBe(3);
    expect(m(15).resetOf).toBe(14);
    expect(m(1).bestOf).toBe(1);
  });

  it("rejects bad input", () => {
    expect(() => buildBracket(makeTeams(3))).toThrow();
    expect(() => buildBracket(makeTeams(65))).toThrow();
    expect(() => buildBracket(["A", "A", "B", "C"])).toThrow();
    expect(() => buildBracket(makeTeams(8), { bestOf: 2 })).toThrow();
  });
});

// ---------- byes ----------

describe("byes", () => {
  const firstRoundReady = (bracket: Bracket) =>
    getReadyMatches(bracket, {}).filter((v) => v.match.side === "W" && v.match.round === 1);

  it("only plays real first round matches when the team count isn't a power of two", () => {
    for (let n = 4; n <= 32; n++) {
      const bracket = buildBracket(makeTeams(n));
      // The bracket has size / 2 first round matches. Each team past that point
      // is what forces one of them to be a real match instead of a bye.
      expect(firstRoundReady(bracket)).toHaveLength(n - bracket.size / 2);
    }
  });

  it("gives the top seeds the byes in a 10 team bracket", () => {
    const bracket = buildBracket(makeTeams(10));
    const playing = firstRoundReady(bracket)
      .flatMap((v) => [idOf(v.a), idOf(v.b)])
      .sort();
    // Only seeds 7, 8, 9 and 10 have to play in round one.
    expect(playing).toEqual(["T10", "T7", "T8", "T9"].sort());
  });

  it("lets two teams who both got byes play each other straight away", () => {
    const bracket = buildBracket(makeTeams(10));
    const ready = getReadyMatches(bracket, {});
    const secondRound = ready.filter((v) => v.match.round === 2 && v.match.side === "W");
    const pairs = secondRound.map((v) => [idOf(v.a), idOf(v.b)].sort().join(" vs "));
    // Seeds 4 and 5 both skip round one, so they meet in round two. Same for 3 and 6.
    expect(pairs.sort()).toEqual(["T3 vs T6", "T4 vs T5"]);
  });
});

// ---------- full tournaments ----------

describe("full tournaments", () => {
  it("always ends with one champion, and everyone else out after exactly two losses", () => {
    for (let n = 4; n <= 32; n++) {
      for (let rngSeed = 1; rngSeed <= 15; rngSeed++) {
        const { bracket, results } = playOut(n, coinFlip, rngSeed);
        const champion = getChampion(bracket, results);
        expect(champion, `n=${n} seed=${rngSeed}`).not.toBeNull();

        const losses = countLosses(bracket, results);
        for (const id of bracket.teams) {
          const count = losses.get(id) ?? 0;
          if (id === champion) expect(count).toBeLessThanOrEqual(1);
          else expect(count, `${id} in n=${n} seed=${rngSeed}`).toBe(2);
        }

        // 2 losses for every team except the champion, plus the champion's 0 or 1.
        expect([2 * n - 2, 2 * n - 1]).toContain(Object.keys(results).length);
      }
    }
  });

  it("never puts a team against itself", () => {
    for (let n = 4; n <= 20; n++) {
      const { bracket, results } = playOut(n, coinFlip, n);
      for (const view of resolveBracket(bracket, results)) {
        if (view.a.kind === "team" && view.b.kind === "team") {
          expect(view.a.id).not.toBe(view.b.id);
        }
      }
    }
  });

  it("skips the reset when the undefeated team wins the first grand final", () => {
    for (let n = 4; n <= 32; n++) {
      const { bracket, results } = playOut(n, bestSeedWins);
      expect(getChampion(bracket, results)).toBe("T1");
      expect(Object.keys(results)).toHaveLength(2 * n - 2);
      const reset = resolveBracket(bracket, results).find((v) => v.match.resetOf !== null)!;
      expect(reset.status).toBe("skipped");
    }
  });

  it("plays the reset when the team from the losers bracket wins the first grand final", () => {
    for (let n = 4; n <= 32; n++) {
      const comeback = "T2";
      let alreadyLostOnce = false;
      const pick: Picker = (view, rng) => {
        const a = idOf(view.a);
        const b = idOf(view.b);
        if (a !== comeback && b !== comeback) return coinFlip(view, rng);
        const opponent = a === comeback ? b : a;
        if (!alreadyLostOnce) {
          alreadyLostOnce = true;
          return opponent; // lose the first real match, then win everything after it
        }
        return comeback;
      };
      const { bracket, results } = playOut(n, pick);
      expect(getChampion(bracket, results)).toBe(comeback);
      expect(Object.keys(results)).toHaveLength(2 * n - 1);
    }
  });

  it("has no champion before the grand final is finished", () => {
    const bracket = buildBracket(makeTeams(8));
    expect(getChampion(bracket, {})).toBeNull();
  });
});

// ---------- reporting and undoing ----------

describe("reporting results", () => {
  const bracket = buildBracket(makeTeams(8));

  it("refuses matches that can't be played yet", () => {
    expect(() => reportResult(bracket, {}, 9, "T1")).toThrow(/can't take a result/);
    expect(() => reportResult(bracket, {}, 999, "T1")).toThrow(/no match/);
  });

  it("refuses a winner who isn't in the match", () => {
    expect(() => reportResult(bracket, {}, 1, "T4")).toThrow(/not playing/);
  });

  it("refuses a second result for the same match", () => {
    const results = reportResult(bracket, {}, 1, "T1");
    expect(() => reportResult(bracket, results, 1, "T8")).toThrow(/can't take a result/);
  });

  it("moves winners forward and losers into the losers bracket", () => {
    let results = reportResult(bracket, {}, 1, "T1"); // T1 beats T8
    results = reportResult(bracket, results, 2, "T4"); // T4 beats T5
    const views = resolveBracket(bracket, results);
    const m7 = views.find((v) => v.match.id === 7)!;
    const m5 = views.find((v) => v.match.id === 5)!;
    expect(m7.status).toBe("ready");
    expect([idOf(m7.a), idOf(m7.b)]).toEqual(["T1", "T4"]);
    expect([idOf(m5.a), idOf(m5.b)]).toEqual(["T8", "T5"]);
  });

  it("checks scores against the best-of setting", () => {
    const bo3 = buildBracket(makeTeams(8), { bestOf: 3 });
    expect(() => reportResult(bo3, {}, 1, "T1", [2, 0])).not.toThrow();
    expect(() => reportResult(bo3, {}, 1, "T1", [2, 2])).toThrow();
    expect(() => reportResult(bo3, {}, 1, "T1", [1, 2])).toThrow();
    expect(() => reportResult(bo3, {}, 1, "T8", [0, 2])).not.toThrow();
  });
});

describe("undoing results", () => {
  const bracket = buildBracket(makeTeams(8));

  it("lets you fix a mistake as long as nothing was played after it", () => {
    const results = reportResult(bracket, {}, 1, "T1");
    const cleared = clearResult(bracket, results, 1);
    expect(cleared).toEqual({});
    expect(() => reportResult(bracket, cleared, 1, "T8")).not.toThrow();
  });

  it("refuses to undo a result that later matches depend on", () => {
    let results = reportResult(bracket, {}, 1, "T1");
    results = reportResult(bracket, results, 2, "T4");
    results = reportResult(bracket, results, 7, "T1");
    expect(() => clearResult(bracket, results, 1)).toThrow(/Undo those first/);

    // Undoing in reverse order works.
    results = clearResult(bracket, results, 7);
    results = clearResult(bracket, results, 1);
    expect(Object.keys(results)).toEqual(["2"]);
  });

  it("refuses to undo a match that has no result", () => {
    expect(() => clearResult(bracket, {}, 1)).toThrow(/no result/);
  });
});
