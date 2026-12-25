# Balance

**Status: needs real players.** These numbers come from bots. They show that the rules work, not that the game is fun.

Written by `pnpm balance`: 500 runs for each line, on the route "The Last Line". All numbers are in `packages/sim/src/config.ts`.

A crew of 1 is one bot alone. In the game a person who plays alone always gets a helper, so they are a crew of 2.

## Practised crew

Bots that decide quickly and rarely miss.

| Difficulty | Crew | Won | Broke down | Midnight | Health left | Minutes | Dark seconds | Score of a win: low, middle, high |
|---|---|---|---|---|---|---|---|---|
| Drizzle | 1 | **49%** | 1% | 49% | 96 | 7.6 | 27 | 294, 345, 393 |
| Drizzle | 2 | **92%** | 1% | 8% | 98 | 7.2 | 15 | 406, 445, 477 |
| Drizzle | 3 | **96%** | 0% | 4% | 99 | 7.1 | 9 | 469, 505, 536 |
| Drizzle | 4 | **96%** | 0% | 3% | 99 | 7.0 | 7 | 515, 558, 590 |
| Monsoon | 1 | **9%** | 34% | 58% | 53 | 7.2 | 58 | 185, 303, 377 |
| Monsoon | 2 | **58%** | 7% | 35% | 89 | 7.5 | 34 | 369, 415, 459 |
| Monsoon | 3 | **63%** | 5% | 32% | 92 | 7.5 | 28 | 438, 478, 520 |
| Monsoon | 4 | **61%** | 4% | 35% | 91 | 7.6 | 31 | 463, 519, 560 |
| Kalbaishakhi | 1 | **1%** | 52% | 47% | 35 | 6.4 | 62 | 105, 235, 265 |
| Kalbaishakhi | 2 | **25%** | 21% | 54% | 69 | 7.2 | 51 | 347, 398, 441 |
| Kalbaishakhi | 3 | **40%** | 11% | 49% | 83 | 7.6 | 38 | 415, 464, 503 |
| Kalbaishakhi | 4 | **31%** | 13% | 56% | 79 | 7.5 | 48 | 446, 516, 544 |

## New crew

Bots that hesitate and often miss the wire.

| Difficulty | Crew | Won | Broke down | Midnight | Health left | Minutes | Dark seconds | Score of a win: low, middle, high |
|---|---|---|---|---|---|---|---|---|
| Drizzle | 1 | **39%** | 1% | 60% | 95 | 7.7 | 27 | 277, 328, 375 |
| Drizzle | 2 | **89%** | 1% | 10% | 98 | 7.2 | 20 | 399, 438, 472 |
| Drizzle | 3 | **95%** | 1% | 4% | 98 | 7.1 | 14 | 466, 505, 539 |
| Drizzle | 4 | **96%** | 0% | 4% | 99 | 7.0 | 10 | 516, 558, 594 |
| Monsoon | 1 | **5%** | 38% | 57% | 51 | 7.1 | 66 | 222, 279, 313 |
| Monsoon | 2 | **54%** | 10% | 36% | 85 | 7.5 | 43 | 357, 400, 438 |
| Monsoon | 3 | **63%** | 4% | 33% | 92 | 7.5 | 35 | 432, 475, 517 |
| Monsoon | 4 | **58%** | 4% | 38% | 92 | 7.6 | 40 | 458, 519, 563 |
| Kalbaishakhi | 1 | **2%** | 55% | 43% | 29 | 6.5 | 74 | 43, 184, 286 |
| Kalbaishakhi | 2 | **22%** | 19% | 59% | 71 | 7.4 | 61 | 299, 371, 414 |
| Kalbaishakhi | 3 | **32%** | 13% | 55% | 81 | 7.6 | 50 | 406, 450, 496 |
| Kalbaishakhi | 4 | **22%** | 13% | 65% | 78 | 7.6 | 64 | 443, 483, 533 |

## Is every job used?

| Job, for each run on Monsoon | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| Water thrown | 0.0 | 2.3 | 6.4 | 7.2 |
| Water bailed | 198.3 | 318.8 | 369.5 | 488.7 |
| Fuses fitted | 1.1 | 0.6 | 1.0 | 1.5 |
| Pole fixed | 2.7 | 5.6 | 7.5 | 10.4 |
| Tickets sold | 8.3 | 12.2 | 14.5 | 16.3 |
| People calmed | 1.6 | 1.8 | 2.7 | 6.0 |
| Bells | 3.5 | 6.0 | 8.2 | 10.5 |
| Metres walked | 560.0 | 837.3 | 923.6 | 972.6 |
| Throws | 18.0 | 24.6 | 36.6 | 54.2 |
| Catches | 1.7 | 12.6 | 25.7 | 42.8 |
| Knocks | 1.2 | 3.0 | 6.1 | 10.1 |
| Seconds of sand | 5.9 | 10.4 | 11.9 | 12.6 |
| Cows fed | 1.4 | 2.1 | 2.6 | 3.0 |
| Seconds of heavy work | 73.5 | 26.3 | 31.2 | 34.2 |
| Umbrellas given | 2.9 | 5.3 | 6.4 | 7.2 |
| Controller moves | 91.2 | 232.9 | 307.7 | 287.3 |
| Doors | 2.6 | 9.2 | 3.9 | 4.7 |
| Seconds of braking | 6.7 | 7.2 | 5.7 | 6.6 |
| Ghosts seated | 0.6 | 0.9 | 1.0 | 1.0 |

"Water thrown" is low because bots only throw a bucket by accident. People do it on purpose.
