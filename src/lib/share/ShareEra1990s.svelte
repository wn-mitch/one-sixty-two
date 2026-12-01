<script lang="ts">
	import GradeBadge from '../components/GradeBadge.svelte';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts, fitLine } from './era.ts';
	import ShareFan from './ShareFan.svelte';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season as one oversized 1990s card: the team colour edge to edge, the park in a slanted chip over a
	 * huge italic board name, the roster and club pennant behind a stamped keyline, a slanted grade strip across
	 * the window's foot, and heavy italic stats split by echo rules.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const p = $derived(eraParts(model));
</script>

<div class={['era', `tier-${p.tier}`]} style={p.vars} data-share-era="1990s" data-share-tier={p.tier}>
	<div class="card">
		<header>
			<div class="names">
				<div class="chip-name"><span>{p.park}</span></div>
				<div class="name" use:fitLine={p.headline}>{p.headline}</div>
			</div>
		</header>

		<div class="window">
			{#if p.tier === 'gem'}<i class="gem-ring" aria-hidden="true"></i>{/if}
			<i class="keyline" aria-hidden="true"></i>
			<div class="photo">
				{#if p.tier === 'gem'}<i class="sheen" aria-hidden="true"></i>{/if}
				<div class="roster"><ShareFan {model} /></div>
				{#if p.club}<div class="pennant-slot"><EraPennant club={p.club} logo={p.logo} tier={p.tier} /></div>{/if}
			</div>
			<div class="season"><span>{#if p.grade}<span class="badge"><GradeBadge grade={p.grade} /></span>{/if}{#if p.daily}{p.daily}{/if}</span></div>
		</div>

		<EraBrags brags={p.brags} tier={p.tier} />

		<div class="stats">
			<div class="lead" aria-label={`${p.record.wins} wins and ${p.record.losses} losses`}><small>Final record</small><b>{p.record.wins}–{p.record.losses}</b></div>
			{#each p.stats as stat}<div><small>{stat.label}</small><b>{stat.value}</b></div>{/each}
		</div>

		<footer><span>Beat this at <em>162-0.dev</em></span><span class="brand">162-0</span></footer>
	</div>
	{#if p.tier !== 'foil'}<i class="edge" aria-hidden="true"></i>{/if}
</div>

<style>
	.era { position:absolute; inset:0; overflow:hidden; container-type:inline-size; --brag-bg:var(--accent); --brag-fg:var(--on-accent); --brag-edge:var(--paper); --brag-radius:0; --brag-skew:-10deg; }
	.card { position:absolute; inset:0; box-sizing:border-box; display:flex; flex-direction:column; gap:3cqw; padding:5cqw 5cqw 3.6cqw; background:var(--field); color:var(--on-field); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.edge { position:absolute; inset:0; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .edge { border-width:2.8cqw; background:var(--ring) border-box; }

	header { flex:none; display:flex; align-items:center; gap:3cqw; }
	.names { flex:1; min-width:0; display:flex; flex-direction:column; align-items:flex-start; }
	.chip-name { margin:0 0 -.4cqw .8cqw; padding:.6cqw 2.4cqw .5cqw 1.8cqw; background:var(--accent); color:var(--on-accent); transform:skewX(-10deg); }
	.chip-name span { display:block; transform:skewX(10deg); font-weight:700; font-style:italic; font-size:6.4cqw; line-height:1; white-space:nowrap; text-transform:uppercase; letter-spacing:.04em; }
	.name { width:100%; box-sizing:border-box; overflow:hidden; white-space:nowrap; padding-right:1.6cqw; font-weight:900; font-style:italic; font-size:17cqw; line-height:1; letter-spacing:-.01em; text-transform:uppercase; }
	.tier-emboss .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.4cqw .5cqw 0 rgb(0 0 0 / .55)); }
	.tier-gem .name { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.4cqw .5cqw 0 rgb(0 0 0 / .55)); }

	.window { flex:1; min-height:0; position:relative; margin:0 -1.8cqw 3cqw; }
	.gem-ring { position:absolute; inset:-1.3cqw; border-radius:.4cqw; background:var(--ring); }
	.keyline { position:absolute; inset:0; background:var(--stamp); }
	.photo { position:absolute; inset:1.2cqw; overflow:hidden; background:repeating-linear-gradient(135deg, rgb(255 255 255 / .05) 0 1.1cqw, transparent 1.1cqw 2.2cqw), var(--dark); }
	.tier-emboss .photo, .tier-gem .photo { box-shadow:inset .6cqw .8cqw 1cqw rgb(0 0 0 / .5); }
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }
	.roster { position:absolute; left:3cqw; right:3cqw; top:calc(var(--pennant-w) * .33 + 5cqw); bottom:8cqw; display:grid; place-items:center; container-type:size; }
	/* The slanted grade strip hangs off the window's foot, as the card's season chip does. */
	.season { position:absolute; bottom:-3.6cqw; z-index:3; height:9cqw; padding:0 2.8cqw; display:flex; align-items:center; transform:skewX(-10deg); }
	.season { left:-.4cqw; background:var(--stamp); color:#1b1d21; }
	.tier-gem .season { background:var(--holo); }
	.season > span { transform:skewX(10deg); display:flex; align-items:center; gap:1.6cqw; min-width:0; overflow:hidden; text-overflow:ellipsis; font-weight:800; font-style:italic; font-size:5.2cqw; line-height:1; text-transform:uppercase; white-space:nowrap; }
	.badge { font-size:6cqw; }

	.stats { flex:none; display:grid; grid-template-columns:repeat(4, max-content); justify-content:space-between; align-items:end; }
	.stats div { display:flex; flex-direction:column; justify-content:flex-end; gap:.9cqw; padding-left:3cqw; border-left:.6cqw solid var(--echo); }
	.stats div.lead { padding-left:0; border-left:none; }
	.stats small { font-weight:700; font-size:3.6cqw; line-height:1; letter-spacing:.05em; text-transform:uppercase; white-space:nowrap; }
	.stats b { font-weight:800; font-style:italic; font-size:8.8cqw; line-height:.8; }
	.stats .lead b { font-weight:900; font-size:14cqw; white-space:nowrap; }
	.tier-emboss .stats .lead b { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.tier-gem .stats .lead b { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; }

	footer { flex:none; display:flex; justify-content:space-between; align-items:baseline; font-weight:700; font-size:4.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; }
	footer em { font-style:normal; color:var(--echo); }
	.brand { font-style:italic; font-weight:600; letter-spacing:.03em; }
	/* The club pennant hangs where a card front keeps its team badge. */
	.pennant-slot { position:absolute; z-index:3; right:3cqw; top:2.6cqw; }
</style>
