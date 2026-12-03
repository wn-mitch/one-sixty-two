<script lang="ts">
	import WinChart from '#lib/components/WinChart.svelte';
	import type { PlayerWins } from '#lib/server/admin-wins.ts';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	const wins = $derived(data.wins);

	type ParkSort = 'runs' | 'mean' | 'top10' | 'best';
	type PlayerSort = 'rank' | 'mean' | 'runs' | 'dailyBest';
	let parkSort = $state<ParkSort>('runs');
	let playerSort = $state<PlayerSort>('rank');
	let query = $state('');
	let openPark = $state<string | null>(null);

	const parks = $derived(wins ? [...wins.parks].sort((a, b) => b[parkSort] - a[parkSort] || b.runs - a.runs) : []);
	const players = $derived.by(() => {
		if (!wins) return [];
		const q = query.trim().toLowerCase();
		const key = (p: PlayerWins) => playerSort === 'rank' ? -p.rank : playerSort === 'dailyBest' ? p.dailyBest ?? -1 : p[playerSort];
		return wins.players
			.filter(p => !q || p.deviceShort.includes(q) || p.name?.toLowerCase().includes(q))
			.sort((a, b) => key(b) - key(a) || a.rank - b.rank);
	});
	const one = (value: number) => value.toFixed(1);
	const count = (value: number) => value.toLocaleString('en-US');
	const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ');
</script>

<svelte:head>
	<title>Wins | 162-0 Admin</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{#snippet sortButton(label: string, active: boolean, onclick: () => void)}
	<button type="button" class="sort" aria-pressed={active} {onclick}>{label}</button>
{/snippet}

<main class="wins-shell">
	<header class="top-bar">
		<div>
			<a class="back" href="/admin">‹ Dashboard</a>
			<h1>Win distribution</h1>
			<p class="muted small">Every own season reported in the last 90 days, across game versions; banned devices left out.</p>
		</div>
		{#if wins}<span class="muted small">Updated {stamp(wins.generatedAt)} UTC</span>{/if}
	</header>

	{#if data.error || !wins}
		<p class="error" role="alert">{data.error ?? 'No data returned from D1.'}</p>
	{:else}
		<section class="panel" aria-labelledby="overall-heading">
			<h2 id="overall-heading">Overall</h2>
			<dl class="ledger">
				<div><dt>Seasons</dt><dd>{count(wins.overall.runs)}</dd></div>
				<div><dt>Devices</dt><dd>{count(wins.overall.devices)}</dd></div>
				<div><dt>Mean</dt><dd>{one(wins.overall.mean)}</dd></div>
				<div><dt>Median</dt><dd>{wins.overall.median}</dd></div>
				<div><dt>Top 10% line</dt><dd>{wins.overall.top10}</dd></div>
				<div><dt>Best</dt><dd>{wins.overall.best}</dd></div>
				<div><dt>150+ wins</dt><dd>{count(wins.overall.over150)}</dd></div>
				<div><dt>162-0</dt><dd>{count(wins.overall.perfect)}</dd></div>
			</dl>
			{#if wins.overall.runs}<WinChart distribution={wins.overall.distribution} subject="Seasons" />{/if}
		</section>

		<section class="panel" aria-labelledby="parks-heading">
			<div class="panel-head">
				<h2 id="parks-heading">By home park <span class="muted small">{parks.length} parks</span></h2>
				<div class="sorts" role="group" aria-label="Sort parks">
					{@render sortButton('Runs', parkSort === 'runs', () => parkSort = 'runs')}
					{@render sortButton('Mean', parkSort === 'mean', () => parkSort = 'mean')}
					{@render sortButton('Top 10%', parkSort === 'top10', () => parkSort = 'top10')}
					{@render sortButton('Best', parkSort === 'best', () => parkSort = 'best')}
				</div>
			</div>
			<div class="table-scroll">
				<table>
					<thead><tr><th>Park</th><th>Runs</th><th>Devices</th><th>Mean</th><th>Median</th><th>Top 10%</th><th>Best</th><th>150+</th><th>162-0</th><th class="spark-col">Spread</th></tr></thead>
					<tbody>
						{#each parks as park (park.stadium)}
							<tr>
								<td><button type="button" class="park" aria-expanded={openPark === park.stadium} onclick={() => openPark = openPark === park.stadium ? null : park.stadium}>{park.name}</button></td>
								<td>{count(park.runs)}</td><td>{park.devices}</td><td>{one(park.mean)}</td><td>{park.median}</td><td>{park.top10}</td>
								<td>{park.best}</td><td>{park.over150}</td><td>{park.perfect}</td>
								<td class="spark-col"><WinChart distribution={park.distribution} subject={`Runs at ${park.name}`} spark /></td>
							</tr>
							{#if openPark === park.stadium}
								<tr class="detail"><td colspan="10"><WinChart distribution={park.distribution} subject={`Runs at ${park.name}`} /></td></tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section class="panel" aria-labelledby="players-heading">
			<div class="panel-head">
				<h2 id="players-heading">Players <span class="muted small">top {wins.players.length} by best season</span></h2>
				<div class="tools">
					<input type="search" placeholder="Name or device" aria-label="Filter players" bind:value={query} />
					<div class="sorts" role="group" aria-label="Sort players">
						{@render sortButton('Best', playerSort === 'rank', () => playerSort = 'rank')}
						{@render sortButton('Mean', playerSort === 'mean', () => playerSort = 'mean')}
						{@render sortButton('Runs', playerSort === 'runs', () => playerSort = 'runs')}
						{@render sortButton('Best daily', playerSort === 'dailyBest', () => playerSort = 'dailyBest')}
					</div>
				</div>
			</div>
			<div class="table-scroll">
				<table>
					<thead><tr><th>#</th><th class="left">Player</th><th>Best</th><th>Mean</th><th>Runs</th><th>150+</th><th>162-0</th><th>Parks</th><th>Dailies</th><th>Best daily</th><th>Daily mean</th><th>Last played</th></tr></thead>
					<tbody>
						{#each players as player (player.deviceShort)}
							<tr>
								<td>{player.rank}</td>
								<td class="who">
									{#if player.name}<b>{player.name}</b>{#if player.nameState !== 'shown'} <span class="state">{player.nameState}</span>{/if}{:else}<span class="muted">No name</span>{/if}
									<span class="mono muted">{player.deviceShort}</span>
								</td>
								<td><b>{player.best}</b></td><td>{one(player.mean)}</td><td>{player.runs}</td><td>{player.over150}</td><td>{player.perfect}</td><td>{player.parks}</td>
								<td>{player.dailies}</td><td>{player.dailyBest ?? '–'}</td><td>{player.dailyMean === null ? '–' : one(player.dailyMean)}</td>
								<td class="muted">{stamp(player.lastPlayed)}</td>
							</tr>
						{:else}
							<tr><td colspan="12" class="muted">No players match.</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section class="panel" aria-labelledby="records-heading">
			<h2 id="records-heading">Record seasons</h2>
			<div class="table-scroll">
				<table>
					<thead><tr><th>Wins</th><th class="left">Player</th><th class="left">Park</th><th>When</th><th>Replay</th></tr></thead>
					<tbody>
						{#each wins.records as run (run.replayId + run.deviceShort)}
							<tr>
								<td><b>{run.wins}–{162 - run.wins}</b></td>
								<td class="who">{#if run.name}<b>{run.name}</b>{/if} <span class="mono muted">{run.deviceShort}</span></td>
								<td class="left">{run.park}</td>
								<td class="muted">{stamp(run.submittedAt)}</td>
								<td><a href={`/r/${run.replayId}`}>Replay</a></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
</main>

<style>
	.wins-shell { width: min(100%, 84rem); margin-inline: auto; padding: var(--space-6) var(--space-4) var(--space-16); display: flex; flex-direction: column; gap: var(--space-6); }
	.top-bar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--space-4); padding-bottom: var(--space-4); border-bottom: 1px solid var(--border); }
	.top-bar h1 { margin: var(--space-1) 0; font-size: var(--text-2xl); }
	.back { font-size: var(--text-sm); font-weight: 650; }
	.small { font-size: var(--text-xs); }
	.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--text-xs); }
	.error { color: var(--error); }
	.panel { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; padding: var(--space-5); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); }
	.panel h2 { margin: 0; font-size: var(--text-lg); }
	.panel-head, .tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); }
	.ledger { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr)); gap: var(--space-3); }
	.ledger div { display: grid; gap: 2px; }
	.ledger dt { color: var(--muted); font-size: var(--text-xs); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
	.ledger dd { margin: 0; font-size: var(--text-2xl); font-weight: 750; font-variant-numeric: tabular-nums; }
	.sorts { display: flex; gap: var(--space-1); }
	.sort { min-height: 2rem; padding: 0 var(--space-3); border: 1px solid var(--border); border-radius: var(--radius); background: transparent; color: var(--text); font-size: var(--text-xs); }
	.sort[aria-pressed='true'] { background: var(--text); color: var(--background); border-color: var(--text); }
	.tools input { min-width: 12rem; }
	.park { padding: 0; border: 0; background: none; color: var(--text); font: inherit; font-weight: 650; text-align: left; text-decoration: underline; text-decoration-color: var(--border); cursor: pointer; }
	.spark-col { width: 9rem; }
	.detail td { white-space: normal; }
	.left { text-align: left; }
	.who { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); align-items: baseline; }
	.state { color: var(--error); font-size: var(--text-xs); text-transform: uppercase; }
</style>
