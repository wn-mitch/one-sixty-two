<script lang="ts">
	import GradeBadge from '../components/GradeBadge.svelte';
	import EraBrags from './EraBrags.svelte';
	import EraPennant from './EraPennant.svelte';
	import { eraParts, fitLine } from './era.ts';
	import ShareFan from './ShareFan.svelte';
	import type { ShareRenderModel } from './types.ts';

	/**
	 * The season as one oversized 1950s card: a ruled stock border, the board name in italic serif on the
	 * octagonal plaque at the top, the roster behind a hairlined window with the club pennant and season tab,
	 * and serif stats between hairline rules.
	 */
	let { model }: { model: ShareRenderModel } = $props();
	const p = $derived(eraParts(model));
</script>

<div class={['era', `tier-${p.tier}`]} style={p.vars} data-share-era="1950s" data-share-tier={p.tier}>
	<div class="card">
		<i class="rule" aria-hidden="true"></i>
		<header class="plate">
			<i class="plate-edge" aria-hidden="true"></i><i class="plate-stamp" aria-hidden="true"></i><i class="plate-inner" aria-hidden="true"></i>
			<div class="name" use:fitLine={p.headline}>{p.headline}</div>
			<div class="team"><i aria-hidden="true"></i><span>{p.park}</span><i aria-hidden="true"></i></div>
		</header>

		<div class="window">
			{#if p.tier === 'gem'}<i class="gem-ring" aria-hidden="true"></i>{/if}
			<div class="photo">
				<i class="hairline" aria-hidden="true"></i>
				{#if p.tier === 'gem'}<i class="sheen" aria-hidden="true"></i>{/if}
				<div class="roster"><ShareFan {model} /></div>
				{#if p.club}<div class="pennant-slot"><EraPennant club={p.club} logo={p.logo} tier={p.tier} /></div>{/if}
				<div class="tab">{#if p.grade}<span class="badge"><GradeBadge grade={p.grade} /></span>{/if}{#if p.daily}<span>{p.daily}</span>{/if}</div>
			</div>
		</div>

		<EraBrags brags={p.brags} tier={p.tier} />

		<div class="stats">
			<div class="lead" aria-label={`${p.record.wins} wins and ${p.record.losses} losses`}><small>Final record</small><b>{p.record.wins}–{p.record.losses}</b></div>
			{#each p.stats as stat}<div><small>{stat.label}</small><b>{stat.value}</b></div>{/each}
		</div>

		<footer><span class="brand">162-0</span><span>Beat this at <em>162-0.dev</em></span></footer>
	</div>
	{#if p.tier !== 'foil'}<i class="edge" aria-hidden="true"></i>{/if}
</div>

<style>
	.era { position:absolute; inset:0; overflow:hidden; container-type:inline-size; }
	.card { position:absolute; inset:0; box-sizing:border-box; display:flex; flex-direction:column; gap:2.6cqw; padding:6cqw 6cqw 4.4cqw; background:var(--stock); color:var(--ink); font-family:'Barlow Condensed', sans-serif; font-variant-numeric:tabular-nums; }
	.rule { position:absolute; inset:2.2cqw; border:.35cqw solid var(--ink); border-radius:1cqw; }
	.edge { position:absolute; inset:0; pointer-events:none; border:1.6cqw solid transparent; background:var(--stamp) border-box; -webkit-mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); mask:linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0); }
	.tier-gem .edge { border-width:2.8cqw; background:var(--ring) border-box; }

	/* The '50s octagonal plaque: field, a stamped hairline, field again, all with clipped corners. */
	.plate { flex:none; position:relative; align-self:center; width:84cqw; box-sizing:border-box; padding:3.4cqw 6cqw 3.2cqw; text-align:center; color:var(--on-field); }
	.plate > i { position:absolute; }
	.plate-edge { inset:0; background:var(--field); clip-path:polygon(3cqw 0, calc(100% - 3cqw) 0, 100% 3cqw, 100% calc(100% - 3cqw), calc(100% - 3cqw) 100%, 3cqw 100%, 0 calc(100% - 3cqw), 0 3cqw); }
	.plate-stamp { inset:1cqw; background:var(--stamp); clip-path:polygon(2.4cqw 0, calc(100% - 2.4cqw) 0, 100% 2.4cqw, 100% calc(100% - 2.4cqw), calc(100% - 2.4cqw) 100%, 2.4cqw 100%, 0 calc(100% - 2.4cqw), 0 2.4cqw); }
	.tier-gem .plate-stamp { background:var(--ring); }
	.plate-inner { inset:1.5cqw; background:var(--field); clip-path:polygon(2.1cqw 0, calc(100% - 2.1cqw) 0, 100% 2.1cqw, 100% calc(100% - 2.1cqw), calc(100% - 2.1cqw) 100%, 2.1cqw 100%, 0 calc(100% - 2.1cqw), 0 2.1cqw); }
	.name { position:relative; overflow:hidden; white-space:nowrap; padding:0 1cqw .6cqw; font:italic 700 11.5cqw / 1.05 'Roboto Serif', serif; letter-spacing:-.01em; }
	.tier-emboss .name, .tier-gem .name { background:var(--stamp); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(.3cqw .4cqw 0 rgb(0 0 0 / .5)); }
	.tier-gem .name { background:var(--holo); -webkit-background-clip:text; background-clip:text; }
	.team { position:relative; margin-top:.8cqw; display:flex; align-items:center; justify-content:center; gap:2cqw; font-weight:700; font-size:4.2cqw; line-height:1; letter-spacing:.18em; text-transform:uppercase; white-space:nowrap; }
	.team i { flex:none; width:5cqw; height:.35cqw; background:currentColor; }

	.window { flex:1; min-height:0; position:relative; }
	.gem-ring { position:absolute; inset:-1.3cqw; border-radius:1.6cqw; background:var(--ring); }
	.photo { position:absolute; inset:0; overflow:hidden; border-radius:.8cqw; background:var(--field); }
	.tier-emboss .photo, .tier-gem .photo { box-shadow:inset .6cqw .8cqw 1cqw rgb(0 0 0 / .45), inset -.4cqw -.5cqw .6cqw rgb(255 255 255 / .35); }
	.hairline { position:absolute; inset:1.4cqw; z-index:1; border:.3cqw solid rgb(255 255 255 / .9); border-radius:.4cqw; pointer-events:none; }
	.sheen { position:absolute; inset:0; z-index:2; pointer-events:none; background:linear-gradient(118deg, transparent 32%, rgb(255 255 255 / .16) 44%, rgb(180 230 255 / .1) 50%, transparent 60%); mix-blend-mode:screen; }
	.roster { position:absolute; left:3cqw; right:3cqw; top:calc(var(--pennant-w) * .33 + 5cqw); bottom:4cqw; display:grid; place-items:center; container-type:size; }
	.tier-gem .tab { background:var(--holo); }
	.tab { position:absolute; right:0; top:0; z-index:3; display:flex; align-items:center; gap:1.6cqw; padding:1.6cqw 3cqw 1.8cqw 3.4cqw; border-bottom-left-radius:2.2cqw; background:var(--stamp); color:#1b1d21; font-weight:800; font-size:4.6cqw; line-height:1; text-transform:uppercase; letter-spacing:.04em; white-space:nowrap; }
	.badge { font-size:6.4cqw; }

	.stats { flex:none; display:grid; grid-template-columns:repeat(4, max-content); justify-content:space-between; align-items:end; }
	.stats div { display:flex; flex-direction:column; gap:.9cqw; min-width:0; padding-left:2.6cqw; border-left:.3cqw solid var(--ink); }
	.stats div.lead { padding-left:0; border-left:none; }
	.stats small { font-weight:700; font-size:3.4cqw; line-height:1; letter-spacing:.07em; text-transform:uppercase; white-space:nowrap; }
	.stats b { font:700 7.4cqw / .86 'Roboto Serif', serif; letter-spacing:-.02em; }
	.stats .lead b { font-size:12.5cqw; color:var(--display); white-space:nowrap; }

	footer { flex:none; display:flex; justify-content:space-between; align-items:baseline; padding-top:2cqw; border-top:.3cqw solid var(--ink); font-weight:700; font-size:4.6cqw; line-height:1; letter-spacing:.06em; text-transform:uppercase; }
	footer em { font-style:normal; color:var(--accent-ink); }
	.brand { font-style:italic; font-weight:600; letter-spacing:.03em; }
	/* The club pennant hangs where a card front keeps its team badge. */
	.pennant-slot { position:absolute; z-index:3; left:3.6cqw; top:3cqw; }
</style>
