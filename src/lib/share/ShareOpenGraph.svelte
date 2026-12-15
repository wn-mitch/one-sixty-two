<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '../cards/Card.svelte';
	import GradeBadge from '../components/GradeBadge.svelte';
	import { dailyLabel } from '../game/daily.ts';
	import { theme as themeOf } from '../game/themes.ts';
	import { gradeRange, seasonGrade } from '../game/grade.ts';
	import EraPennant from './EraPennant.svelte';
	import { eraParts } from './era.ts';
	import { previewCards } from './og-cards.ts';
	import ShareNameplate from './ShareNameplate.svelte';
	import { shareStyleVars } from './style.ts';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season's 1200×630 link preview, published only as `og:image`: the record large enough to
	 * read in a chat thumbnail, the grade and two season facts, the daily stamp on a daily run, and the
	 * roster's best cards laid out as a collage on the right. Every length is a share of the frame's width, like the site preview it stands beside.
	 * The club pennant and the player's nameplate, when they have them, are pinned across the top of the collage,
	 * and an era look frames it in its tier's material.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	let hydrated = $state(false);
	const record = $derived(model.record);
	const grade = $derived(seasonGrade(record.wins, record.losses));
	const collage = $derived(previewCards(model.cards));
	/** The club pennant follows the theme and the nameplate its unlock, with or without an era look. */
	const parts = $derived(model.style && (model.style.theme || model.style.era) ? eraParts(model) : null);
	const nameplate = $derived(model.style?.nameplate ?? null);
	/**
	 * An era look reprints the preview on its card's ground in its ink: light stock for the '50s, '70s, '80s and
	 * '00s, the club colour for the '60s, '90s and '10s, and the dark sheet for the '20s. The preview's own colour
	 * variables take the era's, so every rule below follows without restating it.
	 */
	const ERA_GROUND = { '1950s': 'stock', '1960s': 'field', '1970s': 'stock', '1980s': 'stock', '1990s': 'field', '2000s': 'stock', '2010s': 'field', '2020s': 'dark' } as const;
	const ground = $derived(model.style?.era ? ERA_GROUND[model.style.era] : null);
	const eraVars = $derived.by(() => {
		if (!parts) return '';
		if (!ground) return parts.vars;
		const [bg, ink, accent] = ground === 'stock' ? ['var(--stock)', 'var(--ink)', 'var(--accent-ink)'] : ground === 'field' ? ['var(--field)', 'var(--on-field)', 'var(--echo)'] : ['var(--dark)', 'var(--paper)', 'var(--accent)'];
		return `${parts.vars};--share-bg:${bg};--share-raised:color-mix(in oklch, ${bg} 88%, ${ink});--share-ink:${ink};--share-muted:color-mix(in oklch, ${ink} 72%, ${bg});--share-dim:color-mix(in oklch, ${ink} 42%, ${bg});--share-accent:${accent}`;
	});
	const eventName = $derived(model.theme ? themeOf(model.theme).name : null);
	const facts = $derived([
		...(eventName ? [eventName] : []),
		record.firstLoss === null ? 'No losses' : `First loss: Game ${record.firstLoss}`,
		`${record.longestWinningStreak}-game win streak`
	]);
	function ignoreCardDetails(): void { /* Front-only capture has no details action. */ }

	onMount(() => { hydrated = true; });
</script>

<section
	class={['og', model.style?.era && `era-${model.style.era}`, ground && `ground-${ground}`, parts && `tier-${parts.tier}`]}
	style={[shareStyleVars(model.style), eraVars].filter(Boolean).join(';') || undefined}
	data-share-artwork
	data-share-format="og"
	data-share-hydrated={hydrated}
	data-share-cards={collage.length}
	data-share-ready="false"
	data-share-state="idle"
	role="img"
	aria-label={`${model.daily ? `${eventName ? `Event ${eventName} ${dailyLabel(model.daily)}` : `Daily ${dailyLabel(model.daily)}`}: ` : ''}${record.wins} wins, ${record.losses} losses${grade ? `, grade ${grade}` : ''} season link preview`}
>
	<div class="copy">
		<div class="masthead">
			<strong class="wordmark"><i aria-hidden="true"></i>162-0</strong>
			{#if model.daily}<span class="daily">{model.theme ? 'Event' : 'Daily'} <b>{dailyLabel(model.daily)}</b></span>{/if}
		</div>
		<div class="final">
			<small>Final record</small>
			<div class="record" class:long={record.wins >= 100 || record.losses >= 100} aria-label={`${record.wins} wins and ${record.losses} losses`}><b>{record.wins}</b><span>–</span><b class="losses">{record.losses}</b></div>
		</div>
		{#if grade}<span class="grade"><span class="badge"><GradeBadge {grade} /></span><small>{gradeRange(grade)}</small></span>{/if}
		<ul class="facts">{#each facts as fact}<li>{fact}</li>{/each}</ul>
		<span class="cta">Beat this at <em>162-0.dev</em></span>
	</div>
	<div class="collage" aria-hidden="true">
		{#each collage as entry, index (entry.seasonId)}
			<span class="collage-card" style={`--tilt:${[-2.5, 1.5, -1, 2.5, 2, -2, 1, -1.5][index]}deg`}>
				<Card s={entry.card} face="front" capture interactive={false} onDetails={ignoreCardDetails} />
			</span>
		{/each}
	</div>
	{#if parts?.club || nameplate}<div class="tag-row">
		{#if parts?.club}<div class="pennant-slot" style={`${parts.vars};--pennant-w:${nameplate ? 18 : 24}cqw`}><EraPennant club={parts.club} logo={parts.logo} tier={parts.tier} /></div>{/if}
		{#if nameplate}<ShareNameplate {nameplate} logo={model.style?.theme?.logo ?? null} showTeam={!parts?.club} />{/if}
	</div>{/if}
	{#if model.style?.era && parts && parts.tier !== 'base'}<i class={['edge', `tier-${parts.tier}`]} style={parts.vars} aria-hidden="true"></i>{/if}
</section>

<style>
	.og { position:relative; box-sizing:border-box; width:100%; aspect-ratio:1200/630; container-type:inline-size; overflow:hidden; background:radial-gradient(120% 140% at 85% 30%, var(--share-raised, oklch(26% .02 255)), var(--share-bg, oklch(14% .009 255)) 60%); color:var(--share-ink, oklch(97% .006 255)); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif; font-variant-numeric:tabular-nums; line-height:1; isolation:isolate; }
	.copy { position:absolute; z-index:2; left:5cqw; top:4.6cqw; bottom:4.6cqw; width:44cqw; display:flex; flex-direction:column; align-items:flex-start; gap:2cqw; }
	.wordmark { display:inline-flex; align-items:center; gap:1.3cqw; font-size:4.4cqw; font-weight:850; letter-spacing:-.04em; }
	.masthead { display:flex; align-items:center; gap:2.4cqw; max-width:100%; }
	.edge { position:absolute; inset:0; z-index:4; pointer-events:none; border:1cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.edge.tier-gem { border-width:1.4cqw; background:var(--ring) border-box; }
	/* The pennant and nameplate pinned across the top of the collage, like tags tacked to the same board. */
	.tag-row { position:absolute; z-index:3; left:49cqw; right:3.5cqw; top:2.2cqw; display:flex; align-items:center; gap:2cqw; min-width:0; }
	.pennant-slot { flex:none; }
	.tag-row :global(.nameplate) { flex:0 1 auto; font-size:2.6cqw; }
	/* The daily run's stamp, as on results, the share images and the site preview. */
	.daily { padding:.8cqw 1.6cqw; border:.3cqw solid var(--share-accent, oklch(83% .16 120)); color:var(--share-accent, oklch(83% .16 120)); font:italic 800 2.6cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; transform:rotate(-3deg); }
	.daily b { color:var(--share-ink, oklch(97% .006 255)); font-weight:800; }
	.wordmark i { display:block; width:1.7cqw; height:1.7cqw; border:.35cqw solid currentColor; transform:rotate(45deg); }
	.final { display:grid; gap:.9cqw; }
	.final small { color:var(--share-muted, oklch(76% .018 255)); font:700 2.2cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.08em; text-transform:uppercase; }
	.record { display:flex; align-items:baseline; gap:1cqw; font-size:13.5cqw; font-weight:850; letter-spacing:-.05em; line-height:.82; white-space:nowrap; }
	/* A three-digit total steps down so the record never runs under the collage. */
	.record.long { font-size:11.4cqw; }
	.record span { color:var(--share-dim, oklch(52% .016 255)); font-weight:600; }
	.record .losses { color:var(--share-muted, oklch(76% .018 255)); }
	.grade { display:inline-flex; align-items:center; gap:1.4cqw; }
	.badge { font-size:4.6cqw; }
	.grade small { color:var(--share-muted, oklch(82% .016 255)); font:700 2.3cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.04em; text-transform:uppercase; white-space:nowrap; }
	.facts { margin:0; padding:0; list-style:none; display:grid; gap:.8cqw; color:var(--share-muted, oklch(86% .014 255)); font-size:2.5cqw; font-weight:650; }
	.cta { margin-top:auto; font-size:2.8cqw; font-weight:800; letter-spacing:-.02em; white-space:nowrap; }
	.cta em { font-style:normal; color:var(--share-accent, oklch(83% .16 120)); }
	/* Up to eight cards in two rows of four, each tipped slightly like prints pinned to a board. */
	/* The collage clips at the frame's edge itself, so a tilted corner never counts as overflow that fails the capture. */
	.collage { position:absolute; inset:4.6cqw 3.5cqw 4.6cqw 50cqw; display:grid; grid-template-columns:repeat(4, 1fr); align-content:center; justify-items:center; gap:1.6cqw 1.2cqw; overflow:hidden; padding:.8cqw; }
	.collage-card { width:100%; transform:rotate(var(--tilt)); filter:drop-shadow(0 .6cqw .9cqw oklch(0% 0 0 / .55)); }
	.collage-card :global([data-card]) { width:100%; }

	/* Era looks set the type in the era's face, and a Gold or Gem tier fills the record with its metal. */
	.og[class*='era-'] .record { font:700 15cqw / .82 'Barlow Condensed', sans-serif; letter-spacing:-.01em; }
	.og[class*='era-'] .record.long { font-size:12.6cqw; }
	.og[class*='era-'] .record b { color:var(--display, var(--share-ink)); }
	.og.ground-field .record b, .og.ground-dark .record b { color:var(--share-ink); }
	.og[class*='era-'] .wordmark, .og[class*='era-'] .facts, .og[class*='era-'] .cta { font-family:'Barlow Condensed', sans-serif; letter-spacing:.01em; }
	.og[class*='era-'] .wordmark { font-weight:700; font-style:italic; font-size:4.8cqw; }
	.og[class*='era-'] .facts { font-size:3cqw; font-weight:600; text-transform:uppercase; letter-spacing:.04em; }
	.og[class*='era-'] .cta { font-size:3.2cqw; font-weight:700; text-transform:uppercase; letter-spacing:.06em; }
	.og.era-1950s .record { font:700 13.4cqw / .86 'Roboto Serif', serif; letter-spacing:-.03em; }
	.og.era-1950s .record.long { font-size:11.2cqw; }
	.og.era-1950s .wordmark { font:italic 700 4.4cqw / 1 'Roboto Serif', serif; }
	.og.tier-emboss .record b { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.og.tier-gem .record b { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; }
	/* On light stock the metals take a solid outline in the club's dark colour, as on the '00s plate. */
	.og.ground-stock.tier-emboss .record b, .og.ground-stock.tier-gem .record b { --o:.3cqw; filter:drop-shadow(var(--o) 0 0 var(--field)) drop-shadow(calc(var(--o) * -1) 0 0 var(--field)) drop-shadow(0 var(--o) 0 var(--field)) drop-shadow(0 calc(var(--o) * -1) 0 var(--field)); }
	/* Each era's signature, where it fits a landscape frame: the '00s club rail and the '80s pinstripes. */
	.og.era-2000s { box-shadow:inset 3.2cqw 0 0 var(--field); }
	.og.era-2000s .copy { left:8cqw; width:41cqw; }
	.og.era-1980s { background:repeating-linear-gradient(90deg, var(--stripe) 0 .16cqw, transparent .16cqw 1.9cqw), var(--stock); }
</style>
