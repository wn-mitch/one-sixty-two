<script lang="ts">
	import TokenAmount from './TokenAmount.svelte';
	import { costOf, SHARE_STYLE_COSTS } from '../cosmetics/catalogue.ts';
	import { readShop, setShareStyle, shareStyleUnlocks, type ShopSnapshot } from '../cosmetics/ledger.ts';
	import { shopState } from '../cosmetics/store.svelte.ts';
	import { NAMEPLATE_FINISHES, SHARE_PLATE_PREFIX, SHARE_PLATES, THEME_FRANCHISES, THEME_PREFIX, type NameplateFinish, type ShareStyleChoice } from '../share/style.ts';
	import { deviceDb } from '../storage/db.ts';
	import { toasts } from '../toast.svelte.ts';

	/**
	 * Share image styles: a team theme, a share plate and the nameplate tag. Choosing buys whatever the
	 * choice still needs and applies it in one step; the next season's share images are drawn in it.
	 */
	let { snapshot }: { snapshot: ShopSnapshot | null } = $props();
	const uid = $props.id();
	let theme = $state('');
	let plate = $state('');
	let nameplate = $state<NameplateFinish | ''>('');
	let busy = $state(false);
	let synced = $state<string | null>(null);

	// Follows the saved style until the player changes a control.
	$effect.pre(() => {
		const saved = snapshot?.shareStyle;
		const key = JSON.stringify(saved ?? null);
		if (!saved || key === synced) return;
		synced = key;
		theme = saved.theme ?? '';
		plate = saved.plate ?? '';
		nameplate = saved.nameplate ?? '';
	});

	const choice = $derived<ShareStyleChoice>({ theme: theme || null, plate: plate || null, nameplate: nameplate || null });
	const owned = $derived(new Set(snapshot?.owned ?? []));
	const needed = $derived(shareStyleUnlocks(choice).filter(id => !owned.has(id)));
	const cost = $derived(needed.reduce((sum, id) => sum + costOf(id), 0));
	const unchanged = $derived(JSON.stringify(choice) === JSON.stringify(snapshot?.shareStyle ?? null));
	const short = $derived(snapshot !== null && cost > snapshot.balance);
	const label = (id: string, price: number) => owned.has(id) ? 'owned' : `${price} tokens`;

	async function apply(): Promise<void> {
		if (busy || unchanged || short) return;
		busy = true;
		try {
			const { db } = await deviceDb();
			await setShareStyle(db, choice);
			shopState.snapshot = await readShop(db);
			toasts.show(cost ? `Share style unlocked and applied to your next share images.` : 'Share style applied to your next share images.', { id: 'shop' });
		} catch (caught) {
			toasts.show(caught instanceof Error ? caught.message : 'The share style was not saved. Please retry.', { id: 'shop', tone: 'error' });
		} finally { busy = false; }
	}
</script>

<section class="share-style" aria-labelledby={`${uid}-heading`}>
	<div class="intro">
		<h2 id={`${uid}-heading`}>Share images</h2>
		<p>Dress the images your seasons share as. Themes and plates combine; each is bought once.</p>
	</div>
	<div class="controls">
		<label>Team theme
			<select bind:value={theme} disabled={!snapshot}>
				<option value="">Stock</option>
				{#each THEME_FRANCHISES as [id, name]}<option value={`${THEME_PREFIX}${id}`}>{name} · {label(`${THEME_PREFIX}${id}`, SHARE_STYLE_COSTS.theme)}</option>{/each}
			</select>
		</label>
		<label>Share plate
			<select bind:value={plate} disabled={!snapshot}>
				<option value="">None</option>
				{#each SHARE_PLATES as entry}<option value={`${SHARE_PLATE_PREFIX}${entry.id}`}>{entry.name} · {label(`${SHARE_PLATE_PREFIX}${entry.id}`, SHARE_STYLE_COSTS['share-plate'])}</option>{/each}
			</select>
		</label>
		<label>Nameplate
			<select bind:value={nameplate} disabled={!snapshot} aria-describedby={`${uid}-tag-hint`}>
				<option value="">Hidden</option>
				{#each NAMEPLATE_FINISHES as entry}<option value={entry.id}>{entry.name} · {label('nameplate', SHARE_STYLE_COSTS.nameplate)}</option>{/each}
			</select>
		</label>
	</div>
	<p class="hint" id={`${uid}-tag-hint`}>
		{#if snapshot?.tagName}The nameplate prints {snapshot.tagName}, your accepted daily board name.
		{:else}The nameplate prints your daily board name once the board accepts one. Set it in Settings, then finish a daily.{/if}
	</p>
	<div class="commit">
		<button class="primary" type="button" disabled={!snapshot || busy || unchanged || short} onclick={apply}>
			{#if cost}Unlock and apply <TokenAmount amount={cost} />{:else}Apply{/if}
		</button>
		{#if short}<p class="hint" role="status">Not enough tokens for this style yet.</p>{/if}
	</div>
</section>

<style>
	.share-style { display: grid; gap: var(--space-3); padding-top: var(--space-5); border-top: 1px solid var(--border); }
	.intro h2 { margin: 0; font-size: var(--text-xl); }
	.intro p, .hint { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	.controls { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); }
	label { display: grid; gap: var(--space-1); font-weight: 750; }
	select { width: 100%; min-width: 0; font-weight: 400; }
	.commit { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3); }
	.commit button { display: inline-flex; align-items: center; gap: var(--space-2); }
</style>
