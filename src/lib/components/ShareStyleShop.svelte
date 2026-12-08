<script lang="ts">
	import TokenAmount from './TokenAmount.svelte';
	import { COSMETICS, costOf, finishName, SHARE_STYLE_COSTS } from '../cosmetics/catalogue.ts';
	import { dailyDate } from '../game/daily.ts';
	import { honourBrag, honourKey, type MonthlyHonour } from '../game/monthly.ts';
	import { syncBoardTeam } from '../game/standings.ts';
	import { readShop, setShareStyle, shareStyleUnlocks, type ShopSnapshot } from '../cosmetics/ledger.ts';
	import { shopState } from '../cosmetics/store.svelte.ts';
	import type { MediaManifest } from '../media/types.ts';
	import ShareArtwork from '../share/ShareArtwork.svelte';
	import { ERA_PREFIX, NAMEPLATE_FINISHES, nameplateLadder, resolveShareStyle, SHARE_ERAS, SHARE_TIERS, THEME_FRANCHISES, THEME_PREFIX, TIER_PREFIX, tierLadder, type NameplateFinish, type ShareStyleChoice } from '../share/style.ts';
	import type { ShareRenderModel } from '../share/types.ts';
	import { deviceDb } from '../storage/db.ts';
	import { toasts } from '../toast.svelte.ts';

	/**
	 * The Shop's share image category: era looks, their finish, a team theme and the nameplate as tiles beside a
	 * live preview of the image they make, with an itemised total. The finish frames the standard image or dresses
	 * an era look: Standard print is free, and Silver, Gold and Gem are upgrades, each needing the one below. One button buys what the choice still needs and applies it.
	 * An honour earned on the monthly board is free to print.
	 */
	let { snapshot, model, media, honours = null }: {
		snapshot: ShopSnapshot | null;
		/** A sample season to draw the preview from; null while it loads or when it could not be built. */
		model: Omit<ShareRenderModel, 'style'> | null;
		media: MediaManifest | null;
		/** Finished months this device placed on the Ball Knower board; null while they load or when they could not. */
		honours?: MonthlyHonour[] | null;
	} = $props();
	const uid = $props.id();
	let theme = $state('');
	let nameplate = $state<NameplateFinish | ''>('');
	let era = $state('');
	let tier = $state('');
	let brag = $state('');
	let busy = $state(false);
	let synced = $state<string | null>(null);
	let previewWidth = $state(0);

	// Follows the saved style until the player changes a control.
	$effect.pre(() => {
		const saved = snapshot?.shareStyle;
		const key = JSON.stringify(saved ?? null);
		if (!saved || key === synced) return;
		synced = key;
		theme = saved.theme ?? '';
		nameplate = saved.nameplate ?? '';
		era = saved.era ?? '';
		tier = saved.tier ?? '';
		brag = saved.brag ?? '';
	});

	const choice = $derived<ShareStyleChoice>({
		theme: theme || null,
		nameplate: nameplate || null,
		era: era || null,
		tier: tier === `${TIER_PREFIX}base` && !era ? null : (tier || (era ? `${TIER_PREFIX}base` : null)),
		brag: brag || null
	});
	/** Every earned honour, newest first, keeping the saved one when the board cannot be reached. */
	const honourKeys = $derived([...new Set([...(honours ?? []).map(honourKey), snapshot?.shareStyle.brag].filter((key): key is string => !!honourBrag(key)))]
		.sort((a, b) => b.localeCompare(a)));
	const owned = $derived(new Set(snapshot?.owned ?? []));
	const needed = $derived(shareStyleUnlocks(choice).filter(id => !owned.has(id) && costOf(id) > 0));
	const cost = $derived(needed.reduce((sum, id) => sum + costOf(id), 0));
	const unchanged = $derived(JSON.stringify(choice) === JSON.stringify(snapshot?.shareStyle ?? null));
	const short = $derived(snapshot !== null && cost > snapshot.balance);
	const itemName = (id: string) => { const item = COSMETICS.find(entry => entry.id === id); return item ? finishName(item) : id; };
	/** The sample season in the chosen style; the nameplate shows the player's board name, or a stand-in before they have one. */
	const preview = $derived(model ? { ...model, style: resolveShareStyle(choice, snapshot?.tagName ?? 'Your name', media) ?? undefined } : null);

	async function apply(): Promise<void> {
		if (busy || unchanged || short) return;
		busy = true;
		const spent = cost;
		try {
			const { db } = await deviceDb();
			await setShareStyle(db, choice);
			void syncBoardTeam(db, choice.theme, location.origin);
			shopState.snapshot = await readShop(db);
			toasts.show(spent ? `Share style unlocked and applied to your next share images.` : 'Share style applied to your next share images.', { id: 'shop' });
		} catch (caught) {
			toasts.show(caught instanceof Error ? caught.message : 'The share style was not saved. Please retry.', { id: 'shop', tone: 'error' });
		} finally { busy = false; }
	}
</script>

{#snippet price(id: string, amount: number)}
	{#if amount === 0}<span class="state">Free</span>{:else if owned.has(id)}<span class="state">Owned</span>{:else}<span class="price"><TokenAmount {amount} /></span>{/if}
{/snippet}
<!-- A rung of a ladder shows what reaching it still costs, and which rungs below it that covers. -->
{#snippet rung(ladder: string[])}
	{@const missing = ladder.filter(id => !owned.has(id) && costOf(id) > 0)}
	{@const total = missing.reduce((sum, id) => sum + costOf(id), 0)}
	{#if !ladder.some(id => costOf(id) > 0)}<span class="state">Free</span>
	{:else if !total}<span class="state">Owned</span>
	{:else}<span class="rung"><span class="price"><TokenAmount amount={total} /></span>{#if missing.length > 1}<small>incl. {missing.slice(0, -1).map(id => itemName(id).replace(/ nameplate$/i, '')).join(', ')}</small>{/if}</span>{/if}
{/snippet}

<div class="share-shop">
	<section class="options" aria-labelledby={`${uid}-heading`}>
		<h2 id={`${uid}-heading`} class="sr-only">Share images</h2>

		<fieldset disabled={!snapshot}>
			<legend>Era look</legend>
			<p class="hint">Prints your season as one oversized card from that decade.</p>
			<div class="tiles">
				<button type="button" class="tile" aria-pressed={era === ''} onclick={() => era = ''}><b>Standard</b><span class="state">Free</span></button>
				{#each SHARE_ERAS as id}
					{@const item = `${ERA_PREFIX}${id}`}
					<button type="button" class="tile" aria-pressed={era === item} onclick={() => era = item}><b>{id}</b>{@render price(item, SHARE_STYLE_COSTS.era)}</button>
				{/each}
			</div>
		</fieldset>

		<fieldset disabled={!snapshot}>
			<legend>Finish</legend>
			<p class="hint">Works on the standard image and every era look you own. Each metal is an upgrade on the one before it.</p>
			<div class="tiles">
				{#each SHARE_TIERS as entry}
					{@const item = `${TIER_PREFIX}${entry.id}`}
					<button type="button" class={['tile', `finish-${entry.id}`]} aria-pressed={(choice.tier ?? `${TIER_PREFIX}base`) === item} onclick={() => tier = item}><b>{entry.name}</b>{@render rung(tierLadder(entry.id))}</button>
				{/each}
			</div>
		</fieldset>

		<fieldset disabled={!snapshot}>
			<legend>Team theme</legend>
			<p class="hint">Your club's colours and pennant on share images, plus your club icon next to your name on leaderboards. {SHARE_STYLE_COSTS.theme} tokens each.</p>
			<div class="tiles clubs">
				<button type="button" class="tile" aria-pressed={theme === ''} onclick={() => theme = ''}><b>Stock</b></button>
				{#each THEME_FRANCHISES as [id, name, ground, accent]}
					{@const item = `${THEME_PREFIX}${id}`}
					<button type="button" class="tile club" aria-pressed={theme === item} aria-label={`${name}, ${owned.has(item) ? 'owned' : `${SHARE_STYLE_COSTS.theme} tokens`}`} onclick={() => theme = item}>
						<i class="swatch" style:background={`linear-gradient(135deg, ${ground} 0 55%, ${accent} 55%)`} aria-hidden="true"></i><b>{name}</b>{#if owned.has(item)}<span class="state">Owned</span>{/if}
					</button>
				{/each}
			</div>
		</fieldset>

		<fieldset disabled={!snapshot}>
			<legend>Honour</legend>
			<p class="hint">
				{#if honourKeys.length}Your places on the monthly Ball Knower board. Earned, so they're free to print.
				{:else if honours === null}Checking the <a href={`/daily/${dailyDate()}?board=month`}>Ball Knower board</a> for your honours…
				{:else}Finish a month in the top 25 of the <a href={`/daily/${dailyDate()}?board=month`}>Ball Knower board</a> to earn a plaque for your share images.{/if}
			</p>
			<div class="tiles">
				<button type="button" class="tile" aria-pressed={brag === ''} onclick={() => brag = ''}><b>None</b></button>
				{#each honourKeys as key (key)}
					{@const plaque = honourBrag(key)!}
					<button type="button" class="tile" aria-pressed={brag === key} onclick={() => brag = key}><b>{plaque.label}</b><span class="state">{plaque.detail}</span></button>
				{/each}
			</div>
		</fieldset>

		<fieldset disabled={!snapshot}>
			<legend>Nameplate</legend>
			<p class="hint">
				{#if snapshot?.tagName}Prints {snapshot.tagName}, your daily board name. Start in Chrome, then upgrade the metal.
				{:else}Prints your daily board name once the board accepts one: set it in Settings, then finish a daily. Start in Chrome, then upgrade the metal.{/if}
			</p>
			<div class="tiles">
				<button type="button" class="tile" aria-pressed={nameplate === ''} onclick={() => nameplate = ''}><b>Hidden</b><span class="state">Free</span></button>
				{#each NAMEPLATE_FINISHES as entry}
					<button type="button" class="tile" aria-pressed={nameplate === entry.id} onclick={() => nameplate = entry.id}><b>{entry.name}</b>{@render rung(nameplateLadder(entry.id))}</button>
				{/each}
			</div>
		</fieldset>
	</section>

	<section class="side" aria-label="Share image preview and total">
		<div class="preview" bind:clientWidth={previewWidth} aria-hidden="true">
			{#if preview && previewWidth}
				<div class="frame" style:transform={`scale(${previewWidth / 1080})`} inert><ShareArtwork model={preview} format="fan" /></div>
			{:else if !model}<div class="sk"></div>{/if}
		</div>
		<div class="checkout">
		<ul class="receipt" aria-label="What this style still needs">
			{#each needed as id (id)}<li><span>{itemName(id)}</span><TokenAmount amount={costOf(id)} /></li>{/each}
			<li class="total"><span>Total</span>{#if cost}<TokenAmount amount={cost} />{:else}<span>{unchanged ? 'Applied' : 'Owned'}</span>{/if}</li>
		</ul>
		<button class="primary commit" type="button" disabled={!snapshot || busy || unchanged || short} onclick={apply}>
			{#if unchanged}Applied{:else if cost}<span>Unlock and apply</span><TokenAmount amount={cost} />{:else}Apply{/if}
		</button>
		{#if short}<p class="hint" role="status">You have {snapshot?.balance ?? 0} of the {cost} tokens this needs. Finish seasons to earn more.</p>{/if}
		</div>
	</section>
</div>

<style>
	.share-shop { display: grid; gap: var(--space-6); min-width: 0; }
	.options { display: grid; gap: var(--space-5); min-width: 0; align-content: start; }
	fieldset { display: grid; gap: var(--space-2); min-width: 0; margin: 0; padding: 0; border: 0; }
	fieldset:disabled { opacity: .55; }
	legend { padding: 0; font-size: var(--text-lg); font-weight: 750; }
	.hint { margin: 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.4; }
	.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); gap: var(--space-2); }
	.tile { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); min-height: 3rem; padding: var(--space-2) var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-lg); background: transparent; color: var(--text); text-align: left; font-size: var(--text-sm); }
	.tile b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.tile[aria-pressed='true'] { border-color: var(--text); background: var(--text); color: var(--background); }
	.state, .price { flex: none; font-size: var(--text-xs); opacity: .75; }
	.price { opacity: 1; }
	.rung { display: contents; }
	.rung small { flex-basis: 100%; font-size: .65rem; opacity: .75; }
	.tile:has(.rung small) { flex-wrap: wrap; row-gap: 0; }
	.tile:has(.rung small) b { flex: 1 1 0; }
	.club { justify-content: flex-start; }
	.club .state { margin-left: auto; }
	.swatch { flex: none; width: 1.1rem; height: 1.1rem; border-radius: 50%; box-shadow: 0 0 0 1px oklch(100% 0 0 / .35); }
	.finish-foil b::before, .finish-emboss b::before, .finish-gem b::before { content: ''; display: inline-block; width: .8rem; height: .8rem; margin-right: .45rem; border-radius: .15rem; vertical-align: -.05rem; background: linear-gradient(115deg, #8f99a4, #f4f6f8 45%, #8a949f); }
	.finish-emboss b::before { background: linear-gradient(115deg, #9a6c22, #f7df9a 45%, #8f6420); }
	.finish-gem b::before { background: linear-gradient(115deg, #ff6fc1, #ffb347, #7be07b, #4fc8ff, #a77bff); }

	.side { display: grid; gap: var(--space-3); min-width: 0; align-content: start; }
	.preview { position: relative; width: min(100%, 17rem); justify-self: center; aspect-ratio: 1080 / 1920; overflow: hidden; border-radius: var(--radius-lg); background: var(--surface-raised, oklch(20% .01 255)); }
	.frame { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; transform-origin: 0 0; }
	.sk { position: absolute; inset: 0; }
	.receipt { display: grid; gap: var(--space-1); margin: 0; padding: 0; list-style: none; font-size: var(--text-sm); }
	.receipt li { display: flex; justify-content: space-between; gap: var(--space-3); }
	.receipt .total { padding-top: var(--space-2); border-top: 1px solid var(--border); font-weight: 750; font-size: var(--text-base, 1rem); }
	.commit { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
	.commit:only-child, .commit:not(:has(span)) { justify-content: center; }
	.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
	/* Phones lead with the preview so every tap shows its result. */
	@media (max-width: 63.999rem) {
		.side { order: -1; } .preview { width: min(60%, 14rem); }
		/* The total and button stay pinned to the bottom, so a choice far down the list never needs a scroll back up. */
		.share-shop { padding-bottom: 7rem; }
		.checkout { position: fixed; z-index: 30; inset-inline: 0; bottom: 0; display: grid; gap: var(--space-2); padding: var(--space-2) var(--space-3) calc(var(--space-2) + env(safe-area-inset-bottom)); background: color-mix(in oklch, var(--background) 96%, transparent); border-top: 1px solid var(--border); backdrop-filter: blur(.65rem); }
		.checkout .receipt li:not(.total) { display: none; }
		.checkout .receipt .total { padding-top: 0; border-top: 0; }
	}
	.checkout { display: grid; gap: var(--space-3); }
	@media (min-width: 64rem) {
		.share-shop { grid-template-columns: minmax(0, 1fr) 20rem; align-items: start; gap: var(--space-8); }
		.side { position: sticky; top: var(--space-6); padding: var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-lg); }
	}
</style>
