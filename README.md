# Last Tram

[![Check](https://github.com/Diptyajeet/last-tram/actions/workflows/check.yml/badge.svg)](https://github.com/Diptyajeet/last-tram/actions/workflows/check.yml)
[![Live](https://img.shields.io/badge/play-last--tram--kolkata.vercel.app-d08a1d)](https://last-tram-kolkata.vercel.app)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-1f6f78)](LICENSE)

**Play it now: <https://last-tram-kolkata.vercel.app>**. It is free, and you need no account.

A co-op browser game for two to four friends. Keep Kolkata's last night tram running through a storm, and bring everybody home before the power is cut at midnight.

![Nine seconds of play: the lamps are out until the pole is back on the wire, and a branch lies ahead](docs/pictures/play.gif)

*Recorded from the game itself. Bots are playing both characters.*

Somebody drives. Somebody throws water out of the window. Somebody holds the pole to the wire. And the cow on the track wants a banana.

## Play it

1. Open <https://last-tram-kolkata.vercel.app> and choose **Open a room**.
2. Send the link to one to three friends. A phone or a computer will do.
3. When everybody is ready, ring the bell. Reach Gariahat Depot before midnight.

Nobody around? **Practise alone** gives you a bot as a partner.

## What it does

- **Play with a link.** One person opens a room and shares it. No download, and no account needed
- **Too many jobs for one person.** Fuses, floods, fares, leaks, loose umbrellas, fallen branches and a guest from 1943
- **Three routes and three kinds of weather,** from Drizzle to Kalbaishakhi
- **Your own character moves at once,** also on a slow connection. If you drop out, you have 60 seconds to return to the same place
- **Progress that stays.** Coins, levels, stamps, clothes and paint for the tram. Looks only, and never for real money
- **Practice alone** with a helper bot, entirely in the browser
- **Keyboard, gamepad or thumbs,** with changeable keys, captions, larger text and fewer flashes
- **Everything is made in code.** No model files and no sound files

| | |
|---|---|
| ![The tram in deep water on College Street](docs/pictures/flood.webp) | ![Neon streets, with a leak, a loose umbrella and a ghost on board](docs/pictures/neon.webp) |
| A flooded street between the book stalls | A bad moment on the way to Gariahat |
| ![Three players in the lobby, with weather and route to choose](docs/pictures/crew.webp) | ![The touch controls on a phone](docs/pictures/phone.webp) |
| The crew gets ready | On a phone, with thumb controls |

## Run it on your own computer

You need [Node.js](https://nodejs.org/) 24 and [pnpm](https://pnpm.io/installation). No accounts, no keys.

```
pnpm install
pnpm dev
```

Open <http://localhost:3000>. If that port is taken, the terminal shows another one. To try a crew alone, open the room link in a second browser or a private window.

On Windows, keep the project in a folder with a short path, such as `C:\code\last-tram`. Very long paths stop some of the tools.

## How it is built

```mermaid
flowchart LR
  B["Browser<br/>three.js, prediction"] <-->|"buttons up, changes down<br/>WebSocket"| R["Durable Object<br/>one for each crew"]
  B -->|HTTPS| N["Next.js"]
  N -->|"signed ticket"| B
  R -->|"signed result, paid once"| N
  N --> P[("Postgres")]
  S["packages/sim<br/>the rules"] -.->|runs in| B
  S -.->|runs in| R
```

Browsers send only which buttons are pressed. One Cloudflare Durable Object for each crew runs the rules 20 times a second and sends back what changed. Your own browser runs the same rules at once, so your character never waits for the network. When a run ends, the room sends a signed result to the website, which pays it out exactly once.

| Part | Runs on | Where |
|---|---|---|
| Website | Vercel | Singapore |
| Rooms | Cloudflare Workers and Durable Objects | near the first player |
| Database | Neon Postgres | Singapore |

Every push to `main` is tested by GitHub Actions and put online by Vercel. The rooms are deployed by hand, as [Putting it online](docs/OWNER_STEPS.md) says.

**Made with** TypeScript, Next.js, React, three.js, Tailwind CSS, Cloudflare Durable Objects, Postgres with Drizzle, Better Auth, Vitest and Playwright.

| Folder | What is in it |
|---|---|
| `packages/sim` | The rules, as a pure function |
| `packages/bots` | Bots that play like people, and the balance report |
| `packages/protocol` | Messages, tickets and prediction |
| `packages/scene` | Everything you see, in three.js |
| `apps/rooms` | Live matches on Cloudflare |
| `apps/web` | The website and the game page, in Next.js, with Postgres |

## Read more

| Document | What is in it |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How a key press travels to four screens |
| [Study guide](docs/STUDY_GUIDE.md) | Prediction, server authority, paying once and reconnecting, in plain words |
| [Decisions](docs/DECISIONS.md) | What was chosen, why, and what was rejected |
| [Balance](docs/BALANCE.md) | Results of 12,000 bot runs |
| [Putting it online](docs/OWNER_STEPS.md) | Google sign-in, Neon, Cloudflare and Vercel, step by step |
| [Credits](docs/CREDITS.md) | Typeface, libraries, and what is fictional |

## Tests

| Command | What it proves |
|---|---|
| `pnpm test` | Rules (thousands of random runs), bots, messages, rooms on a bad network, money and accounts |
| `pnpm e2e` | Real browsers: four friends finish a run and get coins, a whole run by touch, accessibility, keyboard. Run `pnpm --filter @last-tram/web exec playwright install chromium` once before |
| `pnpm e2e:safari` | The same in WebKit, the engine of Safari, without the touch tests. Install `webkit` in the same way |
| `pnpm check:production` | A production build refuses the test sign-in and missing secrets, and the home page stays small |
| `pnpm balance` | 12,000 bot runs, written to `docs/BALANCE.md` |
| `pnpm typecheck`, `pnpm lint` | |

The database tests use a Postgres inside the process. Set `TEST_DATABASE_URL` to run them on a real one.

**On the live site**, 30 December 2026: four guests in four browsers played one whole run, about eight minutes, with bots pressing the buttons. One connection was cut on the way and came back. The crew reached the depot, and each guest still had the 103 coins after loading the site again. A made-up result, the test sign-in and requests from another website were all refused.

### Speed, as measured

| | Result | Target |
|---|---|---|
| JavaScript of the home page, compressed | 190 KB, no 3D code | under 200 KB |
| Extra download to start the game | 0.2 MB | under 6 MB |
| Desktop with a strong graphics card, High | 60 fps | |
| The same, processor slowed 4 times, Medium, and phone size on Low | 60 fps | |
| The same, drawn without any graphics card, phone size on Low | 22 fps | |

## Limitations

- **Fun is not proven.** The balance comes from bots. Nobody has played it with friends yet.
- The speed targets for a laptop with built-in graphics (60 fps) and a mid-range Android phone (30 fps) are **not confirmed**. Only the numbers above were measured, all on one strong desktop.
- The home page is close to its limit of 200 KB.
- Nobody can join in the middle of a run. A player who is away for more than 60 seconds is replaced by a bot.
- If a room restarts, up to 5 seconds are played again.
- The game is in English, with Bengali on signs. All words are in one file, so another language can be added.
- The free plans allow roughly 9 hours of full four-player runs a day. After that, only practice works until 5:30 am IST.

## Not tested

- Google sign-in with real keys. It is not switched on yet, so everybody plays as a guest on the live site. The tests use a local sign-in that a production build refuses.
- The message for a used-up daily limit, against the real limit.
- Real phones, real thumbs and real mobile networks. Phones were imitated in Chromium.
- Safari on a real iPhone or Mac. The tests pass in WebKit, its engine, but the Windows version of WebKit has no sound, and iPhone screens were only imitated.
- Firefox. The test browser did not start on the computer where this was built.
- Real gamepads, and a screen reader used by a person. The menus pass the automatic accessibility rules (axe) and work with the keyboard.
- The sound, by ear. It runs without errors.

## Licence

[MIT](LICENSE)
