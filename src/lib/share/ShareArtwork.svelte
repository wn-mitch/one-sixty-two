<script lang="ts">
	import { onMount } from 'svelte';
	import GradeBadge from '../components/GradeBadge.svelte';
	import { gradeRange, seasonGrade } from '../game/grade.ts';
	import { dailyLabel } from '../game/daily.ts';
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
	import { NAMEPLATE_FINISHES, shareStyleVars } from './style.ts';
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
	class={['share-art', theme && 'themed']}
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
	<!-- Decoration sits in one clipped layer, so the watermark never counts as capture overflow. -->
	{#if theme?.logo}
		<div class="decor" aria-hidden="true">
			<img class="watermark" src={theme.logo} alt="" />
		</div>
	{/if}

	<header class="share-header">
		<div class="title">
			<strong class="wordmark"><i aria-hidden="true"></i>162-0</strong>
			<span class="park">{model.homeStadium.name}</span>
			{#if model.daily}<span class="daily">Daily <b>{dailyLabel(model.daily)}</b></span>{/if}
		</div>
		<div class="result">
			<div class="final"><small>Final record</small><div class="record" aria-label={`${record.wins} wins and ${record.losses} losses`}>
				<b>{record.wins}</b><span>–</span><b class="losses">{record.losses}</b>
			</div></div>
			{#if grade}<span class="grade"><span class="badge"><GradeBadge {grade} /></span><small>{gradeRange(grade)}</small>{#if model.scouting}<small class="scouting">{model.scouting}</small>{/if}</span>{/if}
		</div>
	</header>
	<dl class="facts">{#each facts as fact}<div><dd>{fact.value}</dd><dt>{fact.label}</dt></div>{/each}</dl>
	{#if nameplate}
		<div class={['nameplate', `finish-${nameplate.finish}`]} data-nameplate={nameplate.finish}
			aria-label={`${nameplate.name}${nameplate.team ? `, ${nameplate.team}` : ''}, ${NAMEPLATE_FINISHES.find(entry => entry.id === nameplate.finish)?.name} nameplate`}>
			{#if theme?.logo}<img class="tag-logo" src={theme.logo} alt="" />{/if}
			<span class="tag-name">{nameplate.name}</span>
			{#if nameplate.team}<span class="tag-sep" aria-hidden="true">·</span><span>{nameplate.team}</span>{/if}
		</div>
	{/if}

	<div class="body">
		{#if format === 'fan'}<ShareFan {model} />{:else}<ShareField {model} />{/if}
	</div>

	<footer class="share-footer">
		<strong>Beat this at</strong>
		<span>162-0.dev</span>
	</footer>
	{/if}
</section>

<style>
	/* 1080×1920 frame; every length is a share of its width, so the preview scales exactly. */
	[data-share-artwork] { position:relative; box-sizing:border-box; width:100%; aspect-ratio:9/16; container-type:inline-size; overflow:hidden; display:flex; flex-direction:column; gap:2.2cqw; padding:4.4cqw 3.7cqw 3cqw; --bg:var(--share-bg, oklch(16% .009 255)); --ink:var(--share-ink, var(--ink)); --muted:var(--share-muted, var(--muted)); --soft:var(--share-muted, var(--soft)); --dim:var(--share-dim, var(--dim)); --line:var(--share-line, var(--line)); --accent:var(--share-accent, var(--accent)); background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif; font-variant-numeric:tabular-nums; line-height:1; isolation:isolate; }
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
	.share-header, .facts, .nameplate, .body, .share-footer { position:relative; z-index:1; }

	/* Team theme: the club colour grounds the image, its logo watermarks the cards, and faint pinstripes run behind. */
	.themed { background:repeating-linear-gradient(90deg, transparent 0 11cqw, color-mix(in srgb, var(--share-team) 10%, transparent) 11cqw 12.4cqw), var(--bg); }
	.decor { position:absolute; inset:0; z-index:0; overflow:hidden; pointer-events:none; }
	.watermark { position:absolute; right:-18cqw; bottom:8cqw; width:96cqw; height:96cqw; object-fit:contain; opacity:.08; }

	/* Nameplate tag: the board name and the theme's club, stamped in metal between the facts and the cards. */
	.nameplate { flex:none; align-self:center; display:flex; align-items:center; gap:1.8cqw; max-width:100%; padding:1.3cqw 3.4cqw 1.3cqw 2cqw; border-radius:1.2cqw; color:oklch(22% .02 60); font:italic 900 4.4cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.05em; text-transform:uppercase; white-space:nowrap; overflow:hidden; box-shadow:inset 0 .3cqw 0 rgb(255 255 255 / .55), inset 0 -.4cqw 0 rgb(0 0 0 / .25), 0 .8cqw 2cqw rgb(0 0 0 / .4); }
	.tag-logo { width:5.4cqw; height:5.4cqw; object-fit:contain; }
	.tag-name { overflow:hidden; text-overflow:ellipsis; }
	.tag-sep { opacity:.55; }
	.finish-gold { background:linear-gradient(105deg, #8a6a1c, #f6dc7a 22%, #b38a2a 40%, #fff1b0 55%, #a07a22 75%, #e9c766); }
	.finish-chrome { color:oklch(22% .02 255); background:linear-gradient(105deg, #6b7480, #f3f6fa 20%, #9aa3ad 42%, #fff 56%, #7e8792 78%, #d9dee4); }
	.finish-diamond { color:oklch(22% .02 255); background:repeating-linear-gradient(45deg, rgb(255 255 255 / .55) 0 .5cqw, transparent .5cqw 2.4cqw), repeating-linear-gradient(-45deg, rgb(0 0 0 / .18) 0 .5cqw, transparent .5cqw 2.4cqw), linear-gradient(105deg, #7d8590, #e7ebef 35%, #9aa2ab 60%, #f4f6f8); }
	.finish-holo { color:oklch(18% .03 300); background:repeating-linear-gradient(115deg, transparent 0 1.4cqw, rgb(255 255 255 / .4) 1.4cqw 1.8cqw), conic-gradient(from 210deg at 30% 60%, #ff9bd2, #ffe48a, #9effc4, #8fd8ff, #c9a2ff, #ff9bd2); }

</style>
