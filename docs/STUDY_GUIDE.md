# Study guide

The hard parts of this project in plain words, with questions that may come up in an interview. Each part names the file to open.

## 1. Fixed steps

*`packages/sim/src/step.ts`*

A game could move things by "speed × time since the last frame". Then a slow and a fast computer get slightly different results, and nothing can be compared. Here time moves in equal steps of 1/20 second. A slow computer simply does more steps for each frame.

With equal steps, and randomness from a seed that is part of the state, a run becomes a calculation. The same seed and inputs always give the same answer.

**Why 20 steps, and not 60?** Every step costs time on the server, and this game has no aiming that needs more. The screen still moves smoothly, because it blends between steps.

**What could break this?** `Math.random`, the clock, or the order of things in a `Set` that differs. `Math.sin` is also a risk, because browsers may round it differently. The rules avoid such functions, and a test compares hashes of whole runs in Node and Chromium.

**What do you gain?** Bots can play thousands of runs in a minute. A bug can be repeated from its seed. And prediction works, because the browser can run the real rules.

## 2. Server authority

*`apps/rooms/src/room.ts`, `packages/protocol/src/messages.ts`*

The browser sends "left is pressed", never "I am at 3.2" or "I scored 900". There is no message for such a thing, so nobody can lie about it. The worst that a changed browser can do is press buttons very well.

**Two players grab the same fuse. Who gets it?** The room handles players one after the other in each step. The first one gets it, and the other gets an event that shows a quick miss.

**What stops a flood of messages?** Each connection may send 20 messages a second, with short bursts. More are dropped, and then the connection is closed. Messages over 64 bytes are refused.

**How does the room know who you are?** The website signs a ticket with a secret that only it and the room know (HMAC). It is valid for 60 seconds and works once. The room never asks the database.

**Can a player see what is coming?** No. The time and kind of the next trouble are taken out before the state is sent.

## 3. Prediction

*`packages/protocol/src/client.ts`*

A message to the room and back may take 150 ms. If your character waited for that, walking would feel like mud. So the browser runs the rules itself, at once, for you.

Each input has a number. A snapshot says "I have used your inputs up to 41". The browser then:

1. throws away its guess and takes the room's state,
2. plays its own inputs after 41 again on top of it,
3. compares the new place with the old one, and slides over the difference in a moment.

If nobody disturbed you, the difference is zero, because both ran the same rules.

**Why are the others drawn in the past?** Their inputs are unknown, so guessing would often be wrong. Between two known snapshots there is nothing to guess. The cost is about 0.15 seconds of delay, which is hard to notice in a game about carrying buckets.

**What goes wrong with prediction?** Things that others also change. You may pick up a fuse that a friend took 50 ms before. Your screen shows it, and then takes it back.

**Why not send every input?** Free limits. Inputs are sent when they change, and twice a second otherwise, never above 15 a second. What the browser predicts with is always exactly what it sent.

## 4. Paying once

*`apps/web/src/server/runs.ts`, `apps/rooms/src/room.ts`*

The room sends the result, but the answer gets lost. Did it arrive? The room cannot know. So it sends again, and the website must notice.

The run has a unique id, which is the primary key of the table. In one transaction the website inserts the run, and pays only if that insert added a row. The second time the row exists, nothing is paid, and the answer is still "fine".

**Why not look first and then insert?** Two requests at the same moment would both look, both find nothing, and both pay. The unique key lets the database decide. A test sends the same result 20 times at once.

**How can two purchases not overspend?** The player's row is locked first (`for update`), so the second purchase waits and then sees the smaller balance. The database also has a rule that coins cannot be negative.

**Why a list of coin changes, when the balance is stored too?** The list says why each coin is there. The balance is quick to read. A test checks that they agree.

**What if the website is down for an hour?** The result waits in the room's own storage. An alarm wakes the room and tries again after 5 s, 15 s, 1 min, 5 min, 15 min, and then every hour.

## 5. Reconnecting

*`apps/web/src/game/room.ts`, `apps/rooms/src/room.ts`*

A seat belongs to a player id and not to a connection. When a connection ends, the seat stays for 60 seconds and a bot plays it. The player asks the website for a new ticket, enters again, and gets a full copy of the state.

**What if the player opens a second tab?** The new tab takes over, and the old one is told so.

**How is a dead connection noticed?** During a run a message comes ten times a second. After four seconds of silence the browser stops waiting and connects again. A browser alone may need much longer, for example in a tunnel.

**A real bug from this project.** The browser test with four pages failed: a player whose line was cut never got back in. The browser said "goodbye" and waited for an answer, but the room never answered. So the browser reported the end of the connection only about a minute later, when the seat was already given up. Now the room answers at once, and the browser no longer waits for a silent room.

**What if the server restarts?** The room saves its state every 5 seconds. A new object reads it and goes on. Up to 5 seconds are played again.

## 6. Other likely questions

**Why Durable Objects?** Each crew needs one place that holds the state and all its sockets. A Durable Object is exactly that, near the first player, and it sleeps for free. An ordinary server would work too, but somebody must run and pay for it.

**Why is the room not on Vercel?** A match needs one process that keeps ticking for eight minutes and holds four sockets. Functions are made for short answers.

**How was the balance tuned?** With bots: 500 runs for each difficulty, crew size and skill. That shows if runs can be won and if every job is used. It does not show fun. See `BALANCE.md`.

**How would you grow this to 10,000 players?** Rooms do not know each other, so they grow by themselves on a paid plan. The first limit would be the leaderboard, which reads many runs. I would keep a table with the best run of each player.

**What would you do differently?** Try it with real players much earlier. Bots do not laugh.
