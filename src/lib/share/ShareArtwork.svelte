<script lang="ts">
	import { onMount } from 'svelte';
	import GradeBadge from '../components/GradeBadge.svelte';
	import { gradeRange, seasonGrade } from '../game/grade.ts';
	import { dailyLabel } from '../game/daily.ts';
	import { theme as themeOf } from '../game/themes.ts';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts } from './era.ts';
	import { THEME_FRANCHISES } from './style.ts';
	import ShareFan from './ShareFan.svelte';
	import ShareField from './ShareField.svelte';
	import ShareEra1950s from './ShareEra1950s.svelte';
	import ShareEra1960s from './ShareEra1960s.svelte';
	import ShareEra1970s from './ShareEra1970s.svelte';
	import ShareEra1980s from './ShareEra1980s.svelte';
	import ShareEra1990s from './ShareEra1990s.svelte';
	import ShareEra2000s from './ShareEra2000s.svelte';
	import ShareEra2010s from './ShareEra2010s.svelte';
	import ShareEra2020s from './ShareEra2020s.svelte';
	import type { ShareEra } from './era.ts';
	import ShareNameplate from './ShareNameplate.svelte';
	import { shareStyleVars } from './style.ts';
	import type { ShareFormat, ShareRenderModel } from './types.ts';

	/**
	 * The season share image at 1080×1920, sized so a phone shows every name legibly: the wordmark,
	 * the final record and grade, a line of season facts, then either the roster on the home park's
	 * field or a four-by-four grid of full fronts. The same component renders the local preview and
	 * the published capture.
	 */
	let { model, format = 'field' }: { model: ShareRenderModel; format?: ShareFormat } = $props();
	let hydrated = $state(false);
	const record = $derived(model.record);
	const grade = $derived(seasonGrade(record.wins, record.losses));
	const facts = $derived([
		{ value: record.runsFor.toLocaleString('en-US'), label: 'Runs scored' },
		{ value: record.runsAgainst.toLocaleString('en-US'), label: 'Runs allowed' },
		{ value: record.firstLoss === null ? 'None' : `Game ${record.firstLoss}`, label: 'First loss' },
		{ value: String(record.longestWinningStreak), label: 'Longest win streak' }
	]);
	const ERAS: Record<ShareEra, typeof ShareEra1970s> = { '1950s': ShareEra1950s, '1960s': ShareEra1960s, '1970s': ShareEra1970s, '1980s': ShareEra1980s, '1990s': ShareEra1990s, '2000s': ShareEra2000s, '2010s': ShareEra2010s, '2020s': ShareEra2020s };
	const style = $derived(model.style ?? null);
	const Era = $derived(style?.era ? ERAS[style.era] : null);
	const theme = $derived(style?.theme ?? null);
	const nameplate = $derived(style?.nameplate ?? null);
	const brags = $derived((style?.brags ?? []).slice(0, 2));
	/** The standard image borrows the era looks' materials for its frame and its club pennant. */
	const parts = $derived(style && (theme || style.tier) ? eraParts(model) : null);
	const frame = $derived(style?.tier && style.tier !== 'base' && !(Era && format === 'fan') ? style.tier : null);
	const club = $derived(theme ? THEME_FRANCHISES.find(([id]) => id === theme.franchiseId)?.[1] ?? null : null);
	const expectedImages = $derived.by(() => {
		const urls = new Set<string>();
		if (theme?.logo) urls.add(theme.logo);
		for (const entry of model.cards) for (const url of [entry.card.photo, entry.card.logo]) if (url) urls.add(url);
		if (model.homeStadium.photo) urls.add(model.homeStadium.photo.url);
		return [...urls];
	});

	onMount(() => { hydrated = true; });
</script>

<section
	class={['share-art', theme && 'themed', frame && 'framed']}
	style={shareStyleVars(style)}
	data-share-artwork
	data-share-format={format}
	data-share-hydrated={hydrated}
	data-share-ready="false"
	data-share-state="idle"
	role="img"
	aria-label={`${record.wins} wins, ${record.losses} losses${grade ? `, grade ${grade}` : ''}${model.scouting ? `, scouting ${model.scouting}` : ''} season share artwork`}
>
	<div class="expected-images" aria-hidden="true">
		{#each expectedImages as url}<img data-share-expected-image src={url} alt="" />{/each}
	</div>

	<!-- Era looks print the Cards layout only; the field diagram keeps the standard artwork in the theme's colours. -->
	{#if Era && format === 'fan'}
		<Era {model} />
	{:else}
	<!-- A team theme prints the record on a full-bleed club-colour band. -->
	<div class="top">
	<header class="share-header">
		<div class="title">
			<strong class="wordmark"><i aria-hidden="true"></i>162-0</strong>
			<span class="park">{model.theme ? `${themeOf(model.theme).name} · ${model.homeStadium.name}` : model.homeStadium.name}</span>
			{#if model.daily}<span class="daily">{model.theme ? 'Event' : 'Daily'} <b>{dailyLabel(model.daily)}</b></span>{/if}
		</div>
		<div class="result">
			<div class="final"><small>Final record</small><div class="record" aria-label={`${record.wins} wins and ${record.losses} losses`}>
				<b>{record.wins}</b><span>–</span><b class="losses">{record.losses}</b>
			</div></div>
			{#if grade}<span class="grade"><span class="badge"><GradeBadge {grade} /></span><small>{gradeRange(grade)}</small>{#if model.scouting}<small class="scouting">{model.scouting}</small>{/if}</span>{/if}
		</div>
	</header>
	<dl class="facts">{#each facts as fact}<div><dd>{fact.value}</dd><dt>{fact.label}</dt></div>{/each}</dl>
	</div>
	{#if nameplate || (club && parts)}<div class="fan-row">
	{#if club && parts}<div class="pennant-slot" style={`${parts.vars};--pennant-w:${nameplate ? 36 : 46}cqw`}><EraPennant {club} logo={theme?.logo ?? null} tier={parts.tier} /></div>{/if}
	{#if nameplate}<ShareNameplate {nameplate} logo={theme?.logo ?? null} showTeam={!club} />{/if}
	</div>{/if}
	{#if brags.length}<div class="brag-row"><EraBrags {brags} tier={parts?.tier ?? 'base'} /></div>{/if}

	<div class="body">
		{#if format === 'fan'}<ShareFan {model} />{:else}<ShareField {model} />{/if}
	</div>

	<footer class="share-footer">
		<strong>Beat this at</strong>
		<span>162-0.dev</span>
	</footer>
	{#if frame && parts}<i class={['edge', `edge-${frame}`]} style={parts.vars} aria-hidden="true"></i>{/if}
	{/if}
</section>

<style>
	/* 1080×1920 frame; every length is a share of its width, so the preview scales exactly. */
	[data-share-artwork] { position:relative; box-sizing:border-box; width:100%; aspect-ratio:9/16; container-type:inline-size; overflow:hidden; display:flex; flex-direction:column; gap:2.2cqw; padding:4.4cqw 3.7cqw 3cqw; --bg:var(--share-bg, oklch(16% .009 255)); --ink:var(--share-ink, oklch(97% .006 255)); --muted:var(--share-muted, oklch(76% .018 255)); --soft:var(--share-muted, oklch(82% .016 255)); --dim:var(--share-dim, oklch(52% .016 255)); --line:var(--share-line, oklch(37% .016 255)); --accent:var(--share-accent, oklch(83% .16 120)); background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif; font-variant-numeric:tabular-nums; line-height:1; isolation:isolate; }
	.expected-images { position:absolute; inset:0; z-index:-1; pointer-events:none; opacity:0; }
	.expected-images img { position:absolute; width:1px; height:1px; }

	.share-header { flex:none; display:flex; align-items:center; justify-content:space-between; gap:3cqw; }
	.title { display:grid; gap:1.6cqw; min-width:0; }
	.wordmark { display:inline-flex; align-items:center; gap:1.9cqw; font-size:5.4cqw; font-weight:850; letter-spacing:-.04em; }
	.wordmark i { display:block; width:2.3cqw; height:2.3cqw; border:.4cqw solid currentColor; transform:rotate(45deg); }
	.park { color:var(--muted); font:italic 800 4.2cqw / 1 'Barlow Condensed', sans-serif; text-transform:uppercase; letter-spacing:.02em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
	.daily { justify-self:start; padding:.8cqw 1.8cqw; border:.3cqw solid var(--accent); color:var(--accent); font:italic 800 3.6cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
	.daily b { color:var(--ink); font-weight:800; }
	.result { flex:none; display:flex; align-items:center; gap:2.6cqw; }
	.final { display:grid; justify-items:end; gap:1cqw; }
	.final small { color:var(--muted); font:700 2.8cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.08em; text-transform:uppercase; }
	.record { display:flex; align-items:baseline; gap:1.2cqw; font-size:13cqw; font-weight:850; letter-spacing:-.05em; line-height:.85; }
	.record span { color:var(--dim); font-weight:600; }
	.record .losses { color:var(--muted); }
	.grade { display:grid; justify-items:center; gap:1.2cqw; }
	.badge { font-size:10.5cqw; }
	.grade small { color:var(--soft); font:700 2.8cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.04em; text-transform:uppercase; white-space:nowrap; }
	/* The Results scouting label, stamped beneath the season grade as the draft's own grade. */
	.grade .scouting { padding:.7cqw 1.4cqw; border:.3cqw solid var(--muted); color:var(--ink); font-style:italic; font-weight:800; font-size:3cqw; letter-spacing:.06em; }

	.facts { flex:none; margin:0; display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); padding:1.8cqw 0; border-block:.19cqw solid var(--line); }
	.facts div { display:flex; flex-direction:column-reverse; align-items:center; gap:1cqw; min-width:0; }
	.facts div + div { border-left:.19cqw solid var(--line); }
	.facts dd { margin:0; font-size:5.6cqw; font-weight:850; letter-spacing:-.03em; white-space:nowrap; }
	.facts dt { color:var(--muted); font:700 2.7cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }

	.body { flex:1; min-height:0; display:grid; place-items:center; container-type:size; }

	.share-footer { flex:none; display:flex; align-items:baseline; justify-content:center; gap:1.8cqw; padding-top:2.2cqw; border-top:.19cqw solid var(--line); }
	.share-footer strong { font-size:5.2cqw; letter-spacing:-.04em; white-space:nowrap; }
	.share-footer span { color:var(--accent); font-size:5.2cqw; font-weight:850; letter-spacing:-.03em; white-space:nowrap; }
	.share-header, .facts, .fan-row, .body, .share-footer { position:relative; z-index:1; }

	/* Team theme: the club colour grounds the image, its logo watermarks the cards, and faint pinstripes run behind. */
	/*
	 * Team theme: the record and facts sit on a full-bleed band in the club's colour, closed by uniform piping in
	 * its second colour; the cards keep a near-black ground so their own colours read, and the link closes the
	 * image on the same colour under one stripe.
	 */
	.top { display:contents; }
	.themed { --pad-t:4.4cqw; --pad-x:3.7cqw; --pad-b:3cqw; background:var(--share-deep); gap:2.6cqw; }
	.themed .top { position:relative; z-index:1; flex:none; display:flex; flex-direction:column; gap:2.2cqw; margin:calc(-1 * var(--pad-t)) calc(-1 * var(--pad-x)) 1cqw; padding:var(--pad-t) var(--pad-x) 5cqw; background:linear-gradient(var(--accent) 0 0) left 0 bottom 0 / 100% .5cqw no-repeat, linear-gradient(var(--accent) 0 0) left 0 bottom 1.1cqw / 100% 1.5cqw no-repeat, linear-gradient(rgb(255 255 255 / .07), transparent 55%, rgb(0 0 0 / .22)), var(--bg); }
	.themed .facts { border-bottom:none; padding-bottom:0; }
	.themed .share-footer { margin:0 calc(-1 * var(--pad-x)) calc(-1 * var(--pad-b)); padding:3.4cqw 0 var(--pad-b); border-top:none; background:linear-gradient(var(--accent) 0 0) left 0 top 0 / 100% 1.2cqw no-repeat, var(--bg); }
	.fan-row { flex:none; display:flex; align-items:center; justify-content:center; gap:4cqw; min-width:0; }
	.pennant-slot { flex:none; }
	/* A finish frames the standard image in the cards' own Silver foil, Gold emboss or Gem holo. */
	.framed { padding:6cqw 5.3cqw 4.6cqw; }
	.framed.themed { --pad-t:6cqw; --pad-x:5.3cqw; --pad-b:4.6cqw; }
	.edge { position:absolute; inset:0; z-index:2; pointer-events:none; border:1.8cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); box-shadow:inset 0 0 0 .3cqw rgb(0 0 0 / .5); }
	.edge-emboss { border-width:2.2cqw; }
	.edge-gem { border-width:2.8cqw; background:var(--ring) border-box; }

	/* Earned honours, on the raised ground in the image's accent. */
	.brag-row { flex:none; display:flex; justify-content:center; --brag-bg:var(--share-raised, oklch(24% .012 255)); --brag-fg:var(--ink); --brag-edge:var(--accent); }
	/* Nameplate tag: the board name and the theme's club, stamped in metal between the facts and the cards. */
	.fan-row :global(.nameplate) { flex:0 1 auto; min-width:0; font-size:4.4cqw; }

</style>
