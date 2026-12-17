<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import TokenAmount from '#lib/components/TokenAmount.svelte';
	import { POSITION_GLOSSARY, STAT_GLOSSARY } from '#lib/game/glossary.ts';

	const HITTERS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
	const PITCHERS = ['SP', 'SP', 'SP', 'CL', 'RP', 'RP', 'RP'];
	const hitterPositions = POSITION_GLOSSARY.filter(entry => entry.group === 'hitter');
	const pitcherPositions = POSITION_GLOSSARY.filter(entry => entry.group === 'pitcher');
</script>

<svelte:head>
	<title>How to play | 162-0</title>
	<meta name="description" content="Choose a park, draft 16 players from baseball history and try to win all 162 games." />
</svelte:head>

<ReadingPage title="How to play" wide>
	{#snippet intro()}
		<p>Draft 16 players and try to win all 162 games.</p>
		<p>New to baseball? <a href="#baseball-basics">Look up stats and positions</a>.</p>
	{/snippet}

	<ol class="steps">
		<li class="step">
			<div class="art" aria-hidden="true">
				<svg class="park" viewBox="0 0 160 110">
					<path class="outfield" d="M80 104 L12 36 Q80 -14 148 36 Z" />
					<path class="infield" d="M80 98 L52 70 L80 42 L108 70 Z" />
					<circle class="base" cx="80" cy="98" r="3" />
					<rect class="base" x="105" y="67" width="6" height="6" transform="rotate(45 108 70)" />
					<rect class="base" x="77" y="39" width="6" height="6" transform="rotate(45 80 42)" />
					<rect class="base" x="49" y="67" width="6" height="6" transform="rotate(45 52 70)" />
				</svg>
			</div>
			<h2><span class="number">1</span>Pick a home ballpark</h2>
			<p>You’ll play 81 games here. The fences and altitude matter for both teams. Can’t decide? Tap <strong>Pick a random park</strong>.</p>
		</li>

		<li class="step">
			<div class="art" aria-hidden="true">
				<div class="pack">
					<span class="pack-name">Orioles</span>
					<span class="pack-years">1960–1969</span>
				</div>
			</div>
			<h2><span class="number">2</span>Open a pack</h2>
			<p>Open a pack, then tap the card to see your choices. Most packs feature one team and decade. A <strong>Jackpot</strong> offers top seasons from across the league.</p>
			<p>Pick a season, choose an open spot and tap <strong>Draft</strong> to confirm.</p>
		</li>

		<li class="step">
			<div class="art" aria-hidden="true">
				<div class="pack small"><span class="pack-name">Cubs</span><span class="pack-years">1980s</span></div>
				<div class="pack small extra"><span class="plus">+</span><span class="pack-years">2 left</span></div>
			</div>
			<h2><span class="number">3</span>Try another pack</h2>
			<p>Don’t like your options? Tap <strong>Extra pack</strong>. Switch back with <strong>Packs</strong> before you pick. Save an extra for a tough choice.</p>
		</li>

		<li class="step">
			<div class="art roster-art" aria-hidden="true">
				<div class="slots">
					{#each HITTERS as slot, index (index)}<span class:filled={index < 5}>{slot}</span>{/each}
				</div>
				<div class="slots pitchers">
					{#each PITCHERS as slot, index (index)}<span class:filled={index < 2}>{slot}</span>{/each}
				</div>
			</div>
			<h2><span class="number">4</span>Fill all 16 spots</h2>
			<p>Pick 9 hitters, 3 starters, a closer and 3 relievers. Use each player and franchise once. You can move hitters between eligible positions before the season.</p>
		</li>

		<li class="step">
			<div class="art" aria-hidden="true">
				<div class="scorebug">
					<span class="record">162<span>–</span>0</span>
					<span class="streak">{#each { length: 12 } as _, index (index)}<i></i>{/each}</span>
				</div>
			</div>
			<h2><span class="number">5</span>Set your lineup and play</h2>
			<p>Set your batting order, rotation and bullpen, or tap <strong>Smart all</strong>. Play the season, then find your results in <strong>My teams</strong> and your cards in <strong>Collection</strong>.</p>
		</li>

		<li class="step">
			<div class="art" aria-hidden="true">
				<span class="earn"><TokenAmount amount={1} /></span>
			</div>
			<h2><span class="number">6</span>Earn tokens</h2>
			<p>Earn 1 token per Classic season or 2 for the <strong>Daily</strong>. Your first season earns a bonus token. Buy card finishes in the <strong>Shop</strong> and apply them in <strong>Card factory</strong>.</p>
		</li>
	</ol>

	<section id="baseball-basics" class="basics" aria-labelledby="basics-heading">
		<header class="basics-intro">
			<h2 id="basics-heading">New to baseball? Quick guide</h2>
			<p>For a quick pick in Classic, look for the highest <strong>WAR/162</strong> that fits an open spot.</p>
		</header>

		<div class="basics-grid">
			<section class="basics-panel" aria-labelledby="stats-guide-heading">
				<h3 id="stats-guide-heading">Reading the numbers on a card</h3>
				<ul class="stat-list">
					{#each STAT_GLOSSARY as stat (stat.code)}
						<li>
							<div class="stat-head">
								<strong>{stat.code}</strong>
								<span class="stat-name">{stat.name}</span>
								<span class="direction" class:lower={stat.direction === 'lower'}>
									{stat.direction === 'higher' ? 'Higher is better' : 'Lower is better'}
								</span>
							</div>
							<p>{stat.summary}</p>
						</li>
					{/each}
				</ul>
			</section>

			<section class="basics-panel" aria-labelledby="positions-guide-heading">
				<h3 id="positions-guide-heading">The 16 roster spots</h3>
				<div class="position-groups">
					<div>
						<h4>Hitters (9 spots)</h4>
						<dl>
							{#each hitterPositions as pos (pos.code)}
								<div>
									<dt><strong>{pos.code}</strong> {pos.name}</dt>
									<dd>{pos.summary}</dd>
								</div>
							{/each}
						</dl>
					</div>
					<div>
						<h4>Pitchers (7 spots)</h4>
						<dl>
							{#each pitcherPositions as pos (pos.code)}
								<div>
									<dt><strong>{pos.code}</strong> {pos.name}</dt>
									<dd>{pos.summary}</dd>
								</div>
							{/each}
						</dl>
					</div>
				</div>
			</section>
		</div>
	</section>

	<footer class="next">
		<a class="button primary" href="/">Go to Play</a>
		<a class="button secondary" href="/about">Rules &amp; model</a>
	</footer>
</ReadingPage>

<style>
	.steps { margin: 0; padding: 0; list-style: none; }
	.step { display: grid; gap: var(--space-3); padding-block: var(--space-6); border-top: 1px solid var(--border); }
	.step h2 { display: flex; align-items: baseline; gap: var(--space-3); grid-row: 1; }
	.number { color: var(--accent); font: italic 900 1em/1 'Barlow Condensed', sans-serif; }
	.step p, .basics-intro p { color: var(--muted); }
	.step p strong, .basics-intro p strong { color: var(--text); }
	.art { display: flex; align-items: center; justify-content: center; gap: var(--space-3); height: 8.5rem; align-self: center; }

	.park { width: 9rem; height: auto; }
	.outfield { fill: oklch(40% .07 150); }
	.infield { fill: oklch(55% .07 65); }
	.base { fill: var(--text); }

	.pack { display: grid; place-content: center; justify-items: center; width: 5.5rem; padding-inline: var(--space-1); aspect-ratio: 5 / 7; border-radius: .3rem; background: linear-gradient(160deg, oklch(70% .17 50), oklch(58% .19 40)); box-shadow: inset 0 0 0 2px oklch(100% 0 0 / .35), 0 .5rem 1rem oklch(8% .01 255 / .4); color: oklch(15% .02 50); font-family: 'Barlow Condensed', sans-serif; font-style: italic; font-weight: 900; text-align: center; line-height: 1; }
	.pack-name { font-size: .9375rem; text-transform: uppercase; overflow-wrap: anywhere; }
	.pack-years { margin-top: var(--space-1); font-size: .75rem; }
	.pack.small { width: 4.25rem; }
	.pack.small:first-child { background: linear-gradient(160deg, oklch(45% .15 260), oklch(35% .15 260)); color: oklch(95% .02 260); }
	.pack.extra { background: transparent; box-shadow: inset 0 0 0 2px var(--border); color: var(--muted); }
	.plus { font-size: 1.75rem; font-style: normal; font-weight: 400; }

	.roster-art { flex-direction: column; gap: var(--space-2); }
	.slots { display: grid; grid-template-columns: repeat(9, 1.6rem); gap: 3px; }
	.slots.pitchers { grid-template-columns: repeat(7, 1.6rem); }
	.slots span { display: grid; place-items: center; height: 2.1rem; border: 1px dashed var(--border); border-radius: 3px; color: var(--muted); font: 700 .625rem/1 system-ui, sans-serif; }
	.slots span.filled { border: 0; background: var(--surface-raised); color: var(--text); }

	.scorebug { display: grid; justify-items: center; gap: var(--space-2); }
	.record { font: italic 900 var(--text-3xl)/1 'Barlow Condensed', sans-serif; letter-spacing: .01em; }
	.record span { color: var(--muted); }
	.streak { display: flex; gap: 3px; }
	.streak i { width: .5rem; height: .5rem; border-radius: 50%; background: var(--accent); }

	.earn { color: var(--accent); font: 800 var(--text-3xl)/1 'Barlow Condensed', sans-serif; }

	.basics { display: grid; gap: var(--space-6); }
	.basics-grid { display: grid; gap: var(--space-8); }
	.basics-panel { display: grid; align-content: start; gap: var(--space-3); }
	.basics-panel h4 { margin: 0 0 var(--space-2); color: var(--muted); font-size: var(--text-xs); font-weight: 750; letter-spacing: .06em; text-transform: uppercase; }
	.stat-list { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
	.stat-list li { padding-top: var(--space-3); border-top: 1px solid var(--border); }
	.stat-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-2); margin-bottom: var(--space-1); }
	.stat-head strong { font-size: var(--text-sm); }
	.stat-name { color: var(--muted); font-size: var(--text-xs); font-weight: 650; }
	.direction { margin-left: auto; padding: .1rem .5rem; border-radius: 999px; background: color-mix(in oklch, var(--success) 16%, transparent); color: var(--success); font-size: var(--text-xs); font-weight: 700; }
	.direction.lower { background: color-mix(in oklch, var(--focus) 16%, transparent); color: var(--focus); }
	.stat-list p { margin: 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.5; }
	.position-groups { display: grid; gap: var(--space-5); }
	dl { display: grid; gap: var(--space-2); margin: 0; }
	dl > div { display: grid; gap: 2px; }
	dt { font-size: var(--text-sm); font-weight: 650; }
	dt strong { display: inline-block; min-width: 2.25rem; color: var(--accent); font-variant-numeric: tabular-nums; }
	dd { margin: 0; color: var(--muted); font-size: var(--text-sm); }

	.next { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-8); }
	.next .button { min-width: 10rem; }

	@media (min-width: 48rem) {
		.step { grid-template-columns: minmax(0, 1fr) 16rem; grid-template-rows: auto auto auto; column-gap: var(--space-8); }
		.art { grid-column: 2; grid-row: 1 / -1; }
		.basics-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
	}
	@media (max-width: 22rem) {
		.slots { grid-template-columns: repeat(9, 1.35rem); }
		.slots.pitchers { grid-template-columns: repeat(7, 1.35rem); }
	}
	@media (max-width: 30rem) {
		.next { display: grid; }
	}
</style>
