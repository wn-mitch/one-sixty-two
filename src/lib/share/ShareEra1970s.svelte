<script lang="ts">
	import { GEM_RING, GEMHOLO, materialFor } from '../cards/finish.ts';
	import { roles } from '../cards/tokens.ts';
	import { dailyLabel } from '../game/daily.ts';
	import { theme as themeOf } from '../game/themes.ts';
	import { gradeRange, seasonGrade } from '../game/grade.ts';
	import EraPennant from './EraPennant.svelte';
	import ShareFan from './ShareFan.svelte';
	import { shareMarkGround, THEME_FRANCHISES } from './style.ts';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season printed as one oversized 1970s card: the board name arched over an arch-shaped window holding the
	 * club pennant and the roster, the record in the name band, the grade in the roundel, and season facts in the
	 * stat boxes. The tier dresses it in the cards' own Silver foil, Gold emboss or Gem holo.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const arcId = $props.id();
	const style = $derived(model.style!);
	const tier = $derived(style.tier ?? 'base');
	const material = $derived(materialFor(tier));
	const theme = $derived(style.theme);
	const k = $derived(roles({ primary: theme?.ground ?? '#22303f', secondary: theme?.accent ?? '#b5d93a' }));
	const club = $derived(theme ? THEME_FRANCHISES.find(([id]) => id === theme.franchiseId)?.[1] ?? null : null);
	// Without a nameplate the record arches over the window, and the band carries the winning streak instead of repeating it.
	const headline = $derived(style.nameplate?.name ?? `${model.record.wins}–${model.record.losses}`);
	/**
	 * The name rides the window ring's own outline. The ring is laid out in cqw, which is not a fixed share of the
	 * frame, and its top is two quarter-ellipses joined by a short flat run, so the path is built from the ring's
	 * measured box and corner radii, in the frame's own pixels, pushed outward by one constant gap.
	 */
	const GAP = 30;
	const SPAN = 720;
	const CHAR = 0.56;
	let root = $state<HTMLDivElement>();
	let ring = $state<HTMLElement>();
	let frame = $state({ width: 1080, height: 1920 });
	let archPath = $state('');
	$effect(() => {
		if (!root || !ring) return;
		const [rx, ry] = getComputedStyle(ring).borderTopLeftRadius.split(' ').map(parseFloat);
		const ryy = ry ?? rx;
		const [x, y, w] = [ring.offsetLeft, ring.offsetTop, ring.offsetWidth];
		frame = { width: root.offsetWidth, height: root.offsetHeight };
		archPath = `M ${x - GAP} ${y + ryy} A ${rx + GAP} ${ryy + GAP} 0 0 1 ${x + rx} ${y - GAP} L ${x + w - rx} ${y - GAP} A ${rx + GAP} ${ryy + GAP} 0 0 1 ${x + w + GAP} ${y + ryy}`;
	});
	const headlineSize = $derived(Math.max(80, Math.min(150, SPAN / (headline.length * CHAR))));
	// A short name keeps its natural width rather than being spaced out to the full span.
	const headlineLength = $derived(Math.min(SPAN, headline.length * CHAR * headlineSize * 1.08));
	const brags = $derived((style.brags ?? []).slice(0, 2));
	const record = $derived(model.record);
	const grade = $derived(seasonGrade(record.wins, record.losses));
	const subline = $derived([model.homeStadium.name, model.daily ? (model.theme ? `Event · ${themeOf(model.theme).name} · ${dailyLabel(model.daily)}` : `Daily ${dailyLabel(model.daily)}`) : null].filter(Boolean).join(' · '));
	const stats = $derived([
		{ label: 'Runs scored', value: record.runsFor.toLocaleString('en-US') },
		{ label: 'Allowed', value: record.runsAgainst.toLocaleString('en-US') },
		style.nameplate ? { label: 'Streak', value: String(record.longestWinningStreak) } : { label: 'First loss', value: record.firstLoss === null ? 'None' : `Game ${record.firstLoss}` }
	]);
	const vars = $derived([
		`--mark-ground:${shareMarkGround(theme?.franchiseId)}`,
		`--stock:${k.stock}`, `--field:${k.field}`, `--on-field:${k.onField}`, `--ink:${k.fieldOnStock}`, `--display:${k.display}`,
		`--accent:${k.accent}`, `--on-accent:${k.onAccent}`, `--accent-ink:${k.accentOnStock}`, `--paper:${k.paper}`, `--stamp:${tier === 'base' ? k.accent : material.stamp}`, `--emb:${material.emb}`, `--ring:${GEM_RING}`, `--holo:${GEMHOLO}`
	].join(';'));
</script>

<div bind:this={root} class={['era70', `tier-${tier}`, !brags.length && 'no-brags', !club && 'no-club']} style={vars} data-share-era="1970s" data-share-tier={tier}>
	{#if tier === 'emboss' || tier === 'gem'}<i class="card-border" aria-hidden="true"></i>{/if}
	<svg class="arc" viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true">
		<defs>
			<linearGradient id={`${arcId}-gold`} x1="0" x2="1" y1="0" y2=".4"><stop offset="0" stop-color="#9a6c22" /><stop offset=".3" stop-color="#f7df9a" /><stop offset=".5" stop-color="#c4953a" /><stop offset=".7" stop-color="#fff3c8" /><stop offset="1" stop-color="#8f6420" /></linearGradient>
			<linearGradient id={`${arcId}-holo`} x1="0" x2="1" y1="0" y2=".3"><stop offset="0" stop-color="#ff6fc1" /><stop offset=".22" stop-color="#ffb347" /><stop offset=".42" stop-color="#7be07b" /><stop offset=".62" stop-color="#4fc8ff" /><stop offset=".82" stop-color="#a77bff" /><stop offset="1" stop-color="#ff6fc1" /></linearGradient>
		</defs>
		<path id={arcId} d={archPath} fill="none"></path>
		{#if archPath}<text style:font-size={`${headlineSize}px`} style:fill={tier === 'foil' || tier === 'base' ? undefined : `url(#${arcId}-${tier === 'gem' ? 'holo' : 'gold'})`}><textPath href={`#${arcId}`} startOffset="50%" textLength={headlineLength} lengthAdjust="spacingAndGlyphs">{headline}</textPath></text>{/if}
	</svg>

	<i class="window-ring" bind:this={ring} aria-hidden="true"></i>
	<div class="window">
		{#if tier === 'gem'}<i class="sheen" aria-hidden="true"></i>{/if}
		<div class="roster"><ShareFan {model} /></div>
		{#if club}<div class="pennant-slot"><EraPennant {club} logo={theme?.logo ?? null} {tier} /></div>{/if}
	</div>

	<div class="band" aria-label={`${record.wins} wins and ${record.losses} losses`}>
		{#if style.nameplate}<small>Final record</small><b>{record.wins}<span>–</span>{record.losses}</b>
		{:else}<small>Longest win streak</small><b>{record.longestWinningStreak}</b>{/if}
	</div>
	<!-- The roundel prints the grade as the card prints a position: a bare letter on the tier's material. -->
	<div class="roundel left">{#if grade}<small>Grade</small><b class:long={grade.length > 2} title={`Grade ${grade}: ${gradeRange(grade)}`}>{grade}</b>{/if}</div>

	<div class="lower">
	<div class="subline">{subline}</div>
	<!-- The brag row: earned honours, such as a monthly board finish; without one the stats move up. -->
	{#if brags.length}<div class="brags" aria-label="Honours">
		{#each brags as brag}<span class="brag"><i aria-hidden="true">★</i>{#if brag.detail}<small>{brag.detail}</small>{/if}<b>{brag.label}</b></span>{/each}
	</div>{/if}
	<div class="stats">
		{#each stats as stat, index}<div class:primary={index === 0}><small>{stat.label}</small><b>{stat.value}</b></div>{/each}
	</div>
	<div class="footer"><span>Beat this at <em>162-0.dev</em></span><span class="brand">162-0</span></div>
	</div>
</div>

<style>
	/* Lengths are shares of the 1080-wide frame, like the card front's own cqw. */
	.era70 { --mx:35%; --my:40%; --lx:-.45; --ly:-.75; position:absolute; inset:0; overflow:hidden; background:var(--stock); color:var(--ink); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.card-border { position:absolute; inset:0; z-index:3; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .card-border { border-width:2.8cqw; background:var(--ring) border-box; }
	/* Gem's window catches a diagonal light band, like a refractor under a lamp. */
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }

	.arc { position:absolute; inset:0; width:100%; height:100%; overflow:visible; pointer-events:none; }
	.arc text { font-weight:900; letter-spacing:.02em; text-anchor:middle; text-transform:uppercase; fill:var(--display); }
	/* Metal names are keyed in the team colour so they read on pale stock. */
	.tier-emboss .arc text, .tier-gem .arc text { stroke:var(--field); stroke-width:9px; paint-order:stroke; stroke-linejoin:round; filter:drop-shadow(4px 6px 0 rgb(0 0 0 / .4)); }

	/* The arch window: a material ring outside a field keyline, as Gold and Gem card fronts draw it. */
	.window-ring { position:absolute; left:4cqw; right:4cqw; top:18cqw; height:125cqw; border-radius:46cqw 46cqw 3.5cqw 3.5cqw / 26cqw 26cqw 3.5cqw 3.5cqw; background:var(--stamp); }
	.tier-gem .window-ring { background:var(--ring); }
	.window { position:absolute; left:5.6cqw; right:5.6cqw; top:19.6cqw; height:121.8cqw; overflow:hidden; border-radius:44.4cqw 44.4cqw 2.2cqw 2.2cqw / 24.4cqw 24.4cqw 2.2cqw 2.2cqw; background:var(--field); }
	.roster { position:absolute; left:3cqw; right:3cqw; top:24cqw; bottom:12.5cqw; display:grid; place-items:center; container-type:size; }

	.no-club .roster { top:13cqw; }
	/* The record sits beside the grade roundel. */
	.band { position:absolute; left:0; right:0; top:131cqw; display:grid; justify-items:start; gap:.4cqw; padding:1.4cqw 6cqw 1.6cqw 27cqw; background:var(--field); color:var(--on-field); }
	.band small { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:700; font-size:3cqw; letter-spacing:.14em; text-transform:uppercase; opacity:.8; }
	.band b { font-weight:900; font-size:18cqw; line-height:.82; letter-spacing:-.01em; }
	.band b span { opacity:.55; font-weight:700; }
	.tier-foil .band b, .tier-emboss .band b { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.tier-gem .band b { background:var(--ring); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.tier-emboss .band b, .tier-gem .band b { filter:drop-shadow(.25cqw .35cqw 0 rgb(0 0 0 / .45)) drop-shadow(-.15cqw -.2cqw 0 rgb(255 255 255 / .35)); }

	.roundel { position:absolute; top:130cqw; width:21cqw; height:21cqw; border-radius:50%; background:var(--stamp); box-shadow:0 0 0 .8cqw var(--ink); display:grid; place-items:center; }
	.tier-gem .roundel { background:var(--ring); }
	.roundel.left { left:3.5cqw; }
	.roundel { align-content:center; gap:.2cqw; color:#1b1d21; text-align:center; }
	.roundel small { font-weight:800; font-size:2.6cqw; line-height:1; letter-spacing:.16em; text-transform:uppercase; }
	.roundel b { font-weight:900; font-style:italic; font-size:11cqw; line-height:.86; letter-spacing:-.02em; text-transform:uppercase; }
	.roundel b.long { font-size:4.6cqw; line-height:1.2; }
	/* The club pennant hangs centred just under the crown of the arch. */
	.pennant-slot { position:absolute; left:50%; top:6.5cqw; z-index:3; transform:translateX(-50%); --pennant-w:52cqw; }

	/* Under the band the park, honours, stat boxes and link share the remaining height evenly; the boxes take what is left. */
	.lower { position:absolute; left:6cqw; right:6cqw; top:155cqw; bottom:3cqw; display:flex; flex-direction:column; gap:2.6cqw; }
	.subline { flex:none; text-align:center; font-weight:700; font-size:3.8cqw; line-height:1; letter-spacing:.14em; text-transform:uppercase; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
	/* Brag plaques: earned honours, gold-starred on the team colour. */
	.brags { flex:none; display:flex; align-items:center; justify-content:center; gap:2.4cqw; }
	.brag { display:inline-flex; align-items:center; gap:1.2cqw; min-width:0; padding:1.2cqw 3cqw 1.2cqw 2cqw; border-radius:1.4cqw; background:var(--field); color:var(--on-field); box-shadow:inset 0 0 0 .45cqw transparent, 0 0 0 .45cqw var(--ink); white-space:nowrap; }
	.tier-emboss .brag, .tier-gem .brag { box-shadow:0 0 0 .55cqw #c4953a; }
	.tier-gem .brag { box-shadow:0 0 0 .55cqw #8fe6ff; }
	.brag i { font-style:normal; font-size:4.8cqw; line-height:1; background:linear-gradient(115deg, #9a6c22, #f7df9a 35%, #c4953a 60%, #fff3c8); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.brag small { font-weight:700; font-size:3.2cqw; letter-spacing:.1em; text-transform:uppercase; opacity:.75; }
	.brag b { font-weight:900; font-style:italic; font-size:4.4cqw; letter-spacing:.05em; text-transform:uppercase; overflow:hidden; text-overflow:ellipsis; }
	/* Solid boxes, as the card front prints its stat row: the first in the team colour, the others tinted stock or the tier's metal. */
	.stats { flex:1; min-height:0; display:grid; grid-template-columns:40fr 32fr 28fr; gap:1.8cqw; }
	.stats div { display:flex; flex-direction:column; justify-content:center; gap:1cqw; min-width:0; padding:0 3cqw; border-radius:1.6cqw; background:color-mix(in srgb, var(--field) 13%, transparent); }
	.stats div.primary { background:var(--field); color:var(--on-field); }
	.stats small { font-weight:700; font-size:3cqw; line-height:1; letter-spacing:.08em; text-transform:uppercase; white-space:nowrap; }
	.stats b { font-weight:800; font-size:5.6cqw; line-height:.85; white-space:nowrap; }
	.no-brags .stats small { font-size:3.6cqw; }
	.no-brags .stats b { font-size:11cqw; }
	.tier-foil .stats div:not(.primary), .tier-emboss .stats div:not(.primary), .tier-gem .stats div:not(.primary) { background:var(--stamp); color:#1b1d21; }
	.tier-gem .stats div:not(.primary) { background:var(--ring); }

	.footer { flex:none; display:flex; justify-content:space-between; align-items:baseline; font-weight:800; font-size:5cqw; line-height:1; letter-spacing:.04em; text-transform:uppercase; }
	.footer em { font-style:normal; color:var(--accent-ink); }
	.brand { font-style:italic; font-weight:700; }
</style>
