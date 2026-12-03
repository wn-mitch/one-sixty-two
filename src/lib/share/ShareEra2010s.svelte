<script lang="ts">
	import GradeBadge from '../components/GradeBadge.svelte';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts, fitLine } from './era.ts';
	import ShareFan from './ShareFan.svelte';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season as one oversized 2010s card: a full-bleed window holding the roster, the board name on a notched
	 * team-colour tab across the top, the club pennant across its top, and big stats on the
	 * team colour below.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const p = $derived(eraParts(model));
</script>

<div class={['era', `tier-${p.tier}`]} style={p.vars} data-share-era="2010s" data-share-tier={p.tier}>
	<div class="card">
		<header class="tab">
			<div class="name" use:fitLine={p.headline}>{p.headline}</div>
			<div class="team">{p.parkLine}</div>
		</header>

		<div class="window">
			<div class="photo">
				{#if p.tier === 'gem'}<i class="sheen" aria-hidden="true"></i>{/if}
				<div class="roster"><ShareFan {model} /></div>
				{#if p.club}<div class="pennant-slot"><EraPennant club={p.club} logo={p.logo} tier={p.tier} /></div>{/if}
			</div>
			<i class="ring" aria-hidden="true"></i>
		</div>

		<div class="lower">
			<EraBrags brags={p.brags} tier={p.tier} />
			<div class="stats">
				<div class={['lead', p.lead.value.length > 5 && 'long']} aria-label={`${p.record.wins} wins and ${p.record.losses} losses`}><small class="record-label">{p.lead.label}{#if p.grade && p.lead.graded}<span class="badge"><GradeBadge grade={p.grade} /></span>{/if}</small><b>{p.lead.value}</b></div>
				{#each p.stats as stat}<div><small>{stat.label}</small><b>{stat.value}</b></div>{/each}
			</div>
			<footer><span>Beat this at <em>162-0.dev</em></span><span class="brand">162-0</span></footer>
		</div>
	</div>
	{#if p.tier === 'emboss' || p.tier === 'gem'}<i class="edge" aria-hidden="true"></i>{/if}
</div>

<style>
	.era { position:absolute; inset:0; overflow:hidden; container-type:inline-size; --brag-bg:var(--dark); --brag-edge:var(--echo); --brag-radius:.6cqw; }
	.card { position:absolute; inset:0; display:flex; flex-direction:column; background:var(--field); color:var(--on-field); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.edge { position:absolute; inset:0; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .edge { border-width:2.8cqw; background:var(--ring) border-box; }

	/* The '10s identity tab, notched on its right edge, here at the top of the frame. */
	.tab { flex:none; align-self:flex-start; min-width:60cqw; max-width:92cqw; box-sizing:border-box; padding:6cqw 9cqw 2.6cqw 5cqw; background:var(--field); clip-path:polygon(0 0, 100% 0, calc(100% - 5cqw) 100%, 0 100%); }
	.name { overflow:hidden; white-space:nowrap; padding-right:1cqw; font-weight:800; font-size:14cqw; line-height:.95; text-transform:uppercase; letter-spacing:-.005em; }
	.tier-emboss .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 rgb(0 0 0 / .5)); }
	.tier-gem .name { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 rgb(0 0 0 / .5)); }
	.team { margin-top:1.4cqw; overflow:hidden; text-overflow:ellipsis; font-weight:700; font-size:5cqw; line-height:1; letter-spacing:.1em; text-transform:uppercase; white-space:nowrap; color:var(--echo); }

	.window { flex:1; min-height:0; position:relative; }
	.photo { position:absolute; inset:0; overflow:hidden; background:var(--dark); }
	.ring { position:absolute; left:0; right:0; bottom:-1.8cqw; height:1.8cqw; z-index:2; background:var(--accent); }
	.tier-foil .ring, .tier-emboss .ring { background:var(--stamp); }
	.tier-gem .ring { background:var(--ring); height:2.4cqw; bottom:-2.4cqw; }
	.tier-emboss .photo, .tier-gem .photo { box-shadow:inset 0 .8cqw 1.2cqw rgb(0 0 0 / .5); }
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }
	.roster { position:absolute; left:4cqw; right:4cqw; top:calc(var(--pennant-w) * .33 + 5cqw); bottom:4cqw; display:grid; place-items:center; container-type:size; }

	.lower { flex:none; display:flex; flex-direction:column; gap:3cqw; padding:5cqw 5cqw 3.6cqw; }
	.stats { display:grid; grid-template-columns:repeat(4, max-content); justify-content:space-between; align-items:end; }
	.stats div { display:flex; flex-direction:column; justify-content:flex-end; gap:.9cqw; padding-left:3cqw; border-left:.5cqw solid var(--echo); }
	.stats div.lead { padding-left:0; border-left:none; }
	.stats small { font-weight:700; font-size:3.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
	.stats b { font-weight:800; font-size:8.8cqw; line-height:.8; }
	.stats .lead b { font-size:14cqw; white-space:nowrap; }
	.tier-emboss .stats .lead b { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.tier-gem .stats .lead b { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; }

	footer { display:flex; justify-content:space-between; align-items:baseline; font-weight:700; font-size:4.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; }
	footer em { font-style:normal; color:var(--echo); }
	.brand { font-style:italic; font-weight:600; letter-spacing:.03em; }
	/* The club pennant hangs centred across the top of the roster window. */
	.pennant-slot { position:absolute; z-index:3; left:50%; top:3.4cqw; transform:translateX(-50%); }
	/* The grade rides the record it grades. */
	.record-label { display:flex; align-items:center; gap:1.6cqw; }
	.badge { font-size:5.2cqw; letter-spacing:0; }
	/* A three-digit win total is a character longer, so it sets a size smaller to keep the row on the card. */
	.stats .lead.long b { font-size:10.9cqw; }
</style>
