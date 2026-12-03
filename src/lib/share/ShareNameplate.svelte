<script lang="ts">
	import { NAMEPLATE_FINISHES, type ShareStyle } from './style.ts';

	/**
	 * The player's board name stamped on a metal tag in its finish. Every length is in em, so each image sets the
	 * tag's size with its font size; the club's name is left off where the club pennant beside it already prints it.
	 */
	let { nameplate, logo, showTeam }: { nameplate: NonNullable<ShareStyle['nameplate']>; logo: string | null; showTeam: boolean } = $props();
</script>

<div class={['nameplate', `finish-${nameplate.finish}`]} data-nameplate={nameplate.finish}
	aria-label={`${nameplate.name}${nameplate.team ? `, ${nameplate.team}` : ''}, ${NAMEPLATE_FINISHES.find(entry => entry.id === nameplate.finish)?.name} nameplate`}>
	{#if logo}<img class="tag-logo" src={logo} alt="" />{/if}
	<span class="tag-name">{nameplate.name}</span>
	{#if nameplate.team && showTeam}<span class="tag-sep" aria-hidden="true">·</span><span>{nameplate.team}</span>{/if}
</div>

<style>
	.nameplate { flex:none; min-width:0; display:flex; align-items:center; gap:.41em; max-width:100%; padding:.3em .77em .3em .45em; border-radius:.27em; color:oklch(22% .02 60); font:italic 900 1em / 1 'Barlow Condensed', sans-serif; letter-spacing:.05em; text-transform:uppercase; white-space:nowrap; overflow:hidden; box-shadow:inset 0 .07em 0 rgb(255 255 255 / .55), inset 0 -.09em 0 rgb(0 0 0 / .25), 0 .18em .45em rgb(0 0 0 / .4); }
	.tag-logo { width:1.23em; height:1.23em; object-fit:contain; }
	.tag-name { overflow:hidden; text-overflow:ellipsis; }
	.tag-sep { opacity:.55; }
	.finish-gold { background:linear-gradient(105deg, #8a6a1c, #f6dc7a 22%, #b38a2a 40%, #fff1b0 55%, #a07a22 75%, #e9c766); }
	.finish-chrome { color:oklch(22% .02 255); background:linear-gradient(105deg, #6b7480, #f3f6fa 20%, #9aa3ad 42%, #fff 56%, #7e8792 78%, #d9dee4); }
	.finish-diamond { color:oklch(22% .02 255); background:repeating-linear-gradient(45deg, rgb(255 255 255 / .55) 0 .11em, transparent .11em .55em), repeating-linear-gradient(-45deg, rgb(0 0 0 / .18) 0 .11em, transparent .11em .55em), linear-gradient(105deg, #7d8590, #e7ebef 35%, #9aa2ab 60%, #f4f6f8); }
	.finish-holo { color:oklch(18% .03 300); background:repeating-linear-gradient(115deg, transparent 0 .32em, rgb(255 255 255 / .4) .32em .41em), conic-gradient(from 210deg at 30% 60%, #ff9bd2, #ffe48a, #9effc4, #8fd8ff, #c9a2ff, #ff9bd2); }
</style>
