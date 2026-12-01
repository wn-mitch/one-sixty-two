<script lang="ts">
	import { fitLine, type ShareTier } from './era.ts';

	/**
	 * The player's club as a felt pennant tacked up in the roster window: a fan's keepsake, not season data.
	 * It droops from its tack; the trim and tack take the tier's material. Eras size it with --pennant-w and
	 * recolour it with --pennant-felt, --pennant-strip and --pennant-ink when it hangs on the team colour.
	 */
	let { club, logo, tier }: { club: string; logo: string | null; tier: ShareTier } = $props();
</script>

<div class={['pennant', `tier-${tier}`]} aria-label={`${club} fan`}>
	<i class="trim" aria-hidden="true"></i>
	<i class="felt" aria-hidden="true"></i>
	<i class="header" aria-hidden="true"></i>
	<div class="face">
		{#if logo}<img src={logo} alt="" />{/if}
		<span class="club" use:fitLine={club}>{club}</span>
	</div>
	<i class="tack" aria-hidden="true"></i>
</div>

<style>
	/* Lengths are in pennant units: the pennant is 52 units long and 15 tall. */
	.pennant { --u:calc(var(--pennant-w, 44cqw) / 52); position:relative; width:calc(52 * var(--u)); height:calc(15 * var(--u)); transform:rotate(3deg); transform-origin:calc(2 * var(--u)) 20%; filter:drop-shadow(calc(.4 * var(--u)) calc(.9 * var(--u)) calc(.6 * var(--u)) rgb(0 0 0 / .5)); }
	.pennant > i { position:absolute; }
	.trim, .felt { clip-path:polygon(0 0, 100% 50%, 0 100%); }
	.trim { inset:0; background:var(--stamp); }
	.tier-gem .trim { background:var(--holo); }
	.felt { left:calc(.8 * var(--u)); top:calc(.8 * var(--u)); right:calc(2.2 * var(--u)); bottom:calc(.8 * var(--u)); background:linear-gradient(rgb(255 255 255 / .06), rgb(0 0 0 / .14)), var(--pennant-felt, var(--field)); }
	/* The sewn-on header strip down the wide end, in the club's second colour. */
	.header { left:calc(.8 * var(--u)); top:calc(.8 * var(--u)); bottom:calc(.8 * var(--u)); width:calc(3.4 * var(--u)); background:var(--pennant-strip, var(--accent)); }
	.face { position:absolute; left:calc(5.8 * var(--u)); top:0; bottom:0; width:calc(27 * var(--u)); display:flex; align-items:center; gap:calc(1.6 * var(--u)); color:var(--pennant-ink, var(--on-field)); }
	.face img { flex:none; width:calc(8.6 * var(--u)); height:calc(8.6 * var(--u)); object-fit:contain; }
	.club { flex:1; min-width:0; overflow:hidden; white-space:nowrap; font:italic 900 calc(5.6 * var(--u)) / 1 'Barlow Condensed', sans-serif; letter-spacing:.04em; text-transform:uppercase; }
	.tack { left:calc(1.1 * var(--u)); top:calc(-.6 * var(--u)); width:calc(3.2 * var(--u)); height:calc(3.2 * var(--u)); border-radius:50%; background:radial-gradient(circle at 35% 30%, #fff8 0 18%, transparent 22%), var(--stamp); box-shadow:0 calc(.3 * var(--u)) calc(.4 * var(--u)) rgb(0 0 0 / .5); }
	.tier-gem .tack { background:radial-gradient(circle at 35% 30%, #fff8 0 18%, transparent 22%), var(--holo); }
</style>
