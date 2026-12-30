# Owner steps

Everything here fits the free plans. Do the steps in order, and run the commands in the main folder unless a step says otherwise.

**Already done on 30 December 2026**, with guests only:

| Part | Address or name |
|---|---|
| Website, on Vercel (`SITE`) | <https://last-tram-kolkata.vercel.app>, project `last-tram-kolkata`. Every push to `main` is published |
| Rooms, on Cloudflare (`ROOMS`) | <https://last-tram-rooms.atelier-edge.workers.dev> |
| Database, on Neon | `last-tram-db`, made through Vercel's **Storage** page. Vercel holds its addresses |

**Still to do:** Google sign-in (step 1, then add its two values at Vercel as in step 4.3, and deploy again) and a match on real phones (step 5). The rest is here for a new copy, or for later changes.


Make two secrets first and keep them in a password manager. Run this twice, once for `AUTH_SECRET` and once for `ROOM_SECRET`:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

You also need the address of the website before it exists. On Vercel it is `https://<project name>.vercel.app`, if that name is free. It is called `SITE` below. If Vercel gives you another one in step 4, correct it in steps 1, 3 and 4.

## 1. Google sign-in

1. Open <https://console.cloud.google.com/>, make a project called "Last Tram", and open **Google Auth Platform**.
2. Fill in the consent screen: external users, app name "Last Tram", your email. The game needs only the basic scopes: `openid`, `email`, `profile`.
3. Under **Clients**, create one of the type **Web application** with these return addresses ("Authorized redirect URIs"):
   - `http://localhost:3000/api/auth/callback/google`
   - `SITE/api/auth/callback/google`
4. Copy the client id and the client secret.
5. Publish the app under **Audience**. While it is in testing, only the people you list there can sign in.

To try it on your own computer, copy `.env.example` to `.env`, fill in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and run `pnpm dev`. The game must be on port 3000 for this.

## 2. Database on Neon

1. Make a free project at <https://neon.com/>, in a region near your players (Singapore is close to Kolkata).
2. Copy both addresses: the **direct** one, and the **pooled** one, which has `-pooler` in its name.
3. Create the tables, with the direct address. In PowerShell:

   ```powershell
   $env:DATABASE_URL = "postgres://...direct address..."
   pnpm --filter @last-tram/web db:deploy
   Remove-Item Env:DATABASE_URL
   ```

   It prints `Ready:` and the name of the server. Do this again whenever `apps/web/drizzle` changes, before you deploy the website.

## 3. Rooms on Cloudflare

1. Make a free account at <https://dash.cloudflare.com/>.
2. In the folder `apps/rooms`, with your own address in place of `SITE`:

   ```
   npx wrangler login
   npx wrangler deploy --var WEB_URL:SITE
   npx wrangler secret put ROOM_SECRET
   ```

   Paste your `ROOM_SECRET` when it asks.
3. Wrangler prints an address like `https://last-tram-rooms.<you>.workers.dev`. It is called `ROOMS` below. Open `ROOMS/health`: it must say `ok`.

Always deploy with the same `--var`. Without it the rooms only accept players from localhost. Never set `TEST_ROUTES` there.

## 4. Website on Vercel

1. Push the repository to GitHub.
2. At <https://vercel.com/new>, import it. Set **Root Directory** to `apps/web`, and leave the other build settings as they are.
3. Add these environment variables for **Production**, before the first deploy:

   | Name | Value |
   |---|---|
   | `SITE_URL` | `SITE`, without a slash at the end |
   | `ROOMS_URL` | `ROOMS`, without a slash at the end |
   | `AUTH_SECRET` | your first secret |
   | `ROOM_SECRET` | the same value as at Cloudflare |
   | `DATABASE_URL` | the **pooled** Neon address |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from step 1 |

   Never set `TEST_LOGIN` or `LOCAL_PRODUCTION`.
4. Under **Settings > Functions**, choose the region nearest to the database.
5. Deploy. `ROOMS_URL` is read while the site is built, so after changing it you must deploy again.

If a page answers with an error, look at the logs in Vercel. A missing setting is named there.

To publish a change later: tables first (step 2.3), then the rooms (step 3.2), then the website. People with an old page are asked to refresh.

## 5. Play one real match

1. Open the site on your phone and on the phones of one to three friends. Use mobile data on at least one.
2. Sign in with Google on two phones, and stay a guest on another.
3. One of you opens a room and shares the link. Play a run on Drizzle.
4. During the run, switch one phone to flight mode for ten seconds. That player must come back to the same character.
5. After the run every phone must say "Saved to your ticket". Reload **My ticket**: the coins must still be there. Sign out and in again and look once more.
6. Look at the frame rate on the slowest phone, and at how the thumb controls feel. Neither could be judged without real phones.
7. Write down who won and how hard it felt. The balance numbers come from bots, and all of them can be changed in `packages/sim/src/config.ts`.

## Limits of the free plans

Checked on 25 December 2026. Look again before you share the game widely.

| Service | Free | For this game |
|---|---|---|
| Cloudflare Durable Objects | 100,000 requests a day, 20 incoming messages count as 1 | about 9 hours of full four-player runs a day |
| Cloudflare Durable Objects | 13,000 GB-s a day | about 28 hours of open runs a day |
| Neon | 1 GB and 100 compute hours a month for a project | the database is not used during a run |
| Vercel Hobby | personal, non-commercial use | no ads, sales or payments |

When Cloudflare's daily limit is used up, players see "The depot is closed until 5:30 am IST" and can still practise.
