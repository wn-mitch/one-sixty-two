<script lang="ts">
	import Card from '../cards/Card.svelte';
	import { createCardViewModel, type CardViewModel } from '../cards/view-model.ts';
	import { loadChunk } from '../game/data.ts';
	import type { ScoutingReport } from '../game/scouting.ts';
	import type { Manifest, Profile, Slot } from '../game/types.ts';
	import type { MediaManifest } from '../media/types.ts';
	import type { WarRankings } from '../rankings/types.ts';

	/**
	 * Card-backed scouting callouts: your best find (full color, tappable to inspect),
	 * biggest value left on the table (grayed-out card), and any extra-pack blunder (grayed-out card).
	 */
	let {
		scouting,
		manifest,
		profiles,
		cardViews,
		media,
		rankings,
		selectedSeasonId,
		reviewId,
		onInspect
	}: {
		scouting: ScoutingReport | null;
		manifest: Manifest;
		profiles: Profile[];
		cardViews: ReadonlyMap<string, CardViewModel>;
		media: MediaManifest | null;
		rankings: WarRankings | null;
		selectedSeasonId: string | null;
		reviewId: string;
		onInspect: (seasonId: string, trigger: HTMLButtonElement) => void;
	} = $props();

	let missedProfiles = $state.raw<Map<string, Profile>>(new Map());
	const draftedById = $derived(new Map(profiles.map(p => [p.seasonId, p])));
	const noCardDetails = () => {};

	const neededMissedIds = $derived.by(() => {
		if (!scouting) return [] as { seasonId: string; slot: Slot }[];
		const list: { seasonId: string; slot: Slot }[] = [];
		if (scouting.biggestMiss && !draftedById.has(scouting.biggestMiss.bestSeasonId)) {
			list.push({ seasonId: scouting.biggestMiss.bestSeasonId, slot: scouting.biggestMiss.slot });
		}
		if (scouting.extraPackBlunder && !draftedById.has(scouting.extraPackBlunder.passedSeasonId)) {
			if (!list.some(item => item.seasonId === scouting.extraPackBlunder!.passedSeasonId)) {
				list.push({ seasonId: scouting.extraPackBlunder.passedSeasonId, slot: scouting.extraPackBlunder.slot });
			}
		}
		return list;
	});

	$effect(() => {
		const ids = neededMissedIds;
		if (!ids.length) return;
		let active = true;
		const chunks = new Map<string, { franchiseId: string; decade: number }>();
		for (const { seasonId } of ids) {
			const candidate = manifest.candidates.find(c => c.seasonId === seasonId);
			if (candidate) chunks.set(`${candidate.franchiseId}-${candidate.decade}`, { franchiseId: candidate.franchiseId, decade: candidate.decade });
		}
		void Promise.all([...chunks.values()].map(roll => loadChunk(manifest, roll).catch(() => [] as Profile[])))
			.then(results => {
				if (!active) return;
				const next = new Map<string, Profile>();
				for (const list of results) {
					for (const profile of list) next.set(profile.seasonId, profile);
				}
				missedProfiles = next;
			});
		return () => { active = false; };
	});

	function viewFor(seasonId: string, slot: Slot): CardViewModel | null {
		const existing = cardViews.get(seasonId);
		if (existing) return existing;
		const profile = draftedById.get(seasonId) ?? missedProfiles.get(seasonId);
		if (!profile) return null;
		return createCardViewModel({
			profile,
			slot,
			manifest,
			media,
			mediaStatus: media ? 'ready' : 'loading',
			rankings
		});
	}

	function labelFor(seasonId: string): string {
		const profile = draftedById.get(seasonId) ?? missedProfiles.get(seasonId);
		return profile ? `${profile.year} ${profile.displayName}` : seasonId.split(':')[0];
	}

	const bestFindView = $derived(scouting?.bestFind ? viewFor(scouting.bestFind.seasonId, scouting.bestFind.slot) : null);
	const missView = $derived(scouting?.biggestMiss ? viewFor(scouting.biggestMiss.bestSeasonId, scouting.biggestMiss.slot) : null);
	const blunderView = $derived(scouting?.extraPackBlunder ? viewFor(scouting.extraPackBlunder.passedSeasonId, scouting.extraPackBlunder.slot) : null);
	const hasAny = $derived(!!(scouting && (scouting.bestFind || scouting.biggestMiss || scouting.extraPackBlunder)));
</script>

{#if scouting && hasAny}
	<section class="scouting-callouts" aria-labelledby="scouting-callouts-heading">
		<header class="scouting-head">
			<h3 id="scouting-callouts-heading">Scouting notes</h3>
			<span class="scouting-pill">{scouting.phrase} · {scouting.efficiency}% of pack value</span>
		</header>
		<div class="callout-grid">
			{#if scouting.bestFind && bestFindView}
				<article class="callout find">
					<button
						type="button"
						class="card-trigger"
						aria-label={`Inspect best find: ${labelFor(scouting.bestFind.seasonId)}`}
						aria-expanded={selectedSeasonId === scouting.bestFind.seasonId}
						aria-controls={reviewId}
						onclick={event => onInspect(scouting.bestFind!.seasonId, event.currentTarget)}
					>
						<span class="card-slot" aria-hidden="true">
							<Card s={bestFindView} face="front" interactive={false} onDetails={noCardDetails} />
						</span>
					</button>
					<div class="callout-copy">
						<span class="kicker find">{scouting.bestFind.edge >= 4 ? 'Best find' : 'Best pick'} · Pick #{scouting.bestFind.pickNumber}</span>
						<h4>{labelFor(scouting.bestFind.seasonId)}</h4>
						{#if scouting.bestFind.edge >= 4}
							<p class="delta pos">+{scouting.bestFind.edge} runs over the obvious WAR pick</p>
						{:else if scouting.bestFind.margin > 0}
							<p class="delta pos">+{scouting.bestFind.margin} runs clear of the next-best option</p>
						{:else}
							<p class="delta pos">+{scouting.bestFind.valueRuns} runs above replacement · Top pack value</p>
						{/if}
						<p class="sub">Slot: {scouting.bestFind.slot}. Tap card to inspect.</p>
					</div>
				</article>
			{/if}

			{#if scouting.biggestMiss && missView}
				<article class="callout miss">
					<div class="card-slot grayed" aria-hidden="true">
						<Card s={missView} face="front" interactive={false} onDetails={noCardDetails} />
					</div>
					<div class="callout-copy">
						<span class="kicker miss">Left on the table · Pick #{scouting.biggestMiss.pickNumber}</span>
						<h4>{labelFor(scouting.biggestMiss.bestSeasonId)}</h4>
						<p class="delta neg">−{scouting.biggestMiss.left} runs left vs. {labelFor(scouting.biggestMiss.takenSeasonId)}</p>
						<p class="sub">Was sitting in your {scouting.biggestMiss.slot} pack.</p>
					</div>
				</article>
			{/if}

			{#if scouting.extraPackBlunder && blunderView}
				<article class="callout blunder">
					<div class="card-slot grayed" aria-hidden="true">
						<Card s={blunderView} face="front" interactive={false} onDetails={noCardDetails} />
					</div>
					<div class="callout-copy">
						<span class="kicker blunder">Extra pack blunder · Pick #{scouting.extraPackBlunder.pickNumber}</span>
						<h4>{labelFor(scouting.extraPackBlunder.passedSeasonId)}</h4>
						<p class="delta neg">−{scouting.extraPackBlunder.cost} runs passed after spending an extra pack</p>
						<p class="sub">Took {labelFor(scouting.extraPackBlunder.takenSeasonId)} instead of the original pack’s best {scouting.extraPackBlunder.slot}.</p>
					</div>
				</article>
			{/if}
		</div>
	</section>
{/if}

<style>
	.scouting-callouts {
		display: grid;
		gap: var(--space-3);
		min-width: 0;
	}
	.scouting-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.scouting-head h3 { margin: 0; font-size: var(--text-xl); }
	.scouting-pill {
		padding: 3px 9px;
		border: 1px solid var(--border);
		border-radius: 99px;
		background: var(--surface);
		color: var(--muted);
		font-size: var(--text-xs);
		font-weight: 700;
	}
	.callout-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(17.5rem, 1fr));
		gap: var(--space-3);
	}
	.callout {
		display: grid;
		grid-template-columns: 5.5rem minmax(0, 1fr);
		gap: var(--space-3);
		align-items: center;
		padding: var(--space-3);
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
	}
	.callout.find { border-color: color-mix(in oklch, var(--accent) 35%, var(--border)); }
	.callout.blunder { border-color: color-mix(in oklch, var(--error) 40%, var(--border)); }
	.card-trigger {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: none;
		text-align: left;
		cursor: pointer;
	}
	.card-trigger:hover { background: none; }
	.card-slot {
		display: block;
		width: 100%;
		border-radius: 6px;
		overflow: hidden;
	}
	.card-slot.grayed {
		filter: grayscale(0.88) saturate(0.35);
		opacity: 0.62;
		outline: 1px dashed var(--border);
		outline-offset: 2px;
	}
	.callout-copy { display: grid; gap: 4px; min-width: 0; }
	.kicker {
		font-size: 11px;
		font-weight: 800;
		letter-spacing: .06em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.kicker.find { color: var(--accent); }
	.kicker.blunder { color: var(--error); }
	.callout-copy h4 { margin: 0; font-size: var(--text-base); font-weight: 800; line-height: 1.2; }
	.delta { margin: 0; font-size: var(--text-xs); font-weight: 700; font-variant-numeric: tabular-nums; }
	.delta.pos { color: var(--success); }
	.delta.neg { color: var(--error); }
	.sub { margin: 0; font-size: var(--text-xs); color: var(--muted); line-height: 1.35; }
</style>
