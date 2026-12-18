<script lang="ts">
	import { fitLine, type ShareTier } from './era.ts';

	/**
	 * The player's club as a felt pennant tacked up in the roster window: a fan's keepsake, not season data.
	 * The felt takes the club's second colour and its header strip the first, so it reads on the dark window;
	 * the piping and tack take the tier's material. Eras size it with --pennant-w and recolour it with
	 * --pennant-felt, --pennant-strip and --pennant-ink when it hangs on the club's second colour.
	 */
	let { club, logo, tier }: { club: string; logo: string | null; tier: ShareTier } = $props();
</script>

<div class={['pennant', `tier-${tier}`]} aria-label={`${club} fan`}>
	<i class="trim" aria-hidden="true"></i>
	<i class="felt" aria-hidden="true"></i>
	<div class="face">
		{#if logo}<img src={logo} alt="" />{/if}
		<span class="club" use:fitLine={club}>{club}</span>
	</div>
	<i class="tack" aria-hidden="true"></i>
</div>

<style>
	/*
	 * Lengths are in pennant units: the pennant is 52 units long and 15 tall. The felt is the trim's triangle
	 * pulled in by one even width, T, on every side: its corners move in by 1.155T and its point by 7T.
	 */
	.pennant { --u:calc(var(--pennant-w, 44cqw) / 52); --t:calc(.7 * var(--u)); position:relative; width:calc(52 * var(--u)); height:calc(15 * var(--u)); filter:drop-shadow(0 calc(.8 * var(--u)) calc(.8 * var(--u)) rgb(0 0 0 / .55)); }
	.pennant > i { position:absolute; }
	.trim { inset:0; clip-path:polygon(0 0, 100% 50%, 0 100%); background:var(--stamp); }
	.tier-gem .trim { background:var(--holo); }
	/* The felt, with the sewn header strip down its wide end in the club's main colour. */
	.felt { inset:0; clip-path:polygon(var(--t) calc(1.155 * var(--t)), calc(100% - 7 * var(--t)) 50%, var(--t) calc(100% - 1.155 * var(--t))); background:linear-gradient(rgb(255 255 255 / .1), rgb(0 0 0 / .18)), linear-gradient(90deg, var(--pennant-strip, var(--field)) 0 calc(4.6 * var(--u)), transparent 0), var(--pennant-felt, var(--accent)); }
	.face { position:absolute; left:calc(6.6 * var(--u)); top:0; bottom:0; width:calc(29 * var(--u)); display:flex; align-items:center; gap:calc(1.4 * var(--u)); color:var(--pennant-ink, var(--on-accent)); }
	.face img { flex:none; width:calc(8 * var(--u)); height:calc(8 * var(--u)); padding:calc(.7 * var(--u)); border-radius:calc(1.3 * var(--u)); background:var(--mark-ground); object-fit:contain; }
	.club { flex:1; min-width:0; overflow:hidden; white-space:nowrap; font:italic 900 calc(6 * var(--u)) / 1 'Barlow Condensed', sans-serif; letter-spacing:.04em; text-transform:uppercase; }
	.tack { left:calc(1.2 * var(--u)); top:calc(-.9 * var(--u)); width:calc(2.6 * var(--u)); height:calc(2.6 * var(--u)); border-radius:50%; background:radial-gradient(circle at 35% 30%, #fff8 0 18%, transparent 22%), var(--stamp); box-shadow:0 calc(.3 * var(--u)) calc(.4 * var(--u)) rgb(0 0 0 / .5); }
	.tier-gem .tack { background:radial-gradient(circle at 35% 30%, #fff8 0 18%, transparent 22%), var(--holo); }
</style>
