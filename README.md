# Last Tram

A co-op browser game. Two to four friends keep Kolkata's last night tram running through a storm. Somebody drives, somebody throws water out of the window, somebody is on the roof line with the pole, and the cow wants a banana.

![Nine seconds of play: the lamps are out until the pole is back on the wire, and a branch lies ahead](docs/pictures/play.gif)

*Recorded from the game itself. Bots are playing both characters.*

- **Play with a link.** One person opens a room and shares it. No download, and no account needed.
- **Three routes and three kinds of weather,** from Drizzle to Kalbaishakhi.
- **Something to keep.** Coins, levels, stamps, clothes and paint for the tram.
- **Practice alone** with a helper bot. That works without a server.
- **Keyboard, gamepad or thumbs.**

## Run it

You need [Node.js](https://nodejs.org/) 24 and [pnpm](https://pnpm.io/installation). No accounts, no keys.

```
pnpm install
pnpm dev
```

Open <http://localhost:3000>. If that port is taken, the terminal shows another one. To try a crew alone, open the room link in a second browser or a private window.

On Windows, keep the project in a folder with a short path, such as `C:\code\last-tram`. Very long paths stop some of the tools.

## How it works

Browsers send only which buttons are pressed. One Cloudflare Durable Object for each crew runs the rules 20 times a second and sends back what changed. Your own browser runs the same rules at once, so your character never waits for the network. When a run ends, the room sends a signed result to the website, which pays it out exactly once.

| Folder | What is in it |
|---|---|
| `packages/sim` | The rules, as a pure function |
| `packages/bots` | Bots that play like people, and the balance report |
| `packages/protocol` | Messages, tickets and prediction |
| `packages/scene` | Everything you see, in three.js |
| `apps/rooms` | Live matches on Cloudflare |
| `apps/web` | The website and the game page, in Next.js, with Postgres |

More: [Architecture](docs/ARCHITECTURE.md) · [Study guide](docs/STUDY_GUIDE.md) · [Decisions](docs/DECISIONS.md) · [Balance](docs/BALANCE.md) · [Credits](docs/CREDITS.md) · [Putting it online](docs/OWNER_STEPS.md)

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

- Google sign-in with real keys. The tests use a local sign-in that a production build refuses.
- The live services: Cloudflare, Neon and Vercel. The rooms ran in Cloudflare's local runtime, and the database tests ran on PGlite and on a real Postgres 18 in Docker.
- The message for a used-up daily limit, against the real limit.
- Real phones, real thumbs and real mobile networks. Phones were imitated in Chromium.
- Safari on a real iPhone or Mac. The tests pass in WebKit, its engine, but the Windows version of WebKit has no sound, and iPhone screens were only imitated.
- Firefox. The test browser did not start on the computer where this was built.
- Real gamepads, and a screen reader used by a person. The menus pass the automatic accessibility rules (axe) and work with the keyboard.
- The sound, by ear. It runs without errors.
- The GitHub Actions workflow, because nothing has been pushed.

## Licence

[MIT](LICENSE)
