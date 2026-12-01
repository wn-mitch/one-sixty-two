<script lang="ts">
	import GradeBadge from '../components/GradeBadge.svelte';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts, fitLine } from './era.ts';
	import ShareFan from './ShareFan.svelte';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season as one oversized 1980s card: pinstriped stock, the board name on a tilted pinstriped band
	 * with the park strip under it across the top, the roster in a keylined square window with the club pennant
	 * in its corner, and italic stats in a ruled panel.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const p = $derived(eraParts(model));
</script>

<div class={['era', `tier-${p.tier}`]} style={p.vars} data-share-era="1980s" data-share-tier={p.tier}>
	<div class="card">
		<header class="banner">
			<div class="band">
				<div class="name-band"><div class="name" use:fitLine={p.headline}>{p.headline}</div></div>
				<div class="team-band">{p.park}</div>
			</div>
		</header>

		<div class="window">
			{#if p.tier === 'gem'}<i class="gem-ring" aria-hidden="true"></i>{/if}
			<div class="photo">
				{#if p.tier === 'gem'}<i class="sheen" aria-hidden="true"></i>{/if}
				<div class="roster"><ShareFan {model} /></div>
				<div class="chip">{#if p.grade}<span class="badge"><GradeBadge grade={p.grade} /></span>{/if}{#if p.daily}<span>{p.daily}</span>{/if}</div>
			</div>
			{#if p.club}<div class="pennant-slot"><EraPennant club={p.club} logo={p.logo} tier={p.tier} /></div>{/if}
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
	.era { position:absolute; inset:0; overflow:hidden; container-type:inline-size; --brag-bg:var(--field); --brag-edge:var(--ink); --brag-radius:0; --brag-skew:-10deg; }
	.card { position:absolute; inset:0; box-sizing:border-box; display:flex; flex-direction:column; gap:3cqw; padding:3cqw 6cqw 4cqw; background:repeating-linear-gradient(90deg, var(--stripe) 0 .28cqw, transparent .28cqw 3.3cqw), var(--stock); color:var(--ink); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.edge { position:absolute; inset:0; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .edge { border-width:2.8cqw; background:var(--ring) border-box; }

	/* The '80s tilted name band runs off both edges, as the card's does. */
	.banner { flex:none; position:relative; height:31cqw; }
	.band { position:absolute; left:-12cqw; right:-12cqw; top:7cqw; transform:rotate(-5deg); }
	.name-band { padding:2.4cqw 18cqw 1.8cqw; background:repeating-linear-gradient(90deg, var(--stripe-field) 0 .28cqw, transparent .28cqw 3.3cqw), var(--field); color:var(--on-field); }
	.name { overflow:hidden; white-space:nowrap; padding-right:1.4cqw; font-weight:800; font-style:italic; font-size:14cqw; line-height:1; text-transform:uppercase; letter-spacing:.01em; }
	.tier-emboss .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 rgb(0 0 0 / .5)); }
	.tier-gem .name { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 rgb(0 0 0 / .5)); }
	.team-band { padding:1.2cqw 18cqw 1.3cqw; background:var(--accent); color:var(--on-accent); font-weight:700; font-style:italic; font-size:5cqw; line-height:1; letter-spacing:.1em; text-transform:uppercase; white-space:nowrap; }
	.tier-emboss .team-band, .tier-gem .team-band { border-top:.8cqw solid transparent; background:linear-gradient(var(--accent) 0 0) padding-box, var(--stamp) border-box; }

	.window { flex:1; min-height:0; position:relative; }
	.gem-ring { position:absolute; inset:-1.7cqw; border-radius:.4cqw; background:var(--ring); }
	.photo { position:absolute; inset:0; overflow:hidden; background:var(--dark); box-shadow:0 0 0 .7cqw var(--ink); }
	.tier-emboss .photo { box-shadow:0 0 0 .7cqw var(--ink), inset .6cqw .8cqw 1cqw rgb(0 0 0 / .5); }
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }
	.roster { position:absolute; left:3cqw; right:3cqw; top:calc(var(--pennant-w) * .33 + 5cqw); bottom:3cqw; display:grid; place-items:center; container-type:size; }
	.chip { position:absolute; right:0; top:0; z-index:3; display:flex; align-items:center; gap:1.6cqw; padding:1.4cqw 2.8cqw; background:var(--field); color:var(--on-field); font-weight:800; font-style:italic; font-size:4.8cqw; line-height:1; text-transform:uppercase; white-space:nowrap; }
	.badge { font-size:6cqw; }

	.stats { flex:none; display:grid; grid-template-columns:repeat(4, max-content); justify-content:space-between; align-items:end; padding:1.6cqw 2.4cqw 0; border-top:.8cqw solid var(--ink); background:var(--stock); }
	.stats div { display:flex; flex-direction:column; gap:.8cqw; padding-left:2.6cqw; border-left:.35cqw solid var(--ink); }
	.stats div.lead { padding-left:0; border-left:none; }
	.stats small { font-weight:700; font-size:3.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
	.stats b { font-weight:800; font-style:italic; font-size:9cqw; line-height:.82; }
	.stats .lead b { font-size:14cqw; white-space:nowrap; color:var(--display); }

	footer { flex:none; display:flex; justify-content:space-between; align-items:baseline; padding:0 2.4cqw; font-weight:700; font-size:4.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; }
	footer em { font-style:normal; color:var(--accent-ink); }
	.brand { font-style:italic; font-weight:600; letter-spacing:.03em; }
	/* The club pennant hangs where a card front keeps its team badge. */
	.pennant-slot { position:absolute; z-index:3; left:2.6cqw; top:2.6cqw; }
</style>
