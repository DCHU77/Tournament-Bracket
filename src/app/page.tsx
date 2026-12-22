import AutoRefresh from "../components/AutoRefresh";
import { buildBracket, getChampion, resolveBracket, type Entrant, type MatchView } from "../lib/bracket";
import { hasDatabase, loadTournament } from "../server/db";

// Build this page fresh for every visit, so it shows the latest results.
export const dynamic = "force-dynamic";

// Used on your own computer, where there's no database connected.
const SAMPLE = { teams: Array.from({ length: 8 }, (_, i) => `Team ${i + 1}`), results: {} };

const SECTIONS = [
  { side: "W", title: "Winners bracket" },
  { side: "L", title: "Losers bracket" },
  { side: "GF", title: "Grand final" },
] as const;

function label(entrant: Entrant) {
  if (entrant.kind === "team") return entrant.id;
  return entrant.kind === "bye" ? "Bye" : "TBD";
}

function MatchCard({ view }: { view: MatchView }) {
  const { match, winner } = view;
  return (
    <div className="match">
      <div className="meta">
        Match {match.id}
        {match.resetOf !== null && " (if necessary)"}
      </div>
      {[view.a, view.b].map((entrant, i) => (
        <div
          key={i}
          className={winner.kind === "team" && label(entrant) === winner.id ? "team won" : "team"}
        >
          {label(entrant)}
        </div>
      ))}
    </div>
  );
}

// The public home page. It only displays, so visitors can't change anything.
export default async function Home() {
  const { teams, results } = hasDatabase() ? await loadTournament() : SAMPLE;

  if (teams.length < 4) {
    return (
      <main>
        <AutoRefresh />
        <h1>League Tournament</h1>
        <p>The bracket hasn&apos;t been posted yet.</p>
      </main>
    );
  }

  const bracket = buildBracket(teams);
  const views = resolveBracket(bracket, results);
  const champion = getChampion(bracket, results);

  return (
    <main>
      <AutoRefresh />
      <h1>League Tournament</h1>
      {!hasDatabase() && <p>Sample bracket</p>}
      {champion && <p className="champion">Champion: {champion}</p>}
      {SECTIONS.map(({ side, title }) => {
        const inSide = views.filter((v) => v.match.side === side);
        const rounds = [...new Set(inSide.map((v) => v.match.round))];
        return (
          <section key={side}>
            <h2>{title}</h2>
            <div className="rounds">
              {rounds.map((round) => (
                <div key={round} className="round">
                  {inSide
                    .filter((v) => v.match.round === round)
                    .map((v) => (
                      <MatchCard key={v.match.id} view={v} />
                    ))}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}
