<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
</script>

<svelte:head>
	<title>Rules &amp; model | 162-0</title>
	<meta name="description" content="How the 162-0 historical baseball draft and plate-appearance simulation work." />
</svelte:head>

<ReadingPage title="Rules &amp; model">
	{#snippet intro()}
		<p>Classic rules apply unless an event says otherwise.</p>
		<nav aria-label="Rules sections">
			<a href="#draft">Draft</a>
			<a href="#season">Season</a>
			<a href="#simulation">Simulation</a>
			<a href="#head-to-head">Head-to-head</a>
			<a href="#rankings">Rankings</a>
		</nav>
	{/snippet}

	<section id="draft">
		<h2>Draft your team</h2>
		<p>Pick 9 hitters and 7 pitchers from AL and NL seasons between 1950 and 2025. Each pick locks in one season. You can’t use the same player or franchise twice.</p>
		<p>You get 2 extra packs per draft. Start your first Classic draft before finishing any season on this device and you get a third. You can compare up to 3 packs at once, including the original. Pick one player.</p>
		<details>
			<summary>Who qualifies at each position?</summary>
			<ul>
				<li><strong>Hitters:</strong> 200 plate appearances (AB + BB + HBP + SH + SF) qualify a hitter for DH. A fielding spot takes 10 games there for that team that season. A generic outfield appearance doesn’t count toward center field.</li>
				<li><strong>Starters:</strong> at least 10 starts and 180 outs, with starts in at least 60% of appearances.</li>
				<li><strong>Relievers:</strong> at least 60 outs, with starts in at most 20% of appearances. Any reliever can close, regardless of saves.</li>
			</ul>
			<p>Before the season you can move or swap eligible hitters, reorder your three starters and assign relief and backup roles to your closer and three relievers.</p>
		</details>
		<details>
			<summary>How do packs and Jackpots work?</summary>
			<p>Every pack has someone who fits. The game avoids team and decade pairs you passed on, then draws an eligible franchise and one of its decades at random. Extra packs favor teams you haven’t opened this pick. A relocated club counts as the same franchise.</p>
			<p>Two of your 16 picks are set aside for Jackpots. Every other pack, including extras, has a 1 in 5 chance. If no eligible Gems remain, you get a team pack.</p>
			<p>A Jackpot deals up to six different players across open positions. Each position draws from its eight best available Gem players. Players you’ve seen in a Jackpot return only when that position runs out of new choices.</p>
		</details>
	</section>

	<section id="season">
		<h2>The 162-game season</h2>
		<p>Play all 30 clubs from 2025, even after your first loss. You alternate home and away. Pick a park for your 81 home games, or play the Daily in the same park as everyone else.</p>
		<details>
			<summary>Can I go 162–0?</summary>
			<p>Yes, but even the best roster we’ve found averages about 156 wins and goes undefeated roughly once in 400 seasons. For a strong draft averaging 142 to 144 wins, the odds are closer to one in several million.</p>
		</details>
		<details>
			<summary>Who do I play?</summary>
			<p>You play each club five times and 12 of them a sixth time. The game shuffles this schedule for each seed. Each opponent fields nine position players, rotates five starters and uses a closer and a shared relief pool.</p>
			<p>Road games use the opponent’s park. Extra innings start with empty bases. No ties, mercy rules or second tries.</p>
		</details>
		<details>
			<summary>Where does my headline come from?</summary>
			<p>It’s a quote about another team, linked to the original newspaper or magazine. Your grade sets the tone. Finish at least six wins above or below expectations and you’ll get a line about a surprise or a letdown.</p>
		</details>
		<details>
			<summary>What gets saved or shared?</summary>
			<p>Finished teams stay on this device until you delete them. In <a href="/seasons">My teams</a>, copy a replay link to show someone the season. On Results, <strong>Challenge a friend</strong> invites them to beat your record.</p>
			<p>Your browser simulates the season and publishes the replay. You can share the link while the images render. If that fails, retry without losing the replay. If you can’t copy the image, choose <strong>Download PNG</strong>.</p>
			<p>The server checks the record, replay format and image dimensions, then keeps the first publication. Opening a replay runs the draft and season again from the recorded choices, park and seed. Incompatible links offer a new draft. Retired teams keep their rosters and records but can’t play head-to-head.</p>
		</details>
	</section>

	<section id="simulation">
		<h2>How games are played</h2>
		<p>The game simulates one plate appearance at a time. The batter’s and pitcher’s historical stats set the odds of a walk, hit batter, strikeout or contact.</p>
		<p>On contact, the game estimates where the ball goes and whether a fielder can reach it. Your box scores and awards come from those simulated plays.</p>
		<details>
			<summary>What changes the outcome of a play?</summary>
			<ul>
				<li><strong>Matchups:</strong> the game adjusts for era and home park. Hitters get a small edge against opposite-handed pitchers.</li>
				<li><strong>Ballparks:</strong> elevation affects flight. Home runs have to clear the actual fence distance and height. Park cards label estimates.</li>
				<li><strong>Fielding:</strong> range, errors and throws decide close plays. Speed and the opposing arm matter on steals and extra bases.</li>
				<li><strong>Pitching:</strong> each starter gets 54 starts. Historical innings per start guide workload. Bullpen roles and rest decide who takes over.</li>
			</ul>
			<p>There are no injuries, weather effects or hidden boosts.</p>
		</details>
	</section>

	<section id="head-to-head">
		<h2>Head-to-head series</h2>
		<p>Choose two saved teams or paste replay links in <a href="/seasons">My teams</a>. Both need the same game version. First to three wins takes the series.</p>
		<p>The team with more regular-season wins hosts games 1, 2 and 5. Swapping the teams gives you the same games.</p>
		<details>
			<summary>How do ties, rest days and awards work?</summary>
			<p>The game replays both seasons to seed the teams. On a tie, the replay link that sorts first gets home advantage. Identical links favor Team A.</p>
			<p>Games fall on days 1, 2, 4, 5 and 7. Starters cycle in order and closer fatigue carries over. A series link contains both replays and optional team names. The server doesn’t store the series.</p>
			<p>Game and series MVP go to the player on either team with the most runs above neutral, counting batting, running, fielding and pitching before rounding. Ties go by replay link, then season ID. The relief pool can’t win.</p>
			<p>Top bat, Wheels, Glove and Ace reward each skill separately. Wheels and Glove require 0.05 runs. LVP goes to the lowest total. Highlights and lowlights show the biggest swings in Team A’s chance of winning.</p>
		</details>
	</section>

	<section id="rankings">
		<h2>Card rankings</h2>
		<p><strong>WAR/162</strong> estimates how many more games you’d win with this player than with a replacement over a full season. It sets the default order in Classic and the card’s finish. It doesn’t give the player a boost.</p>
		<details>
			<summary>How is WAR/162 calculated?</summary>
			<p>Hitters rank by batting and pitchers by pitching, at ten runs per win. The simulation sets the gaps between cards. Each role’s average matches the historical data below. Fielding uses separate stats for each position.</p>
			<p>Missing values aren’t zeros. Incomplete seasons from the latest year are left out. Old team bullpen cards stay in your collection without an individual WAR.</p>
			<div class="ranking-source">
				<dl>
					<div><dt>Dataset</dt><dd>JEFFBAGWELL historical WAR, 1901–2025</dd></div>
					<div><dt>Credit</dt><dd>Neil Paine, averaging Baseball-Reference and FanGraphs WAR</dd></div>
					<div><dt>Licence</dt><dd><a href="https://github.com/Neil-Paine-1/MLB-WAR-data-historical/blob/master/LICENSE.txt" rel="license">MIT</a></dd></div>
					<div><dt>Source</dt><dd><a href="https://github.com/Neil-Paine-1/MLB-WAR-data-historical">github.com/Neil-Paine-1/MLB-WAR-data-historical</a></dd></div>
				</dl>
				<p>JEFFBAGWELL averages two different WAR formulas. Your season results come from simulated plays. Most play and fielding counts come from the <a href="/credits">Lahman data</a>.</p>
			</div>
		</details>
	</section>

	<nav aria-label="Related pages">
		<a href="/">Go to Play</a>
		<a href="/how-to-play">How to play</a>
		<a href="/credits">Data and image credits</a>
	</nav>
</ReadingPage>

<style>
	nav[aria-label='Related pages'] { display: flex; flex-wrap: wrap; gap: var(--space-4); }
	nav[aria-label='Related pages'] a { display: inline-flex; align-items: center; min-height: 2.75rem; }
	ul { list-style: disc; padding-left: var(--space-5); margin-top: var(--space-3); }
	li + li { margin-top: var(--space-2); }
	.ranking-source {
		margin-top: var(--space-6);
		padding-top: var(--space-5);
		border-top: 1px solid var(--border);
	}
	dl { display: grid; gap: var(--space-3); margin-bottom: var(--space-4); }
	dt { color: var(--muted); font-size: var(--text-xs); font-weight: 750; letter-spacing: .04em; text-transform: uppercase; }
</style>
