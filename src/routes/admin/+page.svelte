<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import type { CosmeticKind, DailyActivityPoint } from '#lib/server/admin-bi.ts';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let selectedKind = $state<'all' | CosmeticKind>('all');
	let stockFilter = $state<'all' | 'unlocked' | 'zero'>('all');
	let searchQuery = $state('');
	let refreshing = $state(false);
	let hoveredDay = $state<DailyActivityPoint | null>(null);

	const dashboard = $derived(data.dashboard);

	const kindItems = $derived.by(() => {
		if (!dashboard) return [];
		return selectedKind === 'all' ? dashboard.shop.items : dashboard.shop.items.filter(item => item.kind === selectedKind);
	});

	const filteredItems = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return kindItems.filter(item => {
			if (stockFilter === 'unlocked' && item.unlocks === 0) return false;
			if (stockFilter === 'zero' && item.unlocks > 0) return false;
			if (q && !item.name.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q)) return false;
			return true;
		});
	});

	const maxItemUnlocks = $derived(
		dashboard ? Math.max(1, ...dashboard.shop.items.map(item => item.unlocks)) : 1
	);

	const maxDailyVolume = $derived(
		dashboard ? Math.max(1, ...dashboard.activity.dailySeries.map(d => Math.max(d.classicRuns + d.dailyRuns, d.unlocks))) : 1
	);

	const maxParkRuns = $derived(
		dashboard ? Math.max(1, ...dashboard.activity.topParks.map(p => p.runs)) : 1
	);

	const activeDay = $derived(
		hoveredDay ?? (dashboard ? dashboard.activity.dailySeries.at(-1) ?? null : null)
	);

	const moderationAlertCount = $derived(
		dashboard
			? dashboard.moderation.heldNames.length + dashboard.moderation.reports.length + dashboard.moderation.flaggedDevices.length
			: 0
	);

	function pct(ratio: number): string {
		return `${(ratio * 100).toFixed(1)}%`;
	}

	function shortDate(iso: string): string {
		return iso.slice(5, 10);
	}

	function shortStamp(iso: string | null): string {
		if (!iso) return 'Never';
		return iso.slice(0, 16).replace('T', ' ');
	}

	async function refresh(): Promise<void> {
		if (refreshing) return;
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}
</script>

<svelte:head>
	<title>Admin | 162-0</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<main class="admin-shell">
	{#if !data.configured}
		<section class="gate">
			<p class="eyebrow">Admin</p>
			<h1>Admin token not set</h1>
			<p class="muted">
				Set the <code>ADMIN_TOKEN</code> secret on the Cloudflare Worker to enable this dashboard.
			</p>
			<pre class="cmd">npx wrangler secret put ADMIN_TOKEN</pre>
			<p class="muted">For local development, add <code>ADMIN_TOKEN=your-secret</code> to <code>.dev.vars</code>.</p>
		</section>
	{:else if !data.authenticated}
		<section class="gate">
			<p class="eyebrow">Admin</p>
			<h1>Sign in</h1>
			<p class="muted">Enter the Worker <code>ADMIN_TOKEN</code> to view shop, play, and moderation data from D1.</p>
			{#if form?.error}
				<p class="error" role="alert">{form.error}</p>
			{/if}
			<form method="POST" action="?/login" class="login-form">
				<label for="admin-token" class="eyebrow">Admin token</label>
				<input id="admin-token" name="token" type="password" autocomplete="current-password" required />
				<button type="submit" class="primary">Sign in</button>
			</form>
		</section>
	{:else if data.error || !dashboard}
		<section class="gate">
			<p class="eyebrow">Admin</p>
			<h1>Dashboard unavailable</h1>
			<p class="error" role="alert">{data.error ?? 'No data returned from D1.'}</p>
			<button type="button" onclick={refresh} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Retry'}</button>
		</section>
	{:else}
		<header class="top-bar">
			<div>
				<p class="eyebrow">162-0 Admin</p>
				<h1>Shop and play</h1>
			</div>
			<div class="top-actions">
				<a class="button secondary" href="/admin/wins">Win distribution</a>
				<span class="stamp">Updated {shortStamp(dashboard.generatedAt)} UTC</span>
				<button type="button" class="secondary" onclick={refresh} disabled={refreshing}>
					{refreshing ? 'Refreshing…' : 'Refresh'}
				</button>
				<form method="POST" action="?/logout">
					<button type="submit" class="quiet">Sign out</button>
				</form>
			</div>
		</header>

		<!-- Scoreboard ledger strip: high-signal summary numbers in one tight horizontal band -->
		<section class="ledger-strip" aria-label="Key metrics">
			<div class="ledger-cell">
				<span class="eyebrow">Shop adoption</span>
				<strong class="metric accent">{pct(dashboard.shop.adoptionRate)}</strong>
				<span class="sub">{dashboard.shop.buyingDevices} of {dashboard.shop.activeDevices} devices</span>
			</div>
			<div class="ledger-cell">
				<span class="eyebrow">Total unlocks</span>
				<strong class="metric">{dashboard.shop.totalUnlocks.toLocaleString()}</strong>
				<span class="sub">{dashboard.shop.unlocksLast7d} in 7d · {dashboard.shop.unlocksLast30d} in 30d</span>
			</div>
			<div class="ledger-cell">
				<span class="eyebrow">Tokens spent</span>
				<strong class="metric">{dashboard.shop.totalCoinsSpent.toLocaleString()}</strong>
				<span class="sub">
					{#if dashboard.shop.buyingDevices > 0}
						{dashboard.shop.avgCoinsPerBuyer.toFixed(1)} avg per buyer
					{:else}
						No buyers yet
					{/if}
				</span>
			</div>
			<div class="ledger-cell">
				<span class="eyebrow">Classic runs</span>
				<strong class="metric">{dashboard.activity.totalClassicRuns.toLocaleString()}</strong>
				<span class="sub">{dashboard.activity.runsLast7d} in 7d ({dashboard.activity.devicesLast7d} devices)</span>
			</div>
			<div class="ledger-cell">
				<span class="eyebrow">Daily runs</span>
				<strong class="metric">{dashboard.activity.totalDailyRuns.toLocaleString()}</strong>
				<span class="sub">{dashboard.activity.totalDailyDevices} devices</span>
			</div>
			<div class="ledger-cell">
				<span class="eyebrow">Moderation</span>
				<strong class="metric" class:alert={moderationAlertCount > 0}>{moderationAlertCount}</strong>
				<span class="sub">
					{dashboard.moderation.heldNames.length} held · {dashboard.moderation.reports.length} reports
				</span>
			</div>
		</section>

		<!-- Players: unique devices, retention, who stays, what brings them back, events -->
		{@const players = dashboard.players}
		{@const maxDevices = Math.max(1, ...players.series.map(day => day.devices))}
		<section class="panel" aria-labelledby="players-heading">
			<div class="panel-head">
				<h2 id="players-heading">Players</h2>
				<span class="muted small">Finished seasons only, by New York day, since {players.since}</span>
			</div>
			<div class="ledger-strip inner-strip">
				<div class="ledger-cell">
					<span class="eyebrow">Devices today</span>
					<strong class="metric accent">{players.devices.today}</strong>
					<span class="sub">{players.devices.yesterday} yesterday · {players.devices.averageDaily7.toFixed(1)} a day last week</span>
				</div>
				<div class="ledger-cell">
					<span class="eyebrow">Last 7 days</span>
					<strong class="metric">{players.devices.last7}</strong>
					<span class="sub">{players.devices.fresh7} new</span>
				</div>
				<div class="ledger-cell">
					<span class="eyebrow">Last 30 days</span>
					<strong class="metric">{players.devices.last30}</strong>
					<span class="sub">{players.devices.fresh30} new · {players.devices.total} ever recorded</span>
				</div>
				<div class="ledger-cell">
					<span class="eyebrow">Stickiness</span>
					<strong class="metric">{pct(players.devices.last30 > 0 ? players.devices.averageDaily7 / players.devices.last30 : 0)}</strong>
					<span class="sub">Average day ÷ 30-day devices</span>
				</div>
				<div class="ledger-cell">
					<span class="eyebrow">Event devices</span>
					<strong class="metric">{players.events.devices7}</strong>
					<span class="sub">7 days · {players.events.devices30} in 30 · {players.events.runs} runs</span>
				</div>
			</div>
			<div class="chart-readout">
				<span class="legend-dot classic">Returning</span>
				<span class="legend-dot daily">New that day</span>
			</div>
			<div class="chart-frame">
				<svg viewBox="-14 0 628 180" class="trend-svg" role="img" aria-label="Devices that finished a season each day, last 30 days">
					<line x1="0" y1="30" x2="600" y2="30" class="grid-line" />
					<line x1="0" y1="90" x2="600" y2="90" class="grid-line" />
					<line x1="0" y1="150" x2="600" y2="150" class="grid-line" />
					{#each players.series as day, index (day.date)}
						{@const x = index * 20 + 2}
						{@const freshH = Math.round((day.fresh / maxDevices) * 125)}
						{@const backH = Math.round(((day.devices - day.fresh) / maxDevices) * 125)}
						<g>
							<title>{day.date}: {day.devices} devices, {day.fresh} new · daily {day.daily}, event {day.event}, free play {day.free}</title>
							<rect x={x - 2} y="10" width="20" height="145" class="hit-area" />
							{#if backH > 0}<rect {x} y={150 - backH} width="14" height={backH} rx="1" class="bar-classic" />{/if}
							{#if freshH > 0}<rect {x} y={150 - backH - freshH} width="14" height={freshH} rx="1" class="bar-daily" />{/if}
							{#if day.devices > 0}<text x={x + 7} y={144 - backH - freshH} text-anchor="middle" class="axis-label">{day.devices}</text>{/if}
							{#if index % 5 === 0 || index === players.series.length - 1}
								<text x={x + 7} y="170" text-anchor="middle" class="axis-label">{shortDate(day.date)}</text>
							{/if}
						</g>
					{/each}
				</svg>
			</div>
		</section>

		<section class="panel-grid two-col" aria-labelledby="retention-heading">
			<div class="panel">
				<div class="panel-head">
					<h2 id="retention-heading">Retention</h2>
					<span class="muted small">{players.cohort.fresh} new devices{players.cohort.established ? ` · ${players.cohort.established} older ones left out` : ''}</span>
				</div>
				<div class="table-scroll">
					<table class="bi-table">
						<thead><tr><th>After</th><th>New devices</th><th>Played that day</th><th>Still playing later</th></tr></thead>
						<tbody>
							{#each players.retention as point (point.day)}
								{@const exact = point.eligible ? point.exact / point.eligible : 0}
								{@const still = point.eligible ? point.still / point.eligible : 0}
								<tr class:zero-row={!point.eligible}>
									<td class="label-col">Day {point.day}</td>
									<td>{point.eligible}</td>
									<td class="bar-cell">{#if point.eligible}<div class="bar-wrap"><span class="bar-fill accent-bg" style="width: {Math.round(exact * 100)}%"></span><span class="bar-val">{pct(exact)}</span></div>{:else}<span class="muted">Too soon</span>{/if}</td>
									<td class="bar-cell">{#if point.eligible}<div class="bar-wrap"><span class="bar-fill focus-bg" style="width: {Math.round(still * 100)}%"></span><span class="bar-val">{pct(still)}</span></div>{:else}<span class="muted">Too soon</span>{/if}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<p class="muted small">“Played that day” is the classic Day-N number other games quote. “Still playing later” counts anyone seen on that day or after, so it shows who has not left.</p>
			</div>

			<div class="panel">
				<div class="panel-head">
					<h2>By starting week</h2>
					<span class="muted small">Share who played again in each later week</span>
				</div>
				{#if players.weekly.every(week => week.size === 0)}
					<p class="muted">No new devices in the last eight weeks.</p>
				{:else}
					<div class="table-scroll">
						<table class="bi-table">
							<thead><tr><th>Week of</th><th>New</th>{#each players.weekly[0].weeks as _, index (index)}<th>Wk {index + 1}</th>{/each}</tr></thead>
							<tbody>
								{#each players.weekly as week (week.start)}
									<tr class:zero-row={!week.size}>
										<td class="label-col mono">{shortDate(week.start)}</td>
										<td>{week.size}</td>
										{#each week.weeks as cell, index (index)}
											<td class="heat" style={cell ? `--heat: ${Math.round((cell[0] / cell[1]) * 100)}%` : ''} title={cell ? `${cell[0]} of ${cell[1]}` : 'Not finished yet'}>{cell ? `${Math.round((cell[0] / cell[1]) * 100)}%` : ''}</td>
										{/each}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
				<p class="muted small">Read across a row to see one group fade. Read down a column to see whether newer groups hold better than older ones, which is how you tell a change helped.</p>
			</div>
		</section>

		<section class="panel-grid two-col" aria-labelledby="segments-heading">
			<div class="panel">
				<div class="panel-head">
					<h2 id="segments-heading">Who stays and who leaves</h2>
					<span class="muted small">New devices at least 14 days old, by their first day</span>
				</div>
				{#if players.segments.every(segment => segment.devices === 0)}
					<p class="muted">No new device is 14 days old yet.</p>
				{:else}
					{@const [gone, brief, kept] = players.segments}
					<div class="table-scroll">
						<table class="bi-table">
							<thead><tr><th>On day one</th><th>Never came back</th><th>Left within a week</th><th>Still here after a week</th></tr></thead>
							<tbody>
								<tr><td class="label-col">Devices</td><td>{gone.devices}</td><td>{brief.devices}</td><td>{kept.devices}</td></tr>
								<tr><td class="label-col">Seasons finished</td>{#each players.segments as segment (segment.id)}<td>{segment.firstDay.seasons.toFixed(1)}</td>{/each}</tr>
								<tr><td class="label-col">Best record (wins)</td>{#each players.segments as segment (segment.id)}<td>{segment.firstDay.bestWins.toFixed(0)}</td>{/each}</tr>
								<tr><td class="label-col">Played the daily</td>{#each players.segments as segment (segment.id)}<td>{pct(segment.firstDay.daily)}</td>{/each}</tr>
								<tr><td class="label-col">Played the event</td>{#each players.segments as segment (segment.id)}<td>{pct(segment.firstDay.event)}</td>{/each}</tr>
								<tr><td class="label-col">Played free play</td>{#each players.segments as segment (segment.id)}<td>{pct(segment.firstDay.free)}</td>{/each}</tr>
								<tr><td class="label-col">Set a board name</td>{#each players.segments as segment (segment.id)}<td>{pct(segment.firstDay.named)}</td>{/each}</tr>
								<tr><td class="label-col">Bought in the Shop</td>{#each players.segments as segment (segment.id)}<td>{pct(segment.firstDay.unlocked)}</td>{/each}</tr>
								<tr><td class="label-col">Days played in first 14</td>{#each players.segments as segment (segment.id)}<td>{segment.activeDays.toFixed(1)}</td>{/each}</tr>
							</tbody>
						</table>
					</div>
				{/if}
				<p class="muted small">Look for rows where the right column is far from the left. That first-day behaviour goes with staying; it does not prove it causes staying.</p>
			</div>

			<div class="panel">
				<div class="panel-head">
					<h2>What brings them back</h2>
					<span class="muted small">{players.returns.days} return days in the last 30</span>
				</div>
				{#if players.returns.days === 0}
					<p class="muted">Nobody has come back for a second day yet.</p>
				{:else}
					<div class="table-scroll">
						<table class="bi-table">
							<thead><tr><th>Played on the return day</th><th>Share of return days</th></tr></thead>
							<tbody>
								{#each players.returns.mix as row (row.label)}
									<tr><td class="label-col">{row.label}{row.label.includes('+') ? '' : ' only'}</td><td class="bar-cell"><div class="bar-wrap"><span class="bar-fill accent-bg" style="width: {Math.round((row.days / players.returns.days) * 100)}%"></span><span class="bar-val">{pct(row.days / players.returns.days)}</span></div></td></tr>
								{/each}
							</tbody>
						</table>
					</div>
					<div class="table-scroll">
						<table class="bi-table">
							<thead><tr><th>Time away before it</th><th>Return days</th></tr></thead>
							<tbody>
								{#each players.returns.gaps as row (row.label)}
									<tr><td class="label-col">{row.label}</td><td class="bar-cell"><div class="bar-wrap"><span class="bar-fill focus-bg" style="width: {Math.round((row.days / players.returns.days) * 100)}%"></span><span class="bar-val">{row.days}</span></div></td></tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
				<p class="muted small">Days played in the last 7, by device: {#each players.habit as row, index (row.label)}{index ? ' · ' : ''}{row.label} <strong>{row.devices}</strong>{/each}</p>
			</div>
		</section>

		<section class="panel" aria-labelledby="events-heading">
			<div class="panel-head">
				<h2 id="events-heading">Event plays</h2>
				<span class="muted small">Last 14 days{players.events.bothDays ? ` · event played before the daily ${pct(players.events.eventFirst / players.events.bothDays)} of the time` : ''}</span>
			</div>
			{#if players.events.days.length === 0}
				<p class="muted">No event runs in the last 14 days.</p>
			{:else}
				<div class="table-scroll">
					<table class="bi-table">
						<thead><tr><th>Date</th><th>Theme</th><th>Event devices</th><th>Daily devices</th><th>Daily players who also played it</th><th>Avg wins</th></tr></thead>
						<tbody>
							{#each players.events.days as day (day.date)}
								{@const attach = day.dailyDevices ? day.both / day.dailyDevices : 0}
								<tr>
									<td class="label-col mono">{shortDate(day.date)}</td>
									<td class="label-col">{day.theme}</td>
									<td>{day.devices}</td>
									<td>{day.dailyDevices}</td>
									<td class="bar-cell"><div class="bar-wrap"><span class="bar-fill accent-bg" style="width: {Math.round(attach * 100)}%"></span><span class="bar-val">{pct(attach)}</span></div></td>
									<td>{day.avgWins.toFixed(1)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</section>

		<!-- Panel 1: Shop adoption by engagement depth + Recent unlocks -->
		<section class="panel-grid two-col" aria-labelledby="adoption-heading">
			<div class="panel">
				<div class="panel-head">
					<h2 id="adoption-heading">Shop adoption by runs played</h2>
					<span class="muted small">Buyers by Classic runs played</span>
				</div>
				{#if dashboard.shop.adoptionByRunBucket.length === 0}
					<p class="muted">No Classic runs recorded yet.</p>
				{:else}
					<div class="table-scroll">
						<table class="bi-table">
							<thead>
								<tr>
									<th>Runs</th>
									<th>Devices</th>
									<th>Buyers</th>
									<th>Adoption</th>
									<th>Unlocks</th>
									<th>Tokens</th>
								</tr>
							</thead>
							<tbody>
								{#each dashboard.shop.adoptionByRunBucket as row (row.bucket)}
									{@const rate = row.devices > 0 ? row.buyers / row.devices : 0}
									<tr>
										<td class="label-col">{row.bucket}</td>
										<td>{row.devices}</td>
										<td>{row.buyers}</td>
										<td class="bar-cell">
											<div class="bar-wrap">
												<span class="bar-fill accent-bg" style="width: {Math.round(rate * 100)}%"></span>
												<span class="bar-val">{pct(rate)}</span>
											</div>
										</td>
										<td>{row.unlocks}</td>
										<td>{row.coinsSpent}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</div>

			<div class="panel">
				<div class="panel-head">
					<h2>Recent unlocks</h2>
					<span class="muted small">Latest 15</span>
				</div>
				{#if dashboard.shop.recentUnlocks.length === 0}
					<p class="muted">No shop unlocks reported yet. Existing devices send their owned items on their next visit.</p>
				{:else}
					<div class="table-scroll">
						<table class="bi-table">
							<thead>
								<tr>
									<th>Item</th>
									<th>Tokens</th>
									<th>Device</th>
									<th>When (UTC)</th>
								</tr>
							</thead>
							<tbody>
								{#each dashboard.shop.recentUnlocks as entry (`${entry.deviceShort}-${entry.itemId}`)}
									<tr>
										<td class="label-col">
											<span class="item-name">{entry.name}</span>
											<span class="kind-tag">{entry.kind}</span>
										</td>
										<td>{entry.cost}</td>
										<td class="mono">{entry.deviceShort}</td>
										<td class="muted">{shortStamp(entry.unlockedAt)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</div>
		</section>

		<!-- Panel 2: Category & Item catalog breakdown -->
		<section class="panel" aria-labelledby="catalog-heading">
			<div class="panel-head">
				<h2 id="catalog-heading">Shop catalog</h2>
				<span class="muted small">
					{dashboard.shop.items.filter(i => i.unlocks > 0).length} of {dashboard.shop.items.length} items unlocked at least once
				</span>
			</div>

			<div class="category-strip">
				<button
					type="button"
					class="cat-pill"
					class:active={selectedKind === 'all'}
					onclick={() => (selectedKind = 'all')}
				>
					<span>All categories</span>
					<strong>{dashboard.shop.totalUnlocks}</strong>
				</button>
				{#each dashboard.shop.categories as cat (cat.kind)}
					<button
						type="button"
						class="cat-pill"
						class:active={selectedKind === cat.kind}
						onclick={() => (selectedKind = cat.kind)}
					>
						<span>{cat.label}</span>
						<strong>{cat.totalUnlocks}</strong>
						<small>{cat.unlockedCatalogCount}/{cat.catalogCount} items · {cat.coinsSpent} tokens</small>
					</button>
				{/each}
			</div>

			<div class="filter-bar">
				<div class="segmented" role="group" aria-label="Filter by unlock count">
					<button type="button" class:active={stockFilter === 'all'} onclick={() => (stockFilter = 'all')}>
						All ({kindItems.length})
					</button>
					<button type="button" class:active={stockFilter === 'unlocked'} onclick={() => (stockFilter = 'unlocked')}>
						Unlocked ({kindItems.filter(i => i.unlocks > 0).length})
					</button>
					<button type="button" class:active={stockFilter === 'zero'} onclick={() => (stockFilter = 'zero')}>
						Not unlocked ({kindItems.filter(i => i.unlocks === 0).length})
					</button>
				</div>
				<input
					type="search"
					class="search-input"
					placeholder="Filter by name or ID…"
					bind:value={searchQuery}
					aria-label="Filter catalog items"
				/>
			</div>

			<div class="table-scroll catalog-scroll">
				<table class="bi-table">
					<thead>
						<tr>
							<th>Item</th>
							<th>Category</th>
							<th>Price</th>
							<th>Unlocks</th>
							<th>Tokens spent</th>
							<th>Last unlocked</th>
						</tr>
					</thead>
					<tbody>
						{#each filteredItems as item (item.id)}
							<tr class:zero-row={item.unlocks === 0}>
								<td class="label-col">
									<span class="item-name">{item.name}</span>
									<span class="mono muted small">{item.id}</span>
								</td>
								<td class="muted">{item.kind}</td>
								<td>{item.cost}</td>
								<td class="bar-cell">
									<div class="bar-wrap">
										<span class="bar-fill accent-bg" style="width: {Math.round((item.unlocks / maxItemUnlocks) * 100)}%"></span>
										<span class="bar-val">{item.unlocks}</span>
									</div>
								</td>
								<td>{item.coinsSpent}</td>
								<td class="muted">{shortStamp(item.lastUnlockedAt)}</td>
							</tr>
						{:else}
							<tr>
								<td colspan="6" class="muted">
									{#if stockFilter === 'zero' && !searchQuery.trim()}
										Every item in this category has been unlocked at least once.
									{:else}
										No catalog items match this filter.
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<!-- Panel 3: Play activity trends + Top parks -->
		<section class="panel-grid activity-grid" aria-labelledby="activity-heading">
			<div class="panel">
				<div class="panel-head">
					<h2 id="activity-heading">30-day runs and unlocks</h2>
					{#if activeDay}
						<div class="chart-readout">
							<span class="mono">{activeDay.date}</span>
							<span class="legend-dot classic">Classic {activeDay.classicRuns}</span>
							<span class="legend-dot daily">Daily {activeDay.dailyRuns}</span>
							<span class="legend-dot unlock">Unlocks {activeDay.unlocks}</span>
						</div>
					{/if}
				</div>

				<div class="chart-frame">
					<svg viewBox="-14 0 628 180" class="trend-svg" role="img" aria-label="30-day runs and unlocks chart">
						<!-- Hairline horizontal guides -->
						<line x1="0" y1="30" x2="600" y2="30" class="grid-line" />
						<line x1="0" y1="90" x2="600" y2="90" class="grid-line" />
						<line x1="0" y1="150" x2="600" y2="150" class="grid-line" />

						{#each dashboard.activity.dailySeries as day, index (day.date)}
							{@const x = index * 20 + 2}
							{@const classicH = Math.round((day.classicRuns / maxDailyVolume) * 125)}
							{@const dailyH = Math.round((day.dailyRuns / maxDailyVolume) * 125)}
							{@const unlockH = day.unlocks > 0 ? Math.max(4, Math.round((day.unlocks / maxDailyVolume) * 125)) : 0}
							<g
								class="bar-col"
								class:selected={activeDay?.date === day.date}
								role="button"
								tabindex="0"
								aria-label="{day.date}: {day.classicRuns} classic, {day.dailyRuns} daily, {day.unlocks} unlocks"
								onmouseenter={() => (hoveredDay = day)}
								onfocus={() => (hoveredDay = day)}
							>
								<rect x={x - 2} y="10" width="20" height="145" class="hit-area" />
								{#if classicH > 0}
									<rect x={x} y={150 - classicH} width="10" height={classicH} rx="1" class="bar-classic" />
								{/if}
								{#if dailyH > 0}
									<rect x={x} y={150 - classicH - dailyH} width="10" height={dailyH} rx="1" class="bar-daily" />
								{/if}
								{#if unlockH > 0}
									<rect x={x + 11} y={150 - unlockH} width="5" height={unlockH} rx="1" class="bar-unlock" />
								{/if}
								{#if index % 5 === 0 || index === dashboard.activity.dailySeries.length - 1}
									<text x={x + 8} y="170" text-anchor="middle" class="axis-label">{shortDate(day.date)}</text>
								{/if}
							</g>
						{/each}
					</svg>
				</div>
			</div>

			<div class="panel">
				<div class="panel-head">
					<h2>Top home parks</h2>
					<span class="muted small">Last 90 days</span>
				</div>
				{#if dashboard.activity.topParks.length === 0}
					<p class="muted">No Classic runs recorded yet.</p>
				{:else}
					<div class="table-scroll">
						<table class="bi-table">
							<thead>
								<tr>
									<th>Park</th>
									<th>Runs</th>
									<th>Devices</th>
									<th>Avg wins</th>
								</tr>
							</thead>
							<tbody>
								{#each dashboard.activity.topParks as park (park.stadium)}
									<tr>
										<td class="label-col mono">{park.stadium}</td>
										<td class="bar-cell">
											<div class="bar-wrap">
												<span class="bar-fill focus-bg" style="width: {Math.round((park.runs / maxParkRuns) * 100)}%"></span>
												<span class="bar-val">{park.runs}</span>
											</div>
										</td>
										<td>{park.devices}</td>
										<td>{park.avgWins.toFixed(1)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</div>
		</section>

		<!-- Panel 4: Moderation overview -->
		<section class="panel" aria-labelledby="moderation-heading">
			<div class="panel-head">
				<h2 id="moderation-heading">Moderation</h2>
				<span class="muted small">
					{dashboard.moderation.blockRules} block rules · {dashboard.moderation.allowRules} allow rules
				</span>
			</div>

			{#if form?.error}
				<p class="error" role="alert">{form.error}</p>
			{/if}
			<div class="mod-grid">
				<div>
					<h3>Held board names ({dashboard.moderation.heldNames.length})</h3>
					{#if dashboard.moderation.heldNames.length === 0}
						<p class="muted small">No held names.</p>
					{:else}
						<div class="table-scroll">
							<table class="bi-table">
								<thead>
									<tr>
										<th>Date</th>
										<th>Entry</th>
										<th>Name</th>
										<th>Action</th>
									</tr>
								</thead>
								<tbody>
									{#each dashboard.moderation.heldNames as row (`${row.date}-${row.entry}`)}
										<tr>
											<td class="label-col mono">{row.date}</td>
											<td class="mono" title={row.entry}>{row.entry.slice(0, 8)}</td>
											<td>{row.name ?? 'Anonymous'}</td>
											<td>{@render modActions(row.date, row.entry)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>

				<div>
					<h3>Name reports ({dashboard.moderation.reports.length})</h3>
					{#if dashboard.moderation.reports.length === 0}
						<p class="muted small">No open reports.</p>
					{:else}
						<div class="table-scroll">
							<table class="bi-table">
								<thead>
									<tr>
										<th>Date</th>
										<th>Entry</th>
										<th>Name</th>
										<th>State</th>
										<th>Reports</th>
										<th>Action</th>
									</tr>
								</thead>
								<tbody>
									{#each dashboard.moderation.reports as row (`${row.date}-${row.entry}`)}
										<tr>
											<td class="label-col mono">{row.date}</td>
											<td class="mono" title={row.entry}>{row.entry.slice(0, 8)}</td>
											<td>{row.name ?? 'Unknown'}</td>
											<td class="muted">{row.nameState ?? 'n/a'}</td>
											<td>{row.reportCount}</td>
											<td>{@render modActions(row.date, row.entry)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>

				<div>
					<h3>Flagged and banned devices ({dashboard.moderation.flaggedDevices.length})</h3>
					{#if dashboard.moderation.flaggedDevices.length === 0}
						<p class="muted small">No flagged or banned devices.</p>
					{:else}
						<div class="table-scroll">
							<table class="bi-table">
								<thead>
									<tr>
										<th>Device</th>
										<th>Flags</th>
										<th>Banned</th>
										<th>Note</th>
									</tr>
								</thead>
								<tbody>
									{#each dashboard.moderation.flaggedDevices as row (row.deviceShort)}
										<tr>
											<td class="label-col mono">{row.deviceShort}</td>
											<td>{row.flags}</td>
											<td class="muted">{row.bannedAt ? shortStamp(row.bannedAt) : 'No'}</td>
											<td class="muted">{row.note ?? ''}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>
			</div>
		</section>
	{/if}
</main>

{#snippet modActions(date: string, entry: string)}
	<div class="mod-actions">
		<form method="POST" action="?/approveName" use:enhance>
			<input type="hidden" name="date" value={date} />
			<input type="hidden" name="entry" value={entry} />
			<button type="submit" class="secondary mod-btn" title="Name is fine: clear its reports and show it">Approve</button>
		</form>
		<form method="POST" action="?/banName" use:enhance>
			<input type="hidden" name="date" value={date} />
			<input type="hidden" name="entry" value={entry} />
			<button type="submit" class="secondary mod-btn ban" title="Hide this name, clear its reports, and add it to the name blocklist">Ban &amp; filter</button>
		</form>
	</div>
{/snippet}

<style>
	.admin-shell {
		width: min(100%, 84rem);
		margin-inline: auto;
		padding: var(--space-6) var(--space-4) var(--space-16);
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	.gate {
		width: min(100%, 30rem);
		margin: var(--space-12) auto;
		padding: var(--space-6);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.gate h1 { font-size: var(--text-2xl); }

	.login-form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.cmd {
		margin: 0;
		padding: var(--space-3);
		background: var(--background);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		font-size: var(--text-sm);
		overflow-x: auto;
	}

	.top-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-4);
		padding-bottom: var(--space-4);
		border-bottom: 1px solid var(--border);
	}

	.top-bar h1 {
		font-size: var(--text-2xl);
		margin-top: var(--space-1);
	}

	.top-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}

	.stamp {
		font-size: var(--text-xs);
		color: var(--muted);
	}

	.ledger-strip {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--surface);
		overflow: hidden;
	}

	.ledger-cell {
		padding: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		border-right: 1px solid color-mix(in oklch, var(--border) 60%, transparent);
		border-bottom: 1px solid color-mix(in oklch, var(--border) 60%, transparent);
	}

	.metric {
		font-size: var(--text-2xl);
		line-height: 1.1;
		font-weight: 750;
		letter-spacing: -0.03em;
	}

	.metric.accent { color: var(--accent); }
	.metric.alert { color: var(--error); }

	.sub {
		font-size: var(--text-xs);
		color: var(--muted);
	}

	.inner-strip { border-radius: var(--radius); }
	.heat { background: color-mix(in oklch, var(--accent) var(--heat, 0%), transparent); text-align: center; font-variant-numeric: tabular-nums; }

	.panel-grid {
		display: grid;
		gap: var(--space-6);
	}

	.two-col {
		grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
	}

	.activity-grid {
		grid-template-columns: minmax(0, 1.55fr) minmax(18rem, 1fr);
	}

	@media (max-width: 56rem) {
		.activity-grid { grid-template-columns: 1fr; }
	}

	.panel {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: var(--space-5);
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		min-width: 0;
	}

	.panel-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
	}

	.panel-head h2 { font-size: var(--text-lg); }

	.small { font-size: var(--text-xs); }
	.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: var(--text-xs); }

	.bi-table th, .bi-table td {
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-xs);
	}

	.bi-table .label-col {
		text-align: left;
		white-space: normal;
	}

	.label-col .kind-tag { margin-left: var(--space-2); }

	.item-name { font-weight: 650; color: var(--text); }

	.kind-tag {
		font-size: 0.6875rem;
		padding: 0.1rem 0.4rem;
		border-radius: var(--radius);
		background: var(--surface-raised);
		color: var(--muted);
	}

	.zero-row .item-name { color: var(--muted); font-weight: 500; }

	.bar-cell { min-width: 6.5rem; }

	.bar-wrap {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		height: 1.25rem;
		padding-inline: var(--space-2);
		border-radius: var(--radius);
		background: color-mix(in oklch, var(--background) 65%, transparent);
		overflow: hidden;
	}

	.bar-fill {
		position: absolute;
		inset-block: 0;
		left: 0;
		opacity: 0.28;
		pointer-events: none;
	}

	.accent-bg { background: var(--accent); }
	.focus-bg { background: var(--focus); }
	.bar-val { position: relative; z-index: 1; font-weight: 650; }

	.category-strip {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(8.25rem, 1fr));
		gap: var(--space-2);
	}

	.cat-pill {
		min-height: 0;
		padding: var(--space-2) var(--space-3);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.15rem;
		background: var(--background);
		border: 1px solid var(--border);
		font-family: inherit;
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0;
		text-align: left;
	}

	.cat-pill strong { font-size: var(--text-lg); font-weight: 750; }
	.cat-pill small { color: var(--muted); font-size: 0.7rem; }
	.cat-pill.active {
		border-color: var(--accent);
		background: color-mix(in oklch, var(--accent) 12%, var(--background));
	}

	.filter-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.segmented {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: hidden;
	}

	.segmented button {
		min-height: 2.25rem;
		border: 0;
		border-right: 1px solid var(--border);
		border-radius: 0;
		background: var(--background);
		font-size: var(--text-xs);
		padding: var(--space-1) var(--space-3);
	}

	.segmented button:last-child { border-right: 0; }
	.segmented button.active {
		background: var(--surface-raised);
		color: var(--accent);
	}

	.search-input {
		min-height: 2.25rem;
		width: min(100%, 18rem);
		font-size: var(--text-sm);
	}

	.catalog-scroll {
		max-height: 26rem;
		overflow-y: auto;
	}

	.chart-readout {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-xs);
	}

	.legend-dot::before {
		content: '';
		display: inline-block;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 1px;
		margin-right: 0.35rem;
		vertical-align: middle;
	}

	.legend-dot.classic::before { background: var(--focus); }
	.legend-dot.daily::before { background: var(--success); }
	.legend-dot.unlock::before { background: var(--accent); }

	.chart-frame {
		background: var(--background);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: var(--space-3);
	}

	.trend-svg {
		width: 100%;
		height: auto;
		display: block;
	}

	.grid-line {
		stroke: color-mix(in oklch, var(--border) 50%, transparent);
		stroke-width: 1;
	}

	.hit-area { fill: transparent; cursor: pointer; }
	.bar-col.selected .hit-area { fill: color-mix(in oklch, var(--text) 6%, transparent); }
	.bar-classic { fill: var(--focus); opacity: 0.85; }
	.bar-daily { fill: var(--success); opacity: 0.9; }
	.bar-unlock { fill: var(--accent); }
	.axis-label { fill: var(--muted); font-size: 9px; font-family: ui-monospace, monospace; }

	.mod-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(26rem, 1fr));
		gap: var(--space-5);
	}

	.mod-grid .label-col { white-space: nowrap; }

	.mod-actions {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.mod-btn {
		min-height: 2rem;
		padding: var(--space-1) var(--space-3);
		font-size: var(--text-xs);
		white-space: nowrap;
	}

	.mod-btn.ban {
		color: var(--error);
		border-color: color-mix(in oklch, var(--error) 45%, var(--border));
	}

	.mod-btn.ban:hover:not(:disabled) {
		background: color-mix(in oklch, var(--error) 12%, var(--background));
		border-color: var(--error);
	}

	.mod-grid h3 {
		font-size: var(--text-sm);
		margin-bottom: var(--space-2);
	}
</style>
