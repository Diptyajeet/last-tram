# Architecture

One rule explains most of this project: **browsers say which buttons are pressed, and the room decides what happens.**

## The parts

| Folder | What it does | Knows nothing about |
|---|---|---|
| `packages/sim` | The rules. A pure function from a state and inputs to the next state | screens, networks, clocks |
| `packages/bots` | A bot that plays through the same inputs as a person, and the balance report | hidden information |
| `packages/protocol` | Binary messages, tickets, and the browser's side of a match | sockets |
| `packages/scene` | Draws a state with three.js | rules, networks |
| `apps/rooms` | One Cloudflare Durable Object for each crew. Runs the match | the database |
| `apps/web` | The website: pages, accounts, shop, friends, and the game page | positions of players |

## From a key press to four screens

```mermaid
sequenceDiagram
    participant K as Your keyboard
    participant A as Your browser
    participant R as Room (Durable Object)
    participant F as Three friends
    participant W as Website and Postgres
    A->>W: May I enter room "abcdefgh"?
    W-->>A: Signed ticket, 60 seconds, works once
    A->>R: WebSocket with the ticket
    K->>A: "Walk left"
    A->>A: Predict: your character moves at once
    A->>R: Input number 41 (a few bytes)
    R->>R: 20 fixed steps a second, same rules
    R-->>A: 10 snapshots a second, "I have used input 41"
    R-->>F: The same snapshot
    A->>A: Take the room's state, play newer inputs again
    F->>F: Draw you 0.15 seconds in the past, blended
    R->>R: Copy to SQLite every 5 seconds
    R->>W: Signed result with a unique run id
    W->>W: One transaction: run, coins, levels
```

## The rules (`packages/sim`)

Time moves in steps of 1/20 second. All randomness comes from a seed inside the state. So the same seed and the same inputs always end in the same state, in Node, in a browser and on Cloudflare. A test compares hashes to prove it. Practice mode runs these rules in the browser and needs no server.

## The room (`apps/rooms`)

- **In the lobby** nothing ticks. The object can sleep while the sockets stay open (WebSocket Hibernation), and costs nothing.
- **During a run** a timer steps the rules. If the timer is late, the missing steps are made up.
- **Snapshots** hold only what changed since the last one. A player who joins, returns or misses one gets a full copy. Trouble that is still to come is left out, so a changed browser cannot look ahead.
- **A player who drops** has 60 seconds to return to the same character. A bot does their work in between, and keeps it after that.
- **A room that restarts** goes on from its last copy, at most 5 seconds back.
- **A finished run** goes into a small outbox in SQLite. The room sends it to the website until it is accepted, with growing gaps.

## The website (`apps/web`)

- Next.js pages, with one address for questions (`/api/rpc/<name>`). Each question checks the origin, who is asking, the shape of the data and a rate limit.
- `coin_entry` is a list of every change to coins. `profile.coins` always equals its sum, and the database refuses a balance below zero.
- Guests get a random key in a cookie. The database holds only its hash. Signing in moves a guest's progress once.
- On your own computer Postgres is PGlite, which runs inside the process. Live, it is Neon. Both use the same migration files.
- The database is not touched while a run is on.

## Drawing (`packages/scene`)

The tram stands still and the city moves past it. Houses, signs and people are built from simple shapes, merged where possible. Three quality levels limit pixels, rain, shadows and lights. If frames are slow, the game first draws fewer pixels. The 3D code loads only when somebody enters a run.
