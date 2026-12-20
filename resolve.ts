import type { Bracket, Entrant, MatchStatus, MatchView, Results, Source } from "./types";

const BYE: Entrant = { kind: "bye" };
const TBD: Entrant = { kind: "tbd" };
const team = (id: string): Entrant => ({ kind: "team", id });

const sameTeam = (x: Entrant, y: Entrant) => x.kind === "team" && y.kind === "team" && x.id === y.id;

/**
 * Combines the fixed bracket with the results recorded so far and works out,
 * for every match, who is in it and what state it is in.
 *
 * This is the function the website will call to draw the bracket.
 *
 * Nothing is stored except the results. Everything else (who advanced, who dropped
 * to the losers bracket, which matches are playable) is recalculated from them each
 * time. That makes bugs much harder to create, because there is only one source of truth.
 */
export function resolveBracket(bracket: Bracket, results: Results): MatchView[] {
  const views: MatchView[] = [];
  const byId = new Map<number, MatchView>();

  const entrantFor = (source: Source): Entrant => {
    if (source.kind === "seed") {
      const id = bracket.teams[source.seed - 1];
      // Seeds past the end of the team list are the padding that fills the bracket to a power of two.
      return id === undefined ? BYE : team(id);
    }
    const upstream = byId.get(source.match);
    if (!upstream) {
      throw new Error(`Match ${source.match} must be listed before the match that depends on it`);
    }
    return source.kind === "winnerOf" ? upstream.winner : upstream.loser;
  };

  for (const match of bracket.matches) {
    const a = entrantFor(match.a);
    const b = entrantFor(match.b);

    let status: MatchStatus = "waiting";
    let winner: Entrant = TBD;
    let loser: Entrant = TBD;

    const firstGrandFinal = match.resetOf === null ? undefined : byId.get(match.resetOf);

    if (
      firstGrandFinal &&
      firstGrandFinal.status === "done" &&
      sameTeam(firstGrandFinal.winner, firstGrandFinal.a)
    ) {
      // The team from the winners bracket won the first grand final. They have never lost,
      // so there is nothing left to play.
      status = "skipped";
    } else if (a.kind === "bye" && b.kind === "bye") {
      status = "void";
      winner = BYE;
      loser = BYE;
    } else if (a.kind === "bye" || b.kind === "bye") {
      const other = a.kind === "bye" ? b : a;
      if (other.kind === "team") {
        // One real team against an empty slot. They advance without playing.
        status = "bye";
        winner = other;
        loser = BYE;
      }
      // else: still waiting to find out who the real team is
    } else if (a.kind === "team" && b.kind === "team") {
      const result = results[match.id];
      if (result) {
        status = "done";
        winner = team(result.winner);
        loser = result.winner === a.id ? b : a;
      } else {
        status = "ready";
      }
    }

    const view: MatchView = { match, a, b, status, winner, loser };
    views.push(view);
    byId.set(match.id, view);
  }

  return views;
}

/** The matches staff can report a result for right now. */
export function getReadyMatches(bracket: Bracket, results: Results): MatchView[] {
  return resolveBracket(bracket, results).filter((view) => view.status === "ready");
}
