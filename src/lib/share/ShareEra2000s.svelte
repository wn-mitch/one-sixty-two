<script lang="ts">
	import GradeBadge from '../components/GradeBadge.svelte';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts, fitLine } from './era.ts';
	import ShareFan from './ShareFan.svelte';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season as one oversized 2000s card: a team-colour rail down the left edge carrying the wordmark and
	 * season sideways, the board name and park at the top, the roster and club pennant in a square window over
	 * a stamped rule, and a boxed stat table with the record in the team colour.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const p = $derived(eraParts(model));
</script>

<div class={['era', `tier-${p.tier}`]} style={p.vars} data-share-era="2000s" data-share-tier={p.tier}>
	<div class="card">
		<aside class="rail">
			<span class="rail-brand">162-0</span>
			<span class="rail-season">{p.daily ?? 'Season'}</span>
		</aside>
		<div class="body">
			<header>
				<div class="names">
					<div class="name" use:fitLine={p.headline}>{p.headline}</div>
					<div class="team">{p.park}</div>
				</div>
			</header>

			<div class="window">
				{#if p.tier === 'gem'}<i class="gem-ring" aria-hidden="true"></i>{/if}
				<div class="photo">
					{#if p.tier === 'gem'}<i class="sheen" aria-hidden="true"></i>{/if}
					<div class="roster"><ShareFan {model} /></div>
					{#if p.club}<div class="pennant-slot"><EraPennant club={p.club} logo={p.logo} tier={p.tier} /></div>{/if}
				</div>
			</div>
			<i class="photo-rail" aria-hidden="true"></i>

			<EraBrags brags={p.brags} tier={p.tier} />

			<div class="stats">
				<div class={['lead', p.lead.value.length > 5 && 'long']} aria-label={`${p.record.wins} wins and ${p.record.losses} losses`}><small class="record-label">{p.lead.label}{#if p.grade && p.lead.graded}<span class="badge"><GradeBadge grade={p.grade} /></span>{/if}</small><b>{p.lead.value}</b></div>
				{#each p.stats as stat}<div><small>{stat.label}</small><b>{stat.value}</b></div>{/each}
			</div>

			<footer><span>Beat this at <em>162-0.dev</em></span></footer>
		</div>
	</div>
	{#if p.tier === 'emboss' || p.tier === 'gem'}<i class="edge" aria-hidden="true"></i>{/if}
</div>

<style>
	.era { position:absolute; inset:0; overflow:hidden; container-type:inline-size; --brag-bg:var(--field); --brag-edge:var(--ink); --brag-radius:0; }
	.card { position:absolute; inset:0; display:flex; background:var(--stock); color:var(--ink); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.edge { position:absolute; inset:0; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .edge { border-width:2.8cqw; background:var(--ring) border-box; }

	/* The '00s side rail: wordmark at the top, season at the foot, both read bottom to top. */
	.rail { flex:none; width:11cqw; display:flex; flex-direction:column; justify-content:space-between; align-items:center; padding:6cqw 0; box-sizing:border-box; background:var(--field); color:var(--on-field); }
	.rail span { writing-mode:vertical-rl; transform:rotate(180deg); white-space:nowrap; }
	.rail-brand { font-weight:600; font-style:italic; font-size:6.4cqw; letter-spacing:.03em; }
	.rail-season { display:flex; align-items:center; gap:1.8cqw; font-weight:800; font-size:5.6cqw; letter-spacing:.04em; text-transform:uppercase; }
	.tier-foil .rail, .tier-emboss .rail { box-shadow:inset -1cqw 0 0 var(--accent); }
	.tier-emboss .rail { background:linear-gradient(90deg, var(--field) 0 calc(100% - 1cqw), transparent 0), var(--stamp); box-shadow:none; }
	.tier-gem .rail { background:linear-gradient(90deg, var(--field) 0 calc(100% - 1cqw), transparent 0), var(--holo); }

	.body { flex:1; min-width:0; display:flex; flex-direction:column; gap:2.6cqw; padding:5cqw 5cqw 4cqw 4cqw; }
	header { flex:none; display:flex; align-items:center; gap:3cqw; }
	.names { flex:1; min-width:0; }
	.name { overflow:hidden; white-space:nowrap; font-weight:700; font-size:13cqw; line-height:1; letter-spacing:-.005em; text-transform:uppercase; color:var(--display); }
	/* The metals sit on light stock here, not a dark ground, so they carry a solid outline in the club's dark colour as '00s chrome lettering did. */
	.tier-emboss .name, .tier-gem .name { --o:.3cqw; -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(var(--o) 0 0 var(--field)) drop-shadow(calc(var(--o) * -1) 0 0 var(--field)) drop-shadow(0 var(--o) 0 var(--field)) drop-shadow(0 calc(var(--o) * -1) 0 var(--field)) drop-shadow(.3cqw .4cqw 0 var(--field)); }
	.tier-emboss .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; }
	.tier-gem .name { background:var(--holo); -webkit-background-clip:text; background-clip:text; }
	.team { margin-top:1.2cqw; overflow:hidden; text-overflow:ellipsis; font-weight:600; font-size:5cqw; line-height:1; letter-spacing:.14em; text-transform:uppercase; white-space:nowrap; }

	.window { flex:1; min-height:0; position:relative; }
	.gem-ring { position:absolute; inset:-1.3cqw; background:var(--ring); }
	.photo { position:absolute; inset:0; overflow:hidden; background:var(--dark); }
	.tier-emboss .photo, .tier-gem .photo { box-shadow:inset .6cqw .8cqw 1cqw rgb(0 0 0 / .5); }
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }
	.roster { position:absolute; inset:calc(var(--pennant-w) * .33 + 5cqw) 3cqw 3cqw; display:grid; place-items:center; container-type:size; }
	.photo-rail { flex:none; height:1.4cqw; margin-top:-1cqw; background:var(--accent); }
	.tier-foil .photo-rail, .tier-emboss .photo-rail { background:var(--stamp); }
	.tier-gem .photo-rail { background:var(--holo); }

	.stats { flex:none; display:grid; grid-template-columns:auto repeat(3, minmax(0, 1fr)); border-block:.35cqw solid var(--ink); }
	.stats div { display:flex; flex-direction:column; justify-content:flex-end; gap:.8cqw; min-width:0; padding:1.8cqw 1.8cqw 2cqw; border-left:.35cqw solid var(--ink); }
	.stats div.lead { border-left:none; background:var(--field); color:var(--on-field); }
	.stats small { font-weight:600; font-size:3cqw; line-height:1; letter-spacing:.04em; text-transform:uppercase; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
	.stats b { font-weight:600; font-size:6.6cqw; line-height:.84; }
	.stats .lead b { font-size:11cqw; white-space:nowrap; }
	.tier-emboss .stats .lead b { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; }
	.tier-gem .stats .lead b { background:var(--holo); -webkit-background-clip:text; background-clip:text; color:transparent; }

	/* The rail narrows the body, so the honour plaques set a size smaller here. */
	.body :global(.brag b) { font-size:3.5cqw; }
	.body :global(.brag small) { font-size:2.6cqw; }
	footer { flex:none; display:flex; justify-content:flex-end; align-items:baseline; gap:2cqw; font-weight:700; font-size:4.4cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
	footer em { font-style:normal; color:var(--accent-ink); }
	/* The club pennant hangs centred across the top of the roster window. */
	.pennant-slot { position:absolute; z-index:3; left:50%; top:3.4cqw; transform:translateX(-50%); }
	/* The grade rides the record it grades. */
	.record-label { display:flex; align-items:center; gap:1.6cqw; }
	.badge { font-size:5.2cqw; letter-spacing:0; }
	/* A three-digit win total is a character longer, so it sets a size smaller to keep the row on the card. */
	.stats .lead.long b { font-size:8cqw; }
</style>
