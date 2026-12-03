<script lang="ts">
	import GradeBadge from '../components/GradeBadge.svelte';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts, fitLine } from './era.ts';
	import ShareFan from './ShareFan.svelte';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season as one oversized 2020s card: a near-black ground, the board name over a slashed team row at the
	 * top, the roster in a window with a clipped corner, the club pennant across its top, and
	 * three angled stat tiles with the record on the team colour.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const p = $derived(eraParts(model));
</script>

<div class={['era', `tier-${p.tier}`]} style={p.vars} data-share-era="2020s" data-share-tier={p.tier}>
	<div class="card">
		<header>
			<div class="name" use:fitLine={p.headline}>{p.headline}</div>
			<div class="team"><i aria-hidden="true"></i><span>{p.parkLine}</span></div>
		</header>

		<div class="window">
			{#if p.tier === 'gem'}<i class="gem-ring" aria-hidden="true"></i>{/if}
			<div class="photo">
				{#if p.tier === 'gem'}<i class="sheen" aria-hidden="true"></i>{/if}
				<div class="roster"><ShareFan {model} /></div>
				{#if p.club}<div class="pennant-slot"><EraPennant club={p.club} logo={p.logo} tier={p.tier} /></div>{/if}
			</div>
		</div>

		<EraBrags brags={p.brags} tier={p.tier} />

		<div class="stats">
			<div class={['lead', p.lead.value.length > 5 && 'long']} aria-label={`${p.record.wins} wins and ${p.record.losses} losses`}><small class="record-label">{p.lead.label}{#if p.grade && p.lead.graded}<span class="badge"><GradeBadge grade={p.grade} /></span>{/if}</small><b>{p.lead.value}</b></div>
			{#each p.stats as stat}<div><small>{stat.label}</small><b>{stat.value}</b></div>{/each}
		</div>

		<footer><span class="brand-lead">162-0</span><span>Beat this at <em>162-0.dev</em></span></footer>
	</div>
	{#if p.tier === 'emboss' || p.tier === 'gem'}<i class="edge" aria-hidden="true"></i>{/if}
</div>

<style>
	.era { position:absolute; inset:0; overflow:hidden; container-type:inline-size; --brag-bg:var(--raised); --brag-fg:var(--paper); --brag-edge:var(--tint-dark); --brag-radius:0; --brag-skew:-12deg; }
	.card { position:absolute; inset:0; box-sizing:border-box; display:flex; flex-direction:column; gap:2.8cqw; padding:6cqw 4.4cqw 3.8cqw; background:var(--dark); color:var(--paper); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.edge { position:absolute; inset:0; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .edge { border-width:2.8cqw; background:var(--ring) border-box; }

	header { flex:none; }
	.name { overflow:hidden; white-space:nowrap; padding-right:1cqw; font-weight:800; font-size:15cqw; line-height:.95; text-transform:uppercase; letter-spacing:-.01em; }
	.tier-foil .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.tier-emboss .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 var(--field)); }
	.tier-gem .name { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 var(--field)); }
	.team { margin-top:1.6cqw; display:flex; align-items:center; gap:2cqw; max-width:100%; overflow:hidden; text-overflow:ellipsis; font-weight:700; font-size:5cqw; line-height:1; letter-spacing:.12em; text-transform:uppercase; white-space:nowrap; }
	.team i { flex:none; width:6cqw; height:1.3cqw; background:var(--tint-dark); transform:skewX(-30deg); }

	/* The '20s window: its bottom-right corner sliced off, the roster kept clear of the cut. */
	.window { flex:1; min-height:0; position:relative; }
	.gem-ring { position:absolute; inset:-1.3cqw; background:var(--ring); clip-path:polygon(0 0, 100% 0, 100% calc(100% - 12.3cqw), calc(100% - 19.5cqw) 100%, 0 100%); }
	.photo { position:absolute; inset:0; overflow:hidden; background:repeating-linear-gradient(135deg, rgb(255 255 255 / .05) 0 1.1cqw, transparent 1.1cqw 2.2cqw), var(--raised); clip-path:polygon(0 0, 100% 0, 100% calc(100% - 12cqw), calc(100% - 19cqw) 100%, 0 100%); }
	.tier-foil .photo, .tier-emboss .photo { border-top:1.2cqw solid transparent; background:repeating-linear-gradient(135deg, rgb(255 255 255 / .05) 0 1.1cqw, transparent 1.1cqw 2.2cqw) padding-box, linear-gradient(var(--raised) 0 0) padding-box, var(--stamp) border-box; }
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }
	.roster { position:absolute; left:3cqw; right:3cqw; top:calc(var(--pennant-w) * .33 + 5cqw); bottom:11cqw; display:grid; place-items:center; container-type:size; }

	.stats { flex:none; display:grid; grid-template-columns:auto repeat(3, minmax(0, 1fr)); gap:1.4cqw; }
	.stats div { display:flex; flex-direction:column; justify-content:flex-end; gap:.8cqw; min-width:0; padding:1.8cqw 1.8cqw 2cqw; background:var(--raised); clip-path:polygon(0 0, calc(100% - 2.6cqw) 0, 100% 2.6cqw, 100% 100%, 0 100%); }
	.stats div.lead { background:var(--field); color:var(--on-field); }
	.tier-gem .stats div.lead { background:linear-gradient(var(--field) 0 0) padding-box, var(--holo) border-box; border-bottom:1cqw solid transparent; }
	.stats small { font-weight:700; font-size:3.1cqw; line-height:1; letter-spacing:.03em; text-transform:uppercase; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
	.stats b { font-weight:800; font-size:6.6cqw; line-height:.82; }
	.stats .lead b { font-size:11.5cqw; white-space:nowrap; }
	.tier-emboss .stats .lead b { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }

	footer { flex:none; display:flex; justify-content:space-between; align-items:baseline; gap:2cqw; font-weight:700; font-size:4.4cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; color:var(--muted-dark); }
	footer span:first-child { min-width:0; overflow:hidden; text-overflow:ellipsis; }
	footer em { font-style:normal; color:var(--tint-dark); }
	.brand-lead { font-style:italic; font-weight:600; letter-spacing:.03em; color:var(--paper); }
	/* The club pennant hangs centred across the top of the roster window. */
	.pennant-slot { position:absolute; z-index:3; left:50%; top:3.4cqw; transform:translateX(-50%); }
	/* The grade rides the record it grades. */
	.record-label { display:flex; align-items:center; gap:1.6cqw; }
	.badge { font-size:5.2cqw; letter-spacing:0; }
	/* A three-digit win total is a character longer, so it sets a size smaller to keep the row on the card. */
	.stats .lead.long b { font-size:8.2cqw; }
</style>
