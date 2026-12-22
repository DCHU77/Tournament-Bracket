# Tournament Bracket Engine

The brain of the tournament website. It builds a double elimination bracket for 4 to 64 teams, handles byes, tracks results, and tells you who can play right now. The public page is at `/`, and staff report results at `/staff`. It needs `DATABASE_URL` and `STAFF_PASSWORD` (12+ characters) set in Vercel.

## Run it

```
npm install
npm test
npm run typecheck
```

## Read the files in this order

The engine lives in `src/lib/bracket/`. The page that draws it is `src/app/page.tsx`. Start the site with `npm run dev`.

1. `types.ts` has the vocabulary: matches, sources, results, entrants.
2. `build.ts` builds the bracket. This is the interesting file.
3. `resolve.ts` turns "the bracket plus the results so far" into "who is in each match right now".
4. `results.ts` records a result, undoes a mistake, and finds the champion.
5. `bracket.test.ts` proves all of it works by simulating hundreds of full tournaments.

## The big idea: store results, calculate everything else

A bracket never stores "T3 is in match 7". It stores the fixed shape (match 7 is the winner of match 1 against the winner of match 2) and a list of results (T1 won match 1). Who is in each match is worked out from those two things every time.

That means there is one source of truth, so the bracket can't drift out of sync with itself. Fixing a wrong result is just deleting a line from the results list.

## How double elimination is built

Every team has to lose twice to be out. There are two brackets running side by side.

**Winners bracket.** Normal single elimination. Win and you keep moving up.

**Losers bracket.** Lose in the winners bracket and you drop here, with one life left. It alternates between two kinds of round:

- A **drop-down round**: teams that just lost in the winners bracket fall in and each plays a survivor from the losers bracket.
- A **consolidation round**: nobody new arrives, the survivors play each other, and the field halves.

For 8 teams the matches come out as 1 to 4 (winners round 1), 5 and 6 (losers round 1), 7 and 8 (winners round 2), 9 and 10 (losers drop-down), 11 (winners final), 12 (losers consolidation), 13 (losers final), 14 (grand final), and 15 (the reset).

**Grand final.** The winners bracket champion has never lost. The losers bracket champion has lost once. If the losers champion wins match 14, both teams now have one loss, so match 15 decides it. If the winners champion wins match 14, match 15 is skipped.

**Byes.** If the team count isn't a power of two (10 teams, say), the bracket is padded to the next one (16) with empty slots. The top seeds are paired with the empty slots, so they skip round one. The code treats an empty slot as a team that can never show up, and the bracket collapses around it automatically.

## Decisions worth knowing about

- **Best of 1 everywhere except the grand final, which is best of 3.** Change it with the `bestOf` and `grandFinalBestOf` options.
- **Drop-down order is flipped on even rounds** so a team that just lost isn't sent straight back to play the team that beat them. This works perfectly for the early rounds. In larger brackets a rematch can still happen, which is common in double elimination.
- **Undo only works from the end backwards.** You can't undo a match if later matches were played using it. That keeps the bracket from ending up in an impossible state.
- **Seeds are the order of the team list.** The first team is seed 1.

## The invariant the tests lean on

In double elimination, every team except the champion loses exactly twice, and the champion loses 0 or 1 times. So a tournament of `n` teams always has exactly `2n - 2` matches played, or `2n - 1` if the reset happens. The tests simulate full tournaments for every team count from 4 to 32 and check this each time. If the bracket wiring were wrong anywhere, those counts would break.

## What's not here yet

Player signup, match scheduling, per-person staff accounts, and a limit on login attempts beyond a one second delay. Use a long password.
