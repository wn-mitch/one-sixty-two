<script lang="ts">
	import Card from '../../cards/Card.svelte';
	import type { CardViewModel } from '../../cards/view-model.ts';
	import { CARD_ERAS, type CardEra } from '../../cards/era.ts';
	import { appearanceFor, COLORWAYS, finishName, itemsForTier, type CustomTier } from '../../cosmetics/catalogue.ts';
	import { equipCosmetic, equipRandom, readShop, resetEra, unlockAndEquip, type ShopSnapshot } from '../../cosmetics/ledger.ts';
	import { appearanceOf, choiceName, DECK, draftChoice, draftStatus, drawFinish, initialDraft, poolItems, tierLabel, wornChoice, type FactoryDraft } from '../../cosmetics/factory.ts';
	import { shopState } from '../../cosmetics/store.svelte.ts';
	import { deviceDb } from '../../storage/db.ts';
	import { toasts } from '../../toast.svelte.ts';
	import FinishChoice from '../FinishChoice.svelte';
	import FinishSample from '../FinishSample.svelte';
	import TokenAmount from '../TokenAmount.svelte';
	import { ERA_FOIL } from '../../cards/surface/foil-plates.ts';
	import { ERA_HOLO } from '../../cards/surface/holo-films.ts';

	/** One era's finish editor: the card as it is now beside the draft, and one tray of choices. */
	let { tier, era, snapshot, card, spread = [], busy = $bindable(false), onBack }: {
		tier: CustomTier;
		era: CardEra;
		snapshot: ShopSnapshot;
		card: CardViewModel | undefined;
		/** More of the era's cards in this tier, to show how a random finish lands across them. */
		spread?: readonly CardViewModel[];
		busy?: boolean;
		/** Handles a plain click on the All eras link, e.g. to return through history. */
		onBack: (event: MouseEvent) => void;
	} = $props();
	const uid = $props.id();
	const noDetails = () => {};

	let tab = $state<'pattern' | 'colorway'>('pattern');
	let draft = $state<FactoryDraft>({ itemId: DECK, colorway: null });
	// Reset the draft when the era, tier or its saved choice changes, not on every shop refresh.
	const savedKey = $derived(JSON.stringify([tier, era, snapshot.eras[tier]?.[era] ?? null]));
	$effect.pre(() => {
		void savedKey;
		draft = initialDraft(snapshot, tier, era);
	});
	$effect.pre(() => { if (tier !== 'gem') tab = 'pattern'; });

	const usingDeck = $derived(draft.itemId === DECK);
	const now = $derived(wornChoice(snapshot, tier, era));
	const next = $derived(draftChoice(snapshot, tier, draft));
	const status = $derived(draftStatus(snapshot, tier, era, draft));
	const owns = (id: string) => snapshot.owned.includes(id);
	const deck = $derived(snapshot.equipped[tier]);
	const items = $derived(itemsForTier(tier));
	const label = $derived(`${era} ${tierLabel(tier)}`);

	// The preview card's own draw, so the New face shows what this card would wear from a random pool.
	const cardKey = $derived(card ? card.seasonId ?? card.full : era);
	const ownedItems = $derived(poolItems(snapshot.owned, tier, 'all'));
	const picking = $derived(Array.isArray(draft.pool));
	const picked = $derived(Array.isArray(draft.pool) ? draft.pool : []);
	// Owned finishes lead the gallery, so a random draw and its selection read at a glance.
	const yours = $derived(items.filter(item => owns(item.id)));
	const shop = $derived(items.filter(item => !owns(item.id)));
	const yourColorways = $derived(COLORWAYS.filter(option => owns(`colorway:${option.id}`)));
	const shopColorways = $derived(COLORWAYS.filter(option => !owns(`colorway:${option.id}`)));
	const keyOf = (value: CardViewModel) => value.seasonId ?? value.full;
	/** The finish a card draws from the draft's pool, named, since a thumbnail shows only its edge. */
	function drawnName(value: CardViewModel): string {
		const id = next.pool ? drawFinish(poolItems(snapshot.owned, tier, next.pool), keyOf(value)) : null;
		const item = id ? items.find(entry => entry.id === id) : null;
		return item ? finishName(item) : 'Era original';
	}

	function choosePattern(itemId: string | null): void {
		draft = { itemId, colorway: usingDeck ? null : draft.colorway };
	}
	function chooseRandom(pool: 'all' | string[]): void {
		// A selection is ticked in the pattern gallery, so it opens there.
		if (Array.isArray(pool)) tab = 'pattern';
		draft = { itemId: null, colorway: usingDeck ? null : draft.colorway, pool };
	}
	/** While picking a selection, an owned tile toggles in and out of the draw; at least one stays. */
	function togglePick(itemId: string): void {
		const pool = picked.includes(itemId) ? picked.filter(id => id !== itemId) : [...picked, itemId];
		if (pool.length) chooseRandom(pool);
	}
	function chooseColorway(colorway: string | null): void {
		draft = { itemId: next.itemId, colorway };
	}

	async function commit(): Promise<void> {
		if (busy || status.unchanged || status.short) return;
		busy = true;
		try {
			const { db } = await deviceDb();
			if (usingDeck) await resetEra(db, tier, era);
			else if (draft.pool && status.needed.length) { await unlockAndEquip(db, { tier, era }, null, draft.colorway); await equipRandom(db, { tier, era }, draft.pool, draft.colorway); }
			else if (draft.pool) await equipRandom(db, { tier, era }, draft.pool, draft.colorway);
			else if (status.needed.length) await unlockAndEquip(db, { tier, era }, draft.itemId as string | null, draft.colorway);
			else await equipCosmetic(db, { tier, era }, draft.itemId as string | null, draft.colorway);
			shopState.snapshot = await readShop(db);
			toasts.show(usingDeck ? `${label} cards follow your deck finish again.` : `Applied to your ${label} cards.`, { id: 'factory' });
		} catch (caught) {
			toasts.show(caught instanceof Error ? caught.message : 'The finish was not saved. Please retry.', { id: 'factory', tone: 'error' });
		} finally { busy = false; }
	}
</script>

{#snippet face(heading: string, appearance: ReturnType<typeof appearanceOf>, name: string, live: boolean)}
	<figure class="face" class:live>
		<figcaption><span class="face-label">{heading}</span><span class="face-name">{name}</span></figcaption>
		<!-- The draft's resolved material, era defaults included, for tests and tools that inspect the preview. -->
		<div class:preview={live} data-card={era} data-finish={tier} data-plate={appearance.plate ?? ERA_FOIL[era]}
			data-film={tier === 'gem' ? appearance.film ?? ERA_HOLO[era] : undefined} data-palette={tier === 'gem' ? appearance.palette : undefined}>
			{#if card}<Card s={card} {appearance} onDetails={noDetails} />
			{:else}<FinishSample {tier} {era} {appearance} />{/if}
		</div>
	</figure>
{/snippet}

{#snippet finishTile(item: (typeof items)[number])}
	<li><FinishChoice compact showCost={false} name={finishName(item)} {tier} {era}
		appearance={appearanceFor(item.id, tier === 'gem' ? next.colorway : null)} finishId={item.id}
		selected={picking ? picked.includes(item.id) : draft.itemId === item.id} cost={item.cost}
		status={picking ? (picked.includes(item.id) ? 'In draw' : owns(item.id) ? 'Owned' : null) : owns(item.id) ? 'Owned' : null}
		disabled={busy || (picking && !owns(item.id))} onChoose={() => picking ? togglePick(item.id) : choosePattern(item.id)} /></li>
{/snippet}
{#snippet colorwayTile(option: (typeof COLORWAYS)[number])}
	<li><FinishChoice compact showCost={false} name={finishName(option)} {tier} {era}
		appearance={appearanceFor(next.itemId, option.id)} finishId={`colorway:${option.id}`}
		selected={next.colorway === option.id} status={owns(`colorway:${option.id}`) ? 'Owned' : null}
		disabled={busy} onChoose={() => chooseColorway(option.id)} /></li>
{/snippet}
{#snippet source(name: string, note: string, selected: boolean, disabled: boolean, choose: () => void)}
	<button type="button" class="source" aria-pressed={selected} {disabled} onclick={choose}><b>{name}</b><span>{note}</span></button>
{/snippet}

<section class="editor" aria-labelledby="{uid}-heading">
	<header class="editor-head">
		<a class="back" href="/factory" onclick={onBack}>← All eras</a>
		<h2 id="{uid}-heading">{label}</h2>
		<!-- Hop between eras in place; the tier filter above switches tier. -->
		<nav class="era-chips" aria-label="Era">
			{#each CARD_ERAS as option (option)}
				<a href="/factory?era={option}" data-sveltekit-replacestate data-sveltekit-noscroll aria-current={option === era ? 'page' : undefined}
					class:custom={!!snapshot.eras[tier]?.[option]}>{option}</a>
			{/each}
		</nav>
	</header>
	<div class="bench">
		<!-- One card until there is something new to compare it with. -->
		<div class="faces" class:single={status.unchanged}>
			{#if !status.unchanged}{@render face('Now', appearanceOf(tier, now, snapshot.owned, cardKey), choiceName(now), false)}{/if}
			{@render face(status.unchanged ? 'Applied' : 'New', appearanceOf(tier, next, snapshot.owned, cardKey), usingDeck ? `Deck default · ${choiceName(next)}` : choiceName(next), true)}
		</div>
		{#if next.pool && spread.length}
			<figure class="spread">
				<figcaption>How Random spreads across {era} cards</figcaption>
				<ul>
					{#each spread as other (keyOf(other))}
						<li><Card s={other} thumbnail interactive={false} appearance={appearanceOf(tier, next, snapshot.owned, keyOf(other))} onDetails={noDetails} /><span>{drawnName(other)}</span></li>
					{/each}
				</ul>
			</figure>
		{/if}
		<fieldset class="sources" disabled={busy}>
			<legend>Source</legend>
			<div class="source-row">
				{@render source('Deck default', deck ? choiceName({ itemId: deck.itemId, colorway: deck.colorway }) : 'Era original', usingDeck, busy, () => draft = { itemId: DECK, colorway: null })}
				{@render source('Era original', 'The era’s own finish', !usingDeck && draft.itemId === null && !draft.pool, busy, () => choosePattern(null))}
				{@render source('Random', ownedItems.length ? `Any of ${ownedItems.length} owned` : 'Own a finish first', draft.pool === 'all', busy || ownedItems.length === 0, () => chooseRandom('all'))}
				{@render source('Random from selection', picking ? `${picked.length} ticked in Yours` : ownedItems.length < 2 ? 'Own two finishes first' : 'Tick owned finishes', picking, busy || ownedItems.length < 2, () => chooseRandom(picked.length ? picked : ownedItems))}
			</div>
		</fieldset>
		<div class="commit">
			{#if status.unchanged}
				<p class="applied" role="status"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="m5 10 3 3 7-7" /></svg>Applied to {era} cards</p>
			{:else}
				<button class="primary" type="button" disabled={busy || status.short} onclick={() => void commit()}>
					{#if usingDeck}Use deck default{:else if status.needed.length}Unlock &amp; apply · <TokenAmount amount={status.needed.length} />{:else}Apply to {era} cards{/if}
				</button>
			{/if}
			{#if status.short}<p class="muted">You have {snapshot.balance}. Finish a season to earn a token. <a href="/">Play</a></p>{/if}
		</div>
	</div>

	<div class="tray">
		{#if tier === 'gem'}
			<div class="tabs" role="tablist" aria-label="Finish part">
				<button type="button" role="tab" id="{uid}-tab-pattern" aria-controls="{uid}-panel" aria-selected={tab === 'pattern'} onclick={() => tab = 'pattern'}>Pattern <span class="tab-value">{next.pool ? choiceName({ ...next, colorway: null }) : next.itemId ? choiceName({ itemId: next.itemId, colorway: null }) : 'Era original'}</span></button>
				<button type="button" role="tab" id="{uid}-tab-colorway" aria-controls="{uid}-panel" aria-selected={tab === 'colorway'} onclick={() => tab = 'colorway'}>Colorway <span class="tab-value">{next.colorway ? finishName({ name: next.colorway }) : 'Film original'}</span></button>
			</div>
		{/if}
		<div id="{uid}-panel" role={tier === 'gem' ? 'tabpanel' : undefined} aria-labelledby={tier === 'gem' ? `${uid}-tab-${tab}` : undefined}>
			{#if tab === 'pattern'}
				<fieldset disabled={busy}>
					<legend>{picking ? 'Yours · tap to put in or take out of the draw' : 'Yours'}</legend>
					{#if yours.length}<ul class="choices">{#each yours as item (item.id)}{@render finishTile(item)}{/each}</ul>
					{:else}<p class="empty muted">You don’t own a {tier === 'gem' ? 'holo pattern' : 'foil finish'} yet. Unlock one below.</p>{/if}
				</fieldset>
				{#if shop.length}
					<fieldset disabled={busy} class="more">
						<legend>More in the Shop</legend>
						<ul class="choices">{#each shop as item (item.id)}{@render finishTile(item)}{/each}</ul>
					</fieldset>
				{/if}
			{:else}
				<fieldset disabled={busy}>
					<legend>Yours</legend>
					<ul class="choices">
						<li><FinishChoice compact showCost={false} name="Film original" {tier} {era}
							appearance={appearanceFor(next.itemId)}
							selected={next.colorway === null} status="Free" disabled={busy}
							onChoose={() => chooseColorway(null)} /></li>
						{#each yourColorways as option (option.id)}{@render colorwayTile(option)}{/each}
					</ul>
				</fieldset>
				{#if shopColorways.length}
					<fieldset disabled={busy} class="more">
						<legend>More in the Shop</legend>
						<ul class="choices">{#each shopColorways as option (option.id)}{@render colorwayTile(option)}{/each}</ul>
					</fieldset>
				{/if}
			{/if}
		</div>
		<p class="tray-note muted">Each new pattern or colorway costs 1 token; owned ones are free to reuse. Random gives each card one of your owned finishes, the same one every time.</p>
	</div>
</section>

<style>
	.editor { display: grid; gap: var(--space-5); min-width: 0; }
	.editor-head { display: grid; gap: var(--space-2); justify-items: start; }
	.era-chips { display: flex; flex-wrap: wrap; gap: var(--space-1); }
	.era-chips a { display: inline-flex; align-items: center; gap: 4px; min-height: 2.25rem; padding: 0 var(--space-3); border: 1px solid var(--border); border-radius: 999px; color: var(--muted); font: 600 var(--text-sm)/1 system-ui, sans-serif; text-decoration: none; }
	.era-chips a:hover { color: var(--text); border-color: var(--muted); }
	.era-chips a[aria-current='page'] { border-color: var(--accent); color: var(--text); background: var(--surface); }
	/* A dot marks eras with their own finish for this tier. */
	.era-chips a.custom::after { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
	.back { display: inline-flex; align-items: center; min-height: 2.75rem; color: var(--muted); font-weight: 650; text-decoration: none; }
	.back:hover { color: var(--text); }
	h2 { font-size: var(--text-xl); }
	.bench { display: grid; gap: var(--space-4); }
	.faces { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); max-width: 34rem; }
	.faces.single { grid-template-columns: minmax(0, 17rem); }
	.spread { display: grid; gap: var(--space-2); margin: 0; max-width: 34rem; }
	.spread figcaption { color: var(--muted); font-size: var(--text-xs); font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
	.spread li { display: grid; gap: 4px; min-width: 0; }
	.spread li span { color: var(--muted); font: 500 var(--text-xs)/1.2 system-ui, sans-serif; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.spread ul { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
	.applied { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 2.75rem; margin: 0; color: var(--accent); font-weight: 650; }
	.applied svg { width: 1.25rem; height: 1.25rem; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	.more { margin-top: var(--space-4); }
	.more legend { color: var(--muted); }
	.empty { margin: 0; font-size: var(--text-sm); }
	.face { display: grid; gap: var(--space-2); margin: 0; min-width: 0; }
	.face:not(.live) { opacity: .82; }
	figcaption { display: grid; gap: 2px; min-width: 0; }
	.face-label { color: var(--muted); font-size: var(--text-xs); font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
	.live .face-label { color: var(--accent); }
	.face-name { font: 600 var(--text-sm)/1.3 system-ui, sans-serif; overflow-wrap: anywhere; }
	.commit { display: grid; gap: var(--space-2); justify-items: start; }
	.commit p { margin: 0; font-size: var(--text-sm); }
	.primary { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); }
	.tray { display: grid; gap: var(--space-3); min-width: 0; }
	.tabs { display: flex; flex-wrap: wrap; gap: var(--space-1); border-bottom: 1px solid var(--border); }
	[role='tab'] { display: grid; gap: 2px; justify-items: start; min-height: 2.75rem; padding: var(--space-2) var(--space-3); border: 0; border-bottom: 2px solid transparent; border-radius: 0; background: transparent; color: var(--muted); text-align: left; }
	[role='tab'][aria-selected='true'] { border-bottom-color: var(--accent); color: var(--text); }
	.tab-value { font: 400 var(--text-xs)/1.2 system-ui, sans-serif; color: var(--muted); }
	fieldset { min-width: 0; border: 0; padding: 0; margin: 0; }
	.sources { max-width: 34rem; }
	.source-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); }
	.source { display: grid; gap: 2px; justify-items: start; min-height: 2.75rem; padding: var(--space-2) var(--space-3); text-align: left; background: transparent; }
	.source b { font: 650 var(--text-sm)/1.3 system-ui, sans-serif; }
	.source span { color: var(--muted); font: 400 var(--text-xs)/1.3 system-ui, sans-serif; overflow-wrap: anywhere; }
	.source[aria-pressed='true'] { border-color: var(--accent); background: var(--surface); }
	.source:disabled { opacity: .5; }
	legend { margin-bottom: var(--space-2); font-size: var(--text-sm); font-weight: 650; }
	.choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(4.5rem, 1fr)); gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
	.tray-note { margin: 0; font-size: var(--text-xs); }
	@media (min-width: 40rem) { .spread ul { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
	@media (min-width: 40rem) { .choices { grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); } }
	@media (min-width: 90rem) { .choices { grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr)); } }
	@media (min-width: 64rem) {
		.editor { grid-template-columns: minmax(22rem, 34rem) minmax(0, 1fr); grid-template-areas: 'head head' 'bench tray'; align-items: start; column-gap: var(--space-6); }
		.editor-head { grid-area: head; }
		.bench { grid-area: bench; position: sticky; top: var(--space-6); }
		.tray { grid-area: tray; }
	}
</style>
