import { resolveBracket } from "./resolve";
import type { Bracket, MatchView, Results, TeamId } from "./types";

/**
 * Records who won a match. Returns a new results object and leaves the old one alone.
 * Throws a readable error if the report doesn't make sense.
 *
 * `score` is [score for the first team, score for the second team], in the same
 * order the teams appear in the match.
 */
export function reportResult(
  bracket: Bracket,
  results: Results,
  matchId: number,
  winner: TeamId,
  score?: [number, number],
): Results {
  const view = resolveBracket(bracket, results).find((v) => v.match.id === matchId);
  if (!view) {
    throw new Error(`There is no match ${matchId}`);
  }
  if (view.status !== "ready" || view.a.kind !== "team" || view.b.kind !== "team") {
    throw new Error(`Match ${matchId} can't take a result right now (status: ${view.status})`);
  }
  if (winner !== view.a.id && winner !== view.b.id) {
    throw new Error(`${winner} is not playing in match ${matchId}`);
  }

  if (score) {
    checkScore(view, winner, score);
    return { ...results, [matchId]: { winner, score } };
  }
  return { ...results, [matchId]: { winner } };
}

function checkScore(view: MatchView, winner: TeamId, score: [number, number]) {
  const winsNeeded = (view.match.bestOf + 1) / 2; // best of 3 -> 2 wins
  const [scoreA, scoreB] = score;
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
    throw new Error("Scores must be whole numbers, zero or higher");
  }
  const aWon = view.a.kind === "team" && view.a.id === winner;
  const winnerScore = aWon ? scoreA : scoreB;
  const loserScore = aWon ? scoreB : scoreA;
  if (winnerScore !== winsNeeded || loserScore >= winsNeeded) {
    throw new Error(
      `A best-of-${view.match.bestOf} is won by reaching ${winsNeeded} wins, and the winner's score has to match that`,
    );
  }
}

/** Every match that depends, directly or indirectly, on the given match. */
function downstreamOf(bracket: Bracket, matchId: number): number[] {
  const affected = new Set<number>([matchId]);
  // Matches are listed after the matches they depend on, so one pass is enough.
  for (const match of bracket.matches) {
    const dependsOnAffected = [match.a, match.b].some(
      (source) => source.kind !== "seed" && affected.has(source.match),
    );
    if (dependsOnAffected) affected.add(match.id);
  }
  affected.delete(matchId);
  return [...affected];
}

/**
 * Removes a result, for fixing a mistake. It refuses if later matches have already been
 * played using that result, because those would no longer make sense. Undo those first.
 */
export function clearResult(bracket: Bracket, results: Results, matchId: number): Results {
  if (!(matchId in results)) {
    throw new Error(`Match ${matchId} has no result to undo`);
  }
  const blocking = downstreamOf(bracket, matchId).filter((id) => id in results);
  if (blocking.length > 0) {
    throw new Error(
      `Can't undo match ${matchId} because matches ${blocking.join(", ")} were played after it. Undo those first.`,
    );
  }
  const { [matchId]: _removed, ...rest } = results;
  return rest;
}

/** The tournament winner, or null if it isn't decided yet. */
export function getChampion(bracket: Bracket, results: Results): TeamId | null {
  const views = resolveBracket(bracket, results);
  const reset = views.find((v) => v.match.resetOf !== null);
  const firstFinal = views.find((v) => v.match.id === reset?.match.resetOf);
  if (!reset || !firstFinal) return null;

  if (firstFinal.status !== "done" || firstFinal.winner.kind !== "team") return null;
  if (reset.status === "skipped") return firstFinal.winner.id;
  if (reset.status === "done" && reset.winner.kind === "team") return reset.winner.id;
  return null;
}
