import { buildBracket, getChampion, getReadyMatches, type MatchView } from "../../lib/bracket";
import { isStaff, loginIsSetUp } from "../../server/auth";
import { hasDatabase, loadTournament } from "../../server/db";
import { loginAction, logoutAction, reportAction, teamsAction, undoAction } from "./actions";

export const dynamic = "force-dynamic";

/** One button for every way the match could end. */
function choices(view: MatchView) {
  if (view.a.kind !== "team" || view.b.kind !== "team") return [];
  const a = view.a.id;
  const b = view.b.id;
  const need = (view.match.bestOf + 1) / 2;
  if (need === 1) {
    return [a, b].map((name) => ({ label: `${name} wins`, value: [name] }));
  }
  return [a, b].flatMap((name) =>
    Array.from({ length: need }, (_, lost) => ({
      label: `${name} wins ${need}-${lost}`,
      value: name === a ? [name, need, lost] : [name, lost, need],
    })),
  );
}

export default async function Staff({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  if (!hasDatabase() || !loginIsSetUp()) {
    return (
      <main>
        <h1>Staff</h1>
        <p>Not set up yet. This page needs DATABASE_URL and a STAFF_PASSWORD of 12 or more characters.</p>
      </main>
    );
  }

  if (!(await isStaff())) {
    return (
      <main>
        <h1>Staff login</h1>
        {error && <p className="error">{error}</p>}
        <form action={loginAction}>
          <input type="password" name="password" placeholder="Staff password" required />
          <button>Log in</button>
        </form>
      </main>
    );
  }

  const { teams, results } = await loadTournament();
  const bracket = teams.length >= 4 ? buildBracket(teams) : null;
  const ready = bracket ? getReadyMatches(bracket, results) : [];
  const champion = bracket ? getChampion(bracket, results) : null;

  return (
    <main>
      <h1>Staff</h1>
      <p>
        <a href="/">View public bracket</a>
      </p>
      {error && <p className="error">{error}</p>}
      {champion && <h2>Champion: {champion}</h2>}

      <h2>Report a result</h2>
      {ready.length === 0 && <p>No matches are waiting for a result.</p>}
      {ready.map((view) => (
        <form key={view.match.id} action={reportAction} className="row">
          <strong>Match {view.match.id}</strong>
          <input type="hidden" name="matchId" value={view.match.id} />
          {choices(view).map((choice) => (
            <button key={choice.label} name="choice" value={JSON.stringify(choice.value)}>
              {choice.label}
            </button>
          ))}
        </form>
      ))}

      <h2>Fix a mistake</h2>
      {Object.entries(results).map(([id, result]) => (
        <form key={id} action={undoAction} className="row">
          <input type="hidden" name="matchId" value={id} />
          <span>
            Match {id}: {result.winner} won
          </span>
          <button>Undo</button>
        </form>
      ))}

      <h2>Teams</h2>
      <p>One team per line, best seed first. Saving starts a new bracket.</p>
      <form action={teamsAction}>
        <textarea name="teams" rows={10} defaultValue={teams.join("\n")} required />
        <label className="row">
          <input type="checkbox" name="replace" /> Erase existing results
        </label>
        <button>Save teams</button>
      </form>

      <form action={logoutAction}>
        <button>Log out</button>
      </form>
    </main>
  );
}
