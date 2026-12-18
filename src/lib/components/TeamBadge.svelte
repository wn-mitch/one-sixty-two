<script lang="ts">
	import type { MediaManifest } from '../media/types.ts';
	import favicon from '#lib/assets/favicon.svg';
	import { shareMarkGround, THEME_FRANCHISES } from '../share/style.ts';

	/**
	 * A player's chosen club emblem beside their leaderboard name. Players without a team theme yet
	 * wear a `?` badge as a quiet nudge toward the Shop; the developer's rows wear the 162-0 mark.
	 */
	let { team = null, media = null }: { team?: string | null; media?: MediaManifest | null } = $props();
	const club = $derived(team ? THEME_FRANCHISES.find(([id]) => id === team) ?? null : null);
	const logo = $derived(club ? media?.teams[club[0]]?.logo?.url ?? null : null);
</script>

{#if team === '162-0'}
	<span class="team-badge dev" title="162-0 developer" aria-label="162-0 developer">
		<img src={favicon} alt="" width="22" height="22" />
	</span>
{:else if club && logo}
	<span
		class="team-badge has-club"
		title={club[1]}
		aria-label={club[1]}
		style:--club-ground={shareMarkGround(club[0])}
		style:--club-accent={club[3]}
	>
		<img src={logo} alt="" width="16" height="16" loading="lazy" decoding="async" />
	</span>
{:else if club}
	<span
		class="team-badge has-club fallback"
		title={club[1]}
		aria-label={club[1]}
		style:--club-ground={club[2]}
		style:--club-accent={club[3]}
	>
		{club[0]}
	</span>
{:else}
	<span class="team-badge empty" title="No club icon yet — pick a team in the Shop" aria-hidden="true">?</span>
{/if}

<style>
	.team-badge {
		flex: none;
		display: inline-grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		vertical-align: middle;
		user-select: none;
	}
	.team-badge.has-club {
		background: var(--club-ground);
		border: 1px solid color-mix(in oklch, var(--club-accent) 55%, var(--border));
		box-shadow: inset 0 1px 0 color-mix(in oklch, white 12%, transparent);
	}
	.team-badge.dev img {
		width: 22px;
		height: 22px;
		border-radius: 6px;
	}
	.team-badge img {
		width: 15px;
		height: 15px;
		object-fit: contain;
		display: block;
	}
	.team-badge.fallback {
		background: color-mix(in oklch, var(--club-ground) 72%, var(--background));
		color: #fff;
		font-size: 8px;
		font-weight: 850;
		letter-spacing: -.02em;
		line-height: 1;
	}
	.team-badge.empty {
		border: 1px dashed color-mix(in oklch, var(--muted) 45%, transparent);
		background: color-mix(in oklch, var(--background) 80%, var(--surface));
		color: var(--muted);
		font-size: 11px;
		font-weight: 800;
		line-height: 1;
	}
</style>
