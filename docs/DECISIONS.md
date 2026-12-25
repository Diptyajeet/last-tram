# Decisions

What was chosen where the brief left room, why, and what was rejected.

## Rules

| Decision | Why | Rejected |
|---|---|---|
| Players walk along the tram and a little across it | Two people can pass each other, and it still reads from the side | A pure line (people block each other), free 3D walking (hard on a phone) |
| Three routes, opened by the crew's level | Longer and more winding routes give a reason to return | Random routes, because friends could not talk about them |
| The city clears a branch or flood after 50 seconds | A crew that is short of hands never gets stuck for good | Ending the run |
| Somebody who plays alone gets a bot as a helper | A deep flood needs two people | An easier set of rules for one player |
| More trouble for bigger crews, but not in proportion | Bot crews of four otherwise won far more often than crews of two | The same amount for everybody |
| Coins and experience come from room runs only | Practice runs in the browser, so its result cannot be trusted | Small rewards for practice |

## Live matches

| Decision | Why | Rejected |
|---|---|---|
| 10 snapshots a second | Smooth enough with blending, and cheap | 15, which costs half as much again |
| Our own small binary format | A few dozen bytes for each change, and no dependency | JSON (many times larger), Protocol Buffers (a build step for ten messages) |
| After 60 seconds a seat is given up, and a bot finishes the run | The others can still win | Waiting for ever, or ending the run |
| No joining in the middle of a run | A new state for prediction, tickets and rewards, for a run of eight minutes | Late joining |
| Room codes have eight letters | About 38 bits, together with a limit on tries. Short enough to read out | Four letters, which can be guessed |
| The browser gives up a silent connection after 4 seconds | Browsers themselves may take a minute | Waiting for the browser |

## Accounts and database

| Decision | Why | Rejected |
|---|---|---|
| Guests and signed-in players share one `profile` table | Coins, looks and runs work the same way for both | Two sets of tables |
| Guests get an automatic name. Only signed-in players choose one | Nobody can take good names in bulk | Free names for guests |
| Extra tables: `invite`, `rate_limit`, `auth_rate_limit` | Limits must also hold across many server processes | Limits in memory |
| "Online" means seen in the last minutes, and "riding" is set when a ticket is given | No database call during a run | A heartbeat from the room |
| `run_player` holds no name | Deleting an account then really removes it | Copying names into runs |
| Settings are kept in the browser, and also in the account | They work at once and without a server. Picture quality is the exception: it belongs to the device | Only one of the two |
| Tests use PGlite. The same tests also run on a real Postgres in GitHub Actions | PGlite has one connection, so it cannot show real clashes | Only PGlite |

## Look and sound

| Decision | Why | Rejected |
|---|---|---|
| Everything is built in code from simple shapes | Original, tiny to download, and easy to change | Model files |
| The home page shows a picture of the game | The page needs no 3D and stays small | A live scene |
| The typeface is Anek Bangla | One family for English and correct Bengali | Two typefaces, or system fonts that differ on each device |
| Quality first lowers the number of pixels | Pixels cost most on weak graphics | Removing rain or lamps first, which changes the mood |

## Tools

| Decision | Why | Rejected |
|---|---|---|
| TypeScript 6 | `typescript-eslint` does not support a newer one yet | The newest version without lint |
| Packages are used as TypeScript source | No build step between packages | A build for each package |
| `pnpm dev` starts the site, the rooms and a local database, and makes its own secrets | A fresh copy runs without accounts | A list of setup steps |
| `?auto` in the address lets a bot play your character. In rooms it works only with the test sign-in | Browser tests can finish a whole run | Scripted key presses, which break with every tuning |
| Content rules allow inline scripts | Next.js needs them on pages that are built ahead of time | A nonce for each request, which makes every page dynamic |

Nothing from the "cut first" list was cut: achievements, the ghost, the everyone leaderboard and the third city mood are all in.
