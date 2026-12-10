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
											<td>
												<div class="mod-actions">
													<form method="POST" action="?/approveName" use:enhance>
														<input type="hidden" name="date" value={row.date} />
														<input type="hidden" name="entry" value={row.entry} />
														<button type="submit" class="secondary mod-btn" title="Name is fine: clear its reports and show it">Approve</button>
													</form>
													<form method="POST" action="?/banName" use:enhance>
														<input type="hidden" name="date" value={row.date} />
														<input type="hidden" name="entry" value={row.entry} />
														<button type="submit" class="secondary mod-btn ban" title="Hide this name, clear its reports, and add it to the name blocklist">Ban &amp; filter</button>
													</form>
												</div>
											</td>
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
											<td>
												<div class="mod-actions">
													<form method="POST" action="?/approveName" use:enhance>
														<input type="hidden" name="date" value={row.date} />
														<input type="hidden" name="entry" value={row.entry} />
														<button type="submit" class="secondary mod-btn" title="Name is fine: clear its reports and show it">Approve</button>
													</form>
													<form method="POST" action="?/banName" use:enhance>
														<input type="hidden" name="date" value={row.date} />
														<input type="hidden" name="entry" value={row.entry} />
														<button type="submit" class="secondary mod-btn ban" title="Hide this name, clear its reports, and add it to the name blocklist">Ban &amp; filter</button>
													</form>
												</div>
											</td>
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
