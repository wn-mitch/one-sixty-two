# Themed dailies

This document specifies themed dailies: every day adds a second daily, the event, played under a theme that changes which packs roll or which seasons a pack offers. T01 to T07 are implemented: every theme below is built. The classic daily is unchanged, and the [daily standings](README.md) apply to the event except where this document says otherwise.

## Goals

- Give regulars a reason to come back on a given day: a surprise challenge that rewards baseball knowledge as well as card value.
- Let a theme be as hard as it likes without costing anyone their monthly Ball Knower total.
- Keep each theme cheap to add once its mechanic exists.

Non-goals: comparing scores across themed days, a monthly themed-day ladder, and a theme schedule players can see ahead of time.

## Schedule and standings

- **Every day has two dailies: the classic daily and the event.** The classic daily is unchanged. The event is a second run with its own seed derived from the date, one attempt per device, played under the day's theme.
- **The event's seed picks the theme** at random from the built themes. Repeats are allowed. A theme with variants (Time Capsule's decade, Rivalry Week's pair, Dynasty Day's franchise) counts once in the pick, and the same seed picks the variant (except Birthday Month, which takes its month from the calendar date).
- **The theme is stored in the draft and the replay.** The Worker's verification and replay playback read it from there instead of working it out from the date again, so adding a theme later never changes a past day.
- **Themes are a surprise.** The game never shows upcoming themes. The client computes the seed from the date, so a determined player could predict future themes, and that is accepted.
- **The event has only its own day board.** Its percentile, curve and named board rank raw wins the way the classic daily's do. Everyone played the same theme, so raw wins compare fairly and no par or bot baseline is needed. The event feeds no monthly total.
- **Ball Knower is unchanged.** It counts classic dailies only, exactly as it does today.

## Theme rules live in the draft rules

A theme is part of the day's rules. The browser draft, the Worker's replay check and the native draft port in `engine-cli/src/draft/` all enforce it, as they do for any rule change in `src/lib/game/draft.ts` or `rules.ts`.

The pick list (`Manifest.candidates`) knows each season's franchise, decade, eligible positions and dealt finish (`finish`, the tier its card prints as a pack shows it), batting average (`avg`), ERA (`era`), home runs (`hr`), relief appearances (`relief`) and whether it won an MVP, a Cy Young or an All-Star selection (`honored`), and `Manifest.jackpot` lists the gems. Each season ID also carries its year, league and team code (`mantlmi01:1956:AL:NYA`). `Manifest.players` holds each player's career facts (batting and throwing hand, birth year, month and country, first and last seasons, career franchises, Hall of Fame, alliterative name), and `Manifest.teams` each team-season's record and postseason result, keyed by year and team code. Data preparation builds them from the Lahman People, Teams and Appearances tables plus AwardsPlayers, AllstarFull and HallOfFame. The data column below names the field each theme reads.

**Pack double-ups** (the same franchise rolling more than once, in different decades) are allowed only on themes whose pool can't fill a draft without them. A theme sets what the roster may hold once besides the athlete: a franchise (Classic), a franchise-decade pack (most narrow pool themes), or nothing (Dynasty Day, Rivalry Week and the 1950s Time Capsule, whose pools have too few franchises or packs). A theme's variant is part of its stored id, such as `circuit:AL`, `time-capsule:1990` or `dynasty-day:NYY`.

**No Gems Allowed also turns off jackpots**, since every jackpot season is a gem. **Jobs Draft takes Cleveland in every era**, because the Guardians name only started in 2022.

**The event board ranks only the day's theme.** A replay plays under its stored theme, but the Worker refuses an event submission whose theme differs from the date's.

## Themes

### Pack pool

These change which franchise-decade packs can roll.

| Theme | Rule | Notes |
| --- | --- | --- |
| Report Card | Team or city starts with A, B, C, D or F | Large pool |
| Animal Kingdom | Cardinals, Orioles, Blue Jays, Marlins, Rays, Cubs, Tigers, Diamondbacks | Rays count through their Devil Rays years |
| Junior Circuit / Senior Circuit | AL-only or NL-only, by the season's league | Two variants. The Astros count as NL through 2012 and the Brewers as AL through 1997 |
| Time Capsule | Every pack from one decade, 1950s to 2020s | Eight variants |
| Original Sixteen | Franchises that existed in 1901 | |
| Expansion Draft | Franchises born 1961 or later | |
| Moving Vans | Franchises that relocated: Braves, A's, Dodgers, Giants, Orioles, Twins, Rangers, Brewers, Nationals | |
| West Coast Swing | Teams in Pacific time | East Coast or Central variants possible |
| Coast or Toast | Teams in states or provinces on the ocean | The Great Lakes don't count. The Blue Jays count (Ontario reaches Hudson Bay) |
| Landlubber | Teams in states not on the ocean | Inverse of Coast or Toast |
| Jobs Draft | Guardians, Royals, Brewers, Pirates | Needs double-ups |
| Dynasty Day | Every pack from one franchise, different decades | Needs double-ups by design |
| Rivalry Week | Two rivals: Yankees/Red Sox, Dodgers/Giants, Cubs/Cardinals | Needs double-ups |
| Throwback Night | Seasons under an old name or city: Brooklyn Dodgers, New York Giants, St. Louis Browns, Boston and Milwaukee Braves, Philadelphia and Kansas City A's, both Senators, Colt .45s, Pilots, Expos, Devil Rays, Florida Marlins, California and Anaheim Angels | Fits inside 1950 to 2025. The Cleveland Indians are left out; the name ran through 2021 |
| Saints and Sinners | Padres, Angels, Cardinals, Pirates, and the Devil Rays (1998 to 2007) | |

**Geography themes use the city the team played in that season.** Each season profile already names its historical team (`historicalTeam`, such as "Montreal Expos"), so cards can show it without new data. A franchise-decade pack can span a move (the 1960s Braves pack holds Milwaukee and Atlanta seasons), so these themes filter seasons inside a pack instead of removing whole packs.

### Pack type

| Theme | Rule | Notes |
| --- | --- | --- |
| Loaded Slots | Every pack is a jackpot | The easiest theme |
| Farm System | No jackpots | One rule value |
| Short Stack | Jackpots deal 3 players instead of 6 | One rule value |

### Card filters

These hide some seasons inside packs.

| Theme | Rule | Data needed |
| --- | --- | --- |
| Versatile | Hitters eligible at two or more positions; every pitcher is allowed | None |
| No Gems Allowed | Anything but gems | None (gem list) |
| Even Steven | Even-numbered seasons | None (year in the season ID) |
| Asterisk | The short seasons: 1981, 1994, 1995, 2020 | None. Only 1980s, 1990s and 2020s packs may roll |
| Diamonds in the Rough | Base cards only; no jackpots | None (`finish`) |
| Silver Screen / Gold Rush | Foil only, or foil + emboss only; no jackpots | None (`finish`). Two variants |
| Mendoza Line | Hitters under .200, pitchers with an ERA over 5.50; bust packs instead of jackpots | None (`avg`, `era`, `Manifest.bust`) |
| Small Ball | No hitter with 20+ home runs; pitchers with an ERA under 3.50 | Home runs, ERA |
| Southpaws | Hitters who bat left-handed or switch-hit, and pitchers who throw left-handed | Batting and throwing hand |
| Rookie Card | Each player's first season | Debut year |
| Young Guns | Players 24 or younger that season | Age |
| Grey Beards | Players 35 or older that season | Age |
| Hall of Very Good | No Hall of Famers | Hall of Fame flag |
| Alliteration Nation | First and last name share an initial (Mickey Mantle, Barry Bonds) | Names |
| Award Show | Seasons with an MVP, Cy Young or All-Star selection | Awards |
| Lovable Losers | Seasons from teams that finished under .500 | Team record |
| Champagne Showers / Always a Bridesmaid | World Series winners, or pennant winners that lost the Series | Team results. Two variants |
| Birthday Month | Players born in the current month | Birth month |
| Passport Stamp | Players born outside the US | Birth country |
| One-Club Man | Players who spent their whole career with one franchise | Career franchises |
| Journeyman | Players with six or more franchises in their career | Career franchises |

**On hitter-stat themes, pitchers qualify on ERA.** Mendoza Line wants bad pitchers, over 5.50; Small Ball wants good ones, under 3.50.

**Mendoza Line is a bad-team day.** The current pool has 506 hitter seasons under .200 (73 to 139 per position, about two per pack), 840 starter seasons and 1,730 reliever seasons over a 5.50 ERA. Hitters are the bottleneck, so the theme lets a pack repeat its franchise from another decade, which fills a legal roster. If it proves unplayable, the hitter cutoff can loosen to .220 (1,861 seasons).

**Bust packs replace jackpots on Mendoza Line.** No gem season qualifies, so a bust pack deals six of the worst qualifying seasons instead, drawn the way a jackpot draws from the gems: from `Manifest.bust`, the seasons whose card WAR is under −1 (−0.5 for closers), worst first. The pack deals in brown foil, and its cards keep their usual finishes. About 800 Mendoza seasons are on the bust list.

**One-Club Man and Journeyman have enough players.** Measured on the current pool of 8,516 players: One-Club Man covers 1,256 retired players (15%) and 8% of seasons, with every position filled; players still active are left out. Journeyman covers 1,064 players (12.5%) and 22% of seasons, mostly pitchers; seven or more franchises would leave 560 players.

### Draft flow

| Theme | Rule | Notes |
| --- | --- | --- |
| Blindfolded | Cards show name, team and year only, with no stats | Display only. The pick list sorts by name, cards show "?" for stats in base finish and don't flip. The Worker and the native draft need nothing |
| Bullpen Day | Every pitcher, starters included, must have come out of the bullpen that season | `relief` (games minus games started) |

## Delivery

| Step | Usable result |
| --- | --- |
| T01: Event daily and theme rules (implemented) | A second daily each day with its own seed, its own board and one attempt per device; a theme field on its rules, stored in the draft and replay and read by verification and the native port. The Worker's `daily_submissions` row (keyed by date and device) and the device's daily record must tell the two dailies apart, which needs a device migration |
| T02: Rule values (implemented) | Loaded Slots, Farm System, Short Stack, No Gems Allowed, Versatile |
| T03: Pack pool and double-ups (implemented) | The pack-pool themes |
| T04: Season-ID filters (implemented) | Even Steven, Asterisk, and the season-city filtering for geography themes |
| T05: Finish tier (implemented) | Diamonds in the Rough, Silver Screen, Gold Rush |
| T06: Stat, team-result and biography fields (implemented) | The remaining card filters, one field at a time; Mendoza Line with bust packs |
| T07: Display themes (implemented) | Blindfolded and Bullpen Day |

Each step adds its themes to the pick. Before a theme joins, a few native drafts under its rules should show that it can fill a legal roster: `node scripts/theme-pool.ts <theme id> > theme.json` writes the theme's allowed seasons, roster rule and jackpot list, and `just draft-spread vorp 1 20 --theme theme.json` drafts under it. Every built theme fills a legal roster under its rule; the T06 and T07 themes keep Classic's one-per-franchise rule except Mendoza Line, which repeats a franchise from another decade (`unique: 'pack'`).

## Rejected

Considered and cut: Sox and Socks, Get in Formation (position packs railroad the draft), No Mulligans, Three True Outcomes, Wheels, Junkballers, Thin Air and Pitcher's Paradise (park pins), Family Business (the source data has no family links, so it needs a hand-made list), and Moneyball (a salary cap needs rethinking for Classic, which has no shop or trades to fix an early mistake).

Also rejected: **a par from bot drafts and a monthly themed-day board.** Scoring themed days against a bot baseline would make them comparable across days, but it needs bot runs before every themed day and a spread adjustment. Keeping each themed day on its own board removes the need.
