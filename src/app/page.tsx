import {
  buildBracket,
  reportResult,
  resolveBracket,
  type Entrant,
  type MatchView,
  type Results,
} from "../lib/bracket";

// Sample data. Later this comes from the database.
const teams = Array.from({ length: 8 }, (_, i) => `Team ${i + 1}`);
const bracket = buildBracket(teams);

let results: Results = {};
results = reportResult(bracket, results, 1, "Team 1");
results = reportResult(bracket, results, 2, "Team 4");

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
export default function Home() {
  const views = resolveBracket(bracket, results);

  return (
    <main>
      <h1>League Tournament</h1>
      <p>Sample bracket</p>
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
