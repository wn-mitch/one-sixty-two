<script lang="ts">
	import GradeBadge from '../components/GradeBadge.svelte';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts, fitLine } from './era.ts';
	import ShareFan from './ShareFan.svelte';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season as one oversized 1960s card: the whole frame in the team colour, the board name set huge and
	 * condensed across the top, the roster in a rounded window under the club pennant, and big
	 * stats over a ruled footer.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const p = $derived(eraParts(model));
</script>

<div class={['era', `tier-${p.tier}`]} style={p.vars} data-share-era="1960s" data-share-tier={p.tier}>
	<div class="card">
		<header>
			<div class="name" use:fitLine={p.headline}>{p.headline}</div>
			<div class="team">{p.parkLine}</div>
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

		<footer><span>Beat this at <em>162-0.dev</em></span><span class="brand">162-0</span></footer>
	</div>
	{#if p.tier === 'emboss' || p.tier === 'gem'}<i class="edge" aria-hidden="true"></i>{/if}
</div>

<style>
	.era { position:absolute; inset:0; overflow:hidden; container-type:inline-size; --brag-bg:var(--dark); --brag-edge:var(--on-field); --brag-radius:99cqw; }
	.card { position:absolute; inset:0; box-sizing:border-box; display:flex; flex-direction:column; gap:3cqw; padding:7cqw 6cqw 4.6cqw; background:var(--field); color:var(--on-field); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.edge { position:absolute; inset:0; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .edge { border-width:2.8cqw; background:var(--ring) border-box; }

	header { flex:none; }
	.name { overflow:hidden; white-space:nowrap; font-weight:800; font-size:17cqw; line-height:.9; letter-spacing:-.005em; text-transform:uppercase; }
	.tier-emboss .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 rgb(0 0 0 / .5)); }
	.tier-gem .name { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.35cqw .45cqw 0 rgb(0 0 0 / .5)); }
	.team { margin-top:1.6cqw; overflow:hidden; text-overflow:ellipsis; font-weight:700; font-size:5.2cqw; line-height:1; letter-spacing:.12em; text-transform:uppercase; white-space:nowrap; }

	.window { flex:1; min-height:0; position:relative; }
	.gem-ring { position:absolute; inset:-1.3cqw; border-radius:3.9cqw; background:var(--ring); }
	.photo { position:absolute; inset:0; overflow:hidden; border-radius:2.6cqw; border:.9cqw solid transparent; background:linear-gradient(var(--dark) 0 0) padding-box, var(--stamp) border-box; }
	.tier-emboss .photo { box-shadow:inset .6cqw .8cqw 1cqw rgb(0 0 0 / .5); }
	.tier-gem .photo { background:linear-gradient(var(--dark) 0 0) padding-box, var(--holo) border-box; }
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }
	.roster { position:absolute; left:3cqw; right:3cqw; top:calc(var(--pennant-w) * .33 + 5cqw); bottom:4cqw; display:grid; place-items:center; container-type:size; }

	.stats { flex:none; display:grid; grid-template-columns:repeat(4, max-content); justify-content:space-between; align-items:end; gap:0 3cqw; }
	.stats div { display:flex; flex-direction:column; gap:.9cqw; }
	.stats small { font-weight:700; font-size:3.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
	.stats b { font-weight:800; font-size:9.4cqw; line-height:.8; }
	.stats .lead b { font-size:15cqw; white-space:nowrap; }
	.tier-emboss .stats .lead b, .tier-gem .stats .lead b { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.tier-gem .stats .lead b { background:var(--holo); -webkit-background-clip:text; background-clip:text; }

	footer { flex:none; display:flex; justify-content:space-between; align-items:baseline; padding-top:1.8cqw; border-top:.5cqw solid var(--on-field); font-weight:700; font-size:4.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; }
	footer em { font-style:normal; color:var(--echo); }
	.brand { font-style:italic; font-weight:600; letter-spacing:.03em; }
	/* The club pennant hangs centred across the top of the roster window. */
	.pennant-slot { position:absolute; z-index:3; left:50%; top:3.4cqw; transform:translateX(-50%); }
	/* The grade rides the record it grades. */
	.record-label { display:flex; align-items:center; gap:1.6cqw; }
	.badge { font-size:5.2cqw; letter-spacing:0; }
	/* A three-digit win total is a character longer, so it sets a size smaller to keep the row on the card. */
	.stats .lead.long b { font-size:10.4cqw; }
</style>
