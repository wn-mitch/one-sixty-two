<script lang="ts">
	import { onMount, tick } from 'svelte';
	import CardReview from '../cards/CardReview.svelte';
	import Card from '../cards/Card.svelte';
	import InspectionBack from '../cards/InspectionBack.svelte';
	import type { CardViewModel } from '../cards/view-model.ts';
	import { challengeSeriesPath, type Challenge } from '../game/challenge.ts';
	import { createResultsModel } from '../game/results-model.ts';
	import { encodeReplay } from '../game/share.ts';
	import { seriesHash } from '../game/replay-link.ts';
	import type { Draft, Manifest, Profile } from '../game/types.ts';
	import { loadMedia } from '../media/client.ts';
	import type { MediaManifest } from '../media/types.ts';
	import type { WarRankings } from '../rankings/types.ts';
	import { createShareRenderModel } from '../share/model.ts';
	import { resolveShareStyle } from '../share/style.ts';
	import { shopState } from '../cosmetics/store.svelte.ts';
	import type { ShareAction, ShareFormat, SharePublication, ShareRenderModel } from '../share/types.ts';
	import type { SeasonResult } from '../sim/types.ts';
	import type { NewCard, NewSticker } from '../collection/collection.ts';
	import type { SeasonReward } from '../cosmetics/ledger.ts';
	import ResultsReward from './ResultsReward.svelte';
	import ResultsScoreboard from './ResultsScoreboard.svelte';
	import ResultsCollection from './ResultsCollection.svelte';
	import ResultsGrades from './ResultsGrades.svelte';
	import DailyStandings from './DailyStandings.svelte';
	import DailyBoardEntry from './DailyBoardEntry.svelte';
	import StadiumStandings from './StadiumStandings.svelte';
	import type { StadiumStandingsView } from '../game/stadium-standings.ts';
	import type { DailyStandingsView } from '../game/standings.ts';
	import SeasonClipping from './SeasonClipping.svelte';
	import { phraseBand, pickSeasonPhrase } from '../news/phrases.ts';
	import { draftGrade, expectedWins, gradeRange, seasonGrade } from '../game/grade.ts';
	import { loadCardValues, scoutingReport, type ScoutingReport } from '../game/scouting.ts';
	import { replayInput } from '../game/draft.ts';
	import SeasonCalendar from './SeasonCalendar.svelte';
	import ResultsAwards from './ResultsAwards.svelte';
	import ResultsHand from './ResultsHand.svelte';
	import ResultsScouting from './ResultsScouting.svelte';
	import SeasonMoments from './SeasonMoments.svelte';
	import ShareBlock from './ShareBlock.svelte';
	import SeasonTotals from './SeasonTotals.svelte';
	import { dailyLabel } from '../game/daily.ts';
	import { theme as themeOf } from '../game/themes.ts';
	import { countUp } from './count-up.ts';

	interface Props {
		result: SeasonResult;
		draft: Draft;
		profiles: Profile[];
		manifest: Manifest;
		rankings: WarRankings | null;
		rankingLoading: boolean;
		rankingError: boolean;
		onNew: () => void;
		/** Today's daily or event still to play: Results offers it in place of New draft, which returns once both are done. */
		nextPlay?: { label: string; summary?: string; onPlay: () => void } | null;
		onShare: (action: ShareAction, format: ShareFormat, model: ShareRenderModel) => void;
		publication: SharePublication | null;
		sharing: boolean;
		shareStatus: string;
		manualLink?: string;
		/** A friend's season this draft was started to answer; the page then leads with the series. */
		challenge?: Challenge | null;
		/** Stickers this season earned for the first time. */
		newStickers?: readonly NewSticker[];
		/** Player-seasons this season added to the collection for the first time. */
		newCards?: readonly NewCard[];
		/** Tokens this season's save just granted; null or zero when nothing new was earned. */
		reward?: SeasonReward | null;
		/** Only an own season participates in earned-token feedback. */
		ownSeason?: boolean;
		/** Where this device's daily run stands among the day's runs, once the standings answer. */
		dailyStandings?: DailyStandingsView | null;
		/** Where this own season stands among every run at its home park, once the server answers. */
		stadiumStandings?: StadiumStandingsView | null;
		/** Asks for a board name on this device's daily run. */
		onDailyName?: (name: string) => Promise<void>;
	}

	let {
		result,
		draft,
		profiles,
		manifest,
		rankings,
		rankingLoading,
		rankingError,
		onNew,
		nextPlay = null,
		onShare,
		publication,
		sharing,
		shareStatus,
		manualLink,
		challenge = null,
		newStickers = [],
		newCards = [],
		reward = null,
		ownSeason = false,
		dailyStandings = null,
		stadiumStandings = null,
		onDailyName
	}: Props = $props();
	const uid = $props.id();
	const playedEvent = $derived(draft.theme ? themeOf(draft.theme) : null);
	const grade = $derived(seasonGrade(result.wins, result.losses));
	// Head-to-head setup opens with this team already in place; only the opponent is left to choose.
	const headToHeadHref = $derived(`/seasons${seriesHash({
		'team-a': { link: `/#replay=${encodeReplay(draft)}`, name: `${result.wins}–${result.losses} team` },
		'team-b': { link: '', name: '' }
	})}`);
	const parkName = $derived(manifest.stadiums.find(stadium => stadium.ref.id === draft.homeStadium?.id)?.name ?? null);
	const runDifference = $derived(result.runsFor - result.runsAgainst);
	const expected = $derived(expectedWins(draft.picks.map(pick => profiles.find(profile => profile.seasonId === pick.seasonId) ?? {})));
	const rosterGrade = $derived(expected === null ? null : draftGrade(expected));
	const phrase = $derived(grade ? pickSeasonPhrase(phraseBand(grade, result.wins, result.losses), expected === null ? null : result.wins - expected, result.seed) : null);
	const challengeVerdict = $derived(challenge
		? result.wins > challenge.wins ? 'You beat their record.' : result.wins === challenge.wins ? 'You matched their record.' : 'You fell short of their record.'
		: '');

	// The scouting grade needs every offered card's value; it appears once they arrive.
	let scouting = $state.raw<ScoutingReport | null>(null);
	$effect(() => {
		const [source, data] = [draft, manifest];
		scouting = null;
		let current = true;
		void loadCardValues(data)
			.then(values => { if (current) scouting = scoutingReport(replayInput(source), data, values); })
			.catch(() => undefined);
		return () => { current = false; };
	});

	let media = $state.raw<MediaManifest | null>(null);
	let mediaUnavailable = $state(false);
	let inspectedSeasonId = $state<string | null>(null);
	let inspectionTrigger: HTMLButtonElement | null = null;
	// The inspected card exists only raised over the page; it flies from, and lands back on, the card that opened it.
	let inspectionOpened = $state(false);
	let inspectionSource = $state<HTMLElement | null>(null);
	let turned = $state(true);
	let textBack = $state(false);
	let selectedMode = $state<'simulated' | 'actual'>('simulated');
	let handDirection = $state<-1 | 1>(1);
	let resultsHeading = $state<HTMLHeadingElement>();
	const resultsReviewId = 'results-card-review';

	let resultsModel = $derived(createResultsModel({ result, draft, profiles, manifest, rankings }));
	// Only the player's own season wears their share style; it matches what `publishSeason` draws.
	let shareStyle = $derived(ownSeason ? resolveShareStyle(shopState.snapshot?.shareStyle, shopState.snapshot?.tagName, media) : null);
	// An era look prints only the Cards layout, so the quick share uses it whenever one is equipped.
	let quickFormat = $derived<ShareFormat>(shareStyle?.era ? 'fan' : 'field');
	let shareModel = $derived(createShareRenderModel({ result, draft, profiles, manifest, media, rankings, scouting: scouting?.label, style: shareStyle }));
	let cardViews = $derived<ReadonlyMap<string, CardViewModel>>(
		new Map(shareModel.cards.map((entry) => [entry.seasonId, entry.card]))
	);
	let inspectedCard = $derived(
		inspectedSeasonId
			? resultsModel.cards.find((card) => card.seasonId === inspectedSeasonId) ?? null
			: null
	);
	let inspectedView = $derived(inspectedSeasonId ? cardViews.get(inspectedSeasonId) ?? null : null);

	function jumpTo(id: string): void {
		const heading = document.getElementById(id);
		heading?.focus({ preventScroll: true });
		heading?.scrollIntoView({ block: 'start' });
	}
	async function inspectCard(seasonId: string, trigger: HTMLButtonElement): Promise<void> {
		if (!resultsModel.cards.some((card) => card.seasonId === seasonId) || !cardViews.has(seasonId)) return;
		if (inspectedSeasonId !== seasonId) {
			turned = true;
			textBack = false;
			selectedMode = 'simulated';
		}
		inspectionTrigger = trigger;
		inspectionSource = trigger;
		inspectedSeasonId = seasonId;
		inspectionOpened = true;
		await tick();
		document.querySelector<HTMLButtonElement>(`#${resultsReviewId} .reader-return`)?.focus({ preventScroll: true });
	}

	/** The full hand in draft order, so the raised card steps through every player. */
	const handOrder = $derived(resultsModel.cards.filter(card => cardViews.has(card.seasonId)).sort((a, b) => a.pickNumber - b.pickNumber));
	const handIndex = $derived(handOrder.findIndex(card => card.seasonId === inspectedSeasonId));

	function handOffset(index: number): number {
		const length = handOrder.length;
		const offset = (index - handIndex + length) % length;
		return offset > length / 2 ? offset - length : offset;
	}
	function noCardDetails(): void {}

	async function selectHand(index: number, direction: -1 | 1): Promise<void> {
		if (!inspectionOpened || handIndex < 0 || !handOrder.length || index === handIndex) return;
		handDirection = direction;
		inspectedSeasonId = handOrder[index].seasonId;
		await tick();
		// Return to this player's source, while dismissal restores the original activating control.
		inspectionSource = [...document.querySelectorAll<HTMLElement>(`button[aria-controls="${resultsReviewId}"][aria-expanded="true"]`)]
			.find(button => button.getClientRects().length > 0) ?? inspectionSource;
	}

	function stepHand(direction: -1 | 1): void {
		void selectHand((handIndex + direction + handOrder.length) % handOrder.length, direction);
	}

	function handKeys(event: KeyboardEvent): void {
		if (!inspectedSeasonId || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable="true"]')) return;
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			void stepHand(event.key === 'ArrowLeft' ? -1 : 1);
		}
	}

	function closeInspection(): void {
		const trigger = inspectionTrigger;
		inspectedSeasonId = null;
		inspectionTrigger = null;
		inspectionSource = null;
		inspectionOpened = false;
		void tick().then(() => {
			if (trigger?.isConnected && trigger.getClientRects().length > 0) trigger.focus({ preventScroll: true });
			else if (resultsHeading?.isConnected) resultsHeading.focus({ preventScroll: true });
		});
	}

	$effect(() => {
		if (inspectedSeasonId && (!resultsModel.cards.some((card) => card.seasonId === inspectedSeasonId) || !cardViews.has(inspectedSeasonId))) {
			inspectedSeasonId = null;
			inspectionTrigger = null;
		}
	});
	onMount(() => {
		let disposed = false;
		void loadMedia()
			.then((value) => {
				if (!disposed) media = value;
			})
			.catch(() => {
				if (!disposed) mediaUnavailable = true;
			});
		return () => { disposed = true; };
	});
</script>

<svelte:window onkeydown={handKeys} />

<section class="results" class:event-next={!!nextPlay?.summary} aria-labelledby="results-heading">
	{#if challenge}
		<aside class="challenge-offer" aria-labelledby="challenge-offer-heading">
			<div>
				<h2 id="challenge-offer-heading">{challengeVerdict} They went {challenge.wins}–{challenge.losses}.</h2>
			</div>
			<a class="button primary" href={challengeSeriesPath(encodeReplay(draft), challenge)}>Play best-of-five</a>
		</aside>
	{/if}
	<ResultsScoreboard wins={result.wins} losses={result.losses} bind:heading={resultsHeading} busy={sharing}>
		{#snippet badge()}
			{#if draft.daily}<p class="daily-stamp">{playedEvent ? 'Event' : 'Daily'} <span>{playedEvent ? `${playedEvent.name} · ${dailyLabel(draft.daily)}` : dailyLabel(draft.daily)}</span></p>{/if}
		{/snippet}
		{#snippet record()}
			{#if playedEvent}<p class="played-event-rules">{playedEvent.summary}</p>{/if}
			{#if phrase}<SeasonClipping {phrase} />{/if}
			<ResultsGrades wins={result.wins} {grade} {rosterGrade} {expected} {scouting} />
			<dl class="season-ledger">
				<div>
					<dt>{result.firstLoss === null ? 'Season' : 'First loss'}</dt>
					<dd class:perfect={result.firstLoss === null}>
						{#if result.firstLoss === null}No losses{:else}Game <span use:countUp={{ to: result.firstLoss, duration: 700, delay: 120 }}>{result.firstLoss}</span>{/if}
					</dd>
				</div>
				<div><dt>Best streak</dt><dd><span use:countUp={{ to: result.longestWinningStreak, duration: 900, delay: 140 }}>{result.longestWinningStreak}</span> W</dd></div>
				<div>
					<dt>Runs</dt>
					<dd aria-label={`${result.runsFor} scored, ${result.runsAgainst} allowed, difference ${runDifference > 0 ? '+' : ''}${runDifference}`}><span use:countUp={{ to: result.runsFor, duration: 1050, delay: 160 }}>{result.runsFor}</span>–<span use:countUp={{ to: result.runsAgainst, duration: 1050, delay: 160 }}>{result.runsAgainst}</span> <span class="run-difference" class:up={runDifference > 0} class:down={runDifference < 0}><span use:countUp={{ to: runDifference, duration: 1050, delay: 160, format: (v) => { const n = Math.round(v); return `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}`; } }}>{runDifference > 0 ? '+' : runDifference < 0 ? '−' : '±'}{Math.abs(runDifference)}</span></span></dd>
				</div>
			</dl>
			{#if ownSeason && draft.daily && dailyStandings?.date === draft.daily}
				{#if onDailyName}
					<div class="standing-card daily-ticket">
						<DailyBoardEntry standings={dailyStandings} onName={onDailyName} />
					</div>
				{:else}
					<div class="standing-card">
						<DailyStandings standings={dailyStandings} kind={draft.theme ? 'event' : 'classic'} />
					</div>
				{/if}
			{:else if ownSeason && !draft.daily && stadiumStandings?.draft === draft && parkName}
				<div class="standing-card">
					<StadiumStandings standings={stadiumStandings} park={parkName} />
				</div>
			{/if}
		{/snippet}
		{#snippet actions()}
			<div class="share-shortcuts">
				<div class="dock-chips">
					<button class="primary" type="button" disabled={sharing} onclick={() => onShare('challenge', quickFormat, shareModel)}>{sharing ? 'Preparing…' : 'Challenge a friend'}<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M5 11l6-6M6 5h5v5"></path></svg></button>
					<a class="button secondary dock-h2h" href={headToHeadHref}><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5"></path></svg><span>Head-to-head</span></a>
				</div>
				<button class="dock-new-draft" type="button" aria-describedby={nextPlay?.summary ? `${uid}-dock-rules` : undefined} onclick={nextPlay?.onPlay ?? onNew}><span>{nextPlay?.label ?? 'New draft'}</span><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 8h10M9 4l4 4-4 4"></path></svg></button>
				{#if nextPlay?.summary}<p class="next-event-rules dock-rules" id="{uid}-dock-rules">{nextPlay.summary}</p>{/if}
			</div>
			<div class="more-actions">
				<a class="button" href={headToHeadHref}><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5"></path></svg>Head-to-head with this team</a>
				{#if nextPlay}<button class="next-play" type="button" aria-describedby={nextPlay.summary ? `${uid}-next-rules` : undefined} onclick={nextPlay.onPlay}>{nextPlay.label}<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 8h10M9 4l4 4-4 4"></path></svg></button>
				{:else}<button class="new-draft" type="button" onclick={onNew}><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 3.5v9M3.5 8h9"></path></svg>New draft</button>{/if}
				{#if nextPlay?.summary}<p class="next-event-rules" id="{uid}-next-rules">{nextPlay.summary}</p>{/if}
			</div>
			<ResultsReward {reward} {ownSeason} />
		{/snippet}
	</ResultsScoreboard>

	<div class="awards-share">
		<ResultsAwards featured={resultsModel.featured} {cardViews} selectedSeasonId={inspectedSeasonId} reviewId={resultsReviewId} onInspect={inspectCard} />
		<ShareBlock
			model={shareModel}
			{publication}
			{sharing}
			status={shareStatus}
			{manualLink}
			onShare={(action, format) => onShare(action, format, shareModel)}
		/>
		<ResultsHand
			cards={resultsModel.rest}
			{cardViews}
			{rankingLoading}
			{rankingError}
			{mediaUnavailable}
			selectedSeasonId={inspectedSeasonId}
			reviewId={resultsReviewId}
			onInspect={inspectCard}
		/>
		<ResultsCollection {newStickers} {newCards} {cardViews} selectedSeasonId={inspectedSeasonId} reviewId={resultsReviewId} onInspect={inspectCard} />
	</div>

	<ResultsScouting
		{scouting}
		{manifest}
		{profiles}
		{cardViews}
		{media}
		{rankings}
		selectedSeasonId={inspectedSeasonId}
		reviewId={resultsReviewId}
		onInspect={inspectCard}
	/>

	<SeasonMoments {result} cards={resultsModel.cards} {cardViews} {manifest} {media} {rankings} selectedSeasonId={inspectedSeasonId} reviewId={resultsReviewId} onInspect={inspectCard} />

	<nav class="result-nav" aria-label="Season results sections">
		<button class="quiet" type="button" onclick={() => jumpTo('batting-heading')}>Batting totals</button>
		<button class="quiet" type="button" onclick={() => jumpTo('pitching-heading')}>Pitching totals</button>
		<button class="quiet" type="button" onclick={() => jumpTo('game-log-heading')}>All 162 games <span aria-hidden="true">↓</span></button>
	</nav>

	<section class="season-review" aria-labelledby="season-review-heading">
		<header class="review-heading">
			<h3 id="season-review-heading">Season in review</h3>
		</header>
		<SeasonTotals batting={result.batting} pitching={result.pitching} />
	</section>

	<section class="game-log" aria-label="All 162 games">
		<div class="section-heading">
			<div>
				<h3 id="game-log-heading" tabindex="-1">All {result.games.length} games</h3>
			</div>
		</div>
		<SeasonCalendar games={result.games} seed={result.seed} />
	</section>

	{#snippet handNav()}
		{@const previous = handOrder[(handIndex - 1 + handOrder.length) % handOrder.length]}
		{@const next = handOrder[(handIndex + 1) % handOrder.length]}
		<button type="button" class="hand-step previous" data-hand-step="-1" aria-label={`Previous card: ${previous.profile.displayName}`} onclick={() => stepHand(-1)}><span aria-hidden="true">‹</span></button>
		<button type="button" class="hand-step next" data-hand-step="1" aria-label={`Next card: ${next.profile.displayName}`} onclick={() => stepHand(1)}><span aria-hidden="true">›</span></button>
		<div class="hand-dots" role="group" aria-label="Cards in draft order">
			{#each handOrder as card, index (card.seasonId)}
				<button type="button" class="hand-dot" aria-label={`Pick ${card.pickNumber}: ${card.profile.displayName}, ${card.profile.year}`} aria-current={index === handIndex ? 'true' : undefined} onclick={() => void selectHand(index, handOffset(index) < 0 ? -1 : 1)}></button>
			{/each}
		</div>
		<span class="sr-only" aria-live="polite">Pick {inspectedCard?.pickNumber} of {handOrder.length}: {inspectedCard?.profile.displayName}</span>
	{/snippet}
	{#snippet handDeck()}
		<div class="hand-deck" aria-hidden="true" inert>
			{#each handOrder as card, index (card.seasonId)}
				{@const offset = handOffset(index)}
				<div class="hand-neighbor" data-hand-offset={offset} style:--hand-offset={offset} style:--hand-depth={Math.abs(offset)} style:--hand-angle={offset < 0 ? '40deg' : '-40deg'} style:z-index={3 - Math.abs(offset)}>
					{#if offset !== 0 && Math.abs(offset) <= 2}
						{@const view = cardViews.get(card.seasonId)!}
						{#if turned}<InspectionBack s={view} view={card.inspection[selectedMode]} simplified={textBack} onDetails={noCardDetails} />
						{:else}<Card s={view} face="front" interactive={false} onDetails={noCardDetails} />{/if}
					{/if}
				</div>
			{/each}
		</div>
	{/snippet}
	{#if inspectedCard && inspectedView}
		<CardReview
			id={resultsReviewId}
			s={inspectedView}
			inspection={inspectedCard.inspection}
			bind:turned
			bind:textBack
			bind:selectedMode
			bind:opened={inspectionOpened}
			sourceElement={inspectionSource}
			raisedOnly
			flipInPlace
			pairFaces={false}
			showControl={false}
			onClose={closeInspection}
			readerNav={handOrder.length > 1 ? handNav : undefined}
			readerDeck={handDeck}
			deckPosition={{ key: inspectedCard.seasonId, direction: handDirection }}
			onStep={stepHand}
		/>
	{/if}
</section>

<style>
	.results {
		display: grid;
		gap: var(--space-8);
		min-width: 0;
	}
	.standing-card { display: grid; gap: var(--space-3); min-width: 0; flex: 1 1 100%; }
	/* The daily run's mark: tucked cleanly inside the score hero box so it never splits the header. */
	.daily-stamp {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		margin: 0;
		padding: 3px 8px;
		border: 1px solid color-mix(in oklch, var(--accent) 45%, var(--border));
		border-radius: 5px;
		background: color-mix(in oklch, var(--accent) 12%, transparent);
		color: var(--accent);
		font: 750 var(--text-xs) / 1 var(--font-control);
		letter-spacing: .08em;
		text-transform: uppercase;
	}
	.daily-stamp span { color: var(--text); }
	.share-shortcuts { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); }
	.dock-chips { display: contents; }
	.share-shortcuts .dock-h2h, .share-shortcuts .dock-new-draft, .dock-rules { display: none; }
	:global(.score-actions) .more-actions button.next-play { border-color: color-mix(in oklch, var(--accent) 40%, var(--border)); color: var(--accent); }
	:global(.score-actions) .more-actions button.next-play[aria-describedby] { white-space: normal; }
	.played-event-rules, .next-event-rules { margin: 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.35; }
	.played-event-rules { flex-basis: 100%; }
	.more-actions .next-event-rules { grid-column: 1 / -1; max-width: 38ch; }
	.share-shortcuts button { min-height: 3rem; }
	.share-shortcuts .secondary { border-color: var(--border-strong, var(--border)); }
	/* Wide screens set the 2×2 awards beside the share panel; narrower ones stack them. */
	.awards-share { display: grid; gap: var(--space-8); min-width: 0; }
	.awards-share > :global(.share-panel) {
		grid-template-columns: minmax(0, 1fr);
		padding: var(--space-4);
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
	}
	@media (min-width: 64rem) {
		/* The rest of the hand fills the column under the awards, beside the sticky share panel. */
		.awards-share { grid-template-columns: minmax(0, 1fr) 24rem; grid-template-rows: auto auto 1fr; grid-template-areas: 'awards share' 'hand share' 'collection share'; align-items: start; }
		.awards-share > :global(.awards) { grid-area: awards; }
		.awards-share > :global(.share-panel) {
			grid-area: share;
			position: sticky;
			top: var(--space-4);
			padding: var(--space-4);
			border: 1px solid var(--border);
			border-radius: 14px;
			background: var(--surface);
		}
		.awards-share > :global(.rest-hand) { grid-area: hand; }
		.awards-share > :global(.collection-drawer) { grid-area: collection; }
	}
	/* Below the fold on arrival: the browser skips their layout and paint until they near the viewport. */
	.season-review, .game-log { content-visibility: auto; contain-intrinsic-size: auto 60rem; }
	.season-review { display: grid; gap: var(--space-6); min-width: 0; }
	.review-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-2) var(--space-4); padding-top: var(--space-5); border-top: 1px solid var(--border); }
	.review-heading h3 { font-size: var(--text-xl); }
	.game-log { display: grid; gap: var(--space-3); min-width: 0; }
	.section-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-2) var(--space-4); }
	.section-heading h3 { font-size: var(--text-xl); }
	.challenge-offer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3) var(--space-6); padding: var(--space-4) var(--space-5); border: 1px solid var(--accent); border-radius: var(--radius-lg); background: color-mix(in oklch, var(--accent) 10%, var(--surface)); }
	.challenge-offer h2 { margin: 0; font-size: var(--text-lg); line-height: 1.25; }
	.challenge-offer .button { flex: none; min-height: 2.75rem; }
	.result-nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: 10px 14px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
	}
	.result-nav button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		min-height: 2.5rem;
		padding: 0 12px;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: var(--surface-raised);
		color: var(--text);
		font-size: var(--text-xs);
		font-weight: 650;
		transition: border-color 150ms, color 150ms;
	}
	.result-nav button:hover { border-color: var(--accent); color: var(--accent); }

	.hand-step { position: absolute; top: calc((100% - 6.25rem) / 2); display: grid; place-items: center; width: 44px; height: 44px; padding: 0; font-size: 1.5rem; line-height: 1; translate: 0 -50%; }
	.hand-step.previous { right: calc(100% + .5rem); }
	.hand-step.next { left: calc(100% + .5rem); }
	.hand-dots { position: absolute; top: calc(100% - 2.75rem); left: 50%; translate: -50% 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; width: min(30rem, calc(100vw - 1rem)); }
	.hand-dot { display: grid; place-items: center; flex: 1 0 24px; max-width: 2rem; min-width: 24px; height: 44px; min-height: 44px; padding: 0; border: 0; background: transparent; }
	.hand-dot::after { content: ''; width: .375rem; height: .375rem; border-radius: 50%; background: var(--muted); }
	.hand-dot[aria-current='true']::after { width: .625rem; height: .625rem; background: var(--accent); }
	.hand-deck { position: absolute; z-index: -1; inset: 0; perspective: 1000px; pointer-events: none; }
	.hand-neighbor { position: absolute; inset: 0 0 auto; width: 100%; opacity: .6; transform: translateX(calc(var(--hand-offset) * 60%)) translateZ(calc(var(--hand-depth) * -160px)) rotateY(var(--hand-angle)) scale(.82); transition: transform var(--motion-card-flight) var(--ease-out), opacity var(--motion-card-flight) var(--ease-out); }
	.hand-neighbor[data-hand-offset='0'] { transform: none; opacity: 0; }
	.hand-neighbor:not([data-hand-offset='-2'], [data-hand-offset='-1'], [data-hand-offset='0'], [data-hand-offset='1'], [data-hand-offset='2']) { visibility: hidden; }
	:global([data-motion='off']) .hand-neighbor { transition: none; }
	@media (prefers-reduced-motion: reduce) { .hand-neighbor { transition: none; } }
	@media (max-width: 25rem) {
		.hand-dots { top: calc(100% - 5.5rem); }
		.hand-step { top: calc((100% - 9rem) / 2); }
	}
	@media (min-width: 48rem) {
		.share-shortcuts button { min-height: 2.75rem; }
	}
	@media (max-width: 40rem) {
		/* The fixed thumb dock never covers the last item; the site footer keeps its own clearance. */
		.results { gap: var(--space-6); padding-bottom: calc(8.5rem + env(safe-area-inset-bottom)); }
		.results.event-next { padding-bottom: calc(13rem + env(safe-area-inset-bottom)); }
		.standing-card {
			padding: var(--space-4);
			border-radius: 12px;
			border: 1px solid var(--border);
			background: var(--surface);
		}
		.standing-card.daily-ticket {
			padding: 0;
			border: 0;
			border-radius: 0;
			background: transparent;
		}
		/* Three equal pill jump buttons on one row on phones. */
		.result-nav { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; padding: 8px; }
		.result-nav button { padding-inline: var(--space-1); text-align: center; line-height: 1.2; }
		.share-shortcuts {
			position: fixed;
			z-index: 30;
			inset-inline: 0;
			bottom: 0;
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-2);
			padding: var(--space-2) var(--space-3) calc(var(--space-2) + env(safe-area-inset-bottom));
			background: color-mix(in oklch, var(--background) 96%, transparent);
			border-top: 1px solid var(--border);
			backdrop-filter: blur(.65rem);
		}
		.dock-chips {
			display: grid;
			grid-template-columns: 1.25fr 1fr;
			gap: 6px;
		}
		.dock-chips :is(button, .button) {
			min-height: 2.75rem;
			padding: var(--space-1) var(--space-2);
			border-radius: 7px;
			font-size: var(--text-xs);
			gap: 4px;
		}
		.dock-chips .primary {
			background: var(--accent);
			border: 1px solid var(--accent);
			color: var(--background);
			font-weight: 800;
		}
		.dock-chips .primary:hover {
			background: var(--accent-hover);
			border-color: var(--accent-hover);
		}
		.dock-chips .secondary {
			background: var(--surface-raised);
			border: 1px solid var(--border);
			color: var(--text);
		}
		.share-shortcuts .dock-h2h { display: inline-flex; text-decoration: none; }
		.dock-rules { display: block; padding-inline: var(--space-4); }
		.share-shortcuts .dock-new-draft {
			display: flex;
			align-items: center;
			justify-content: space-between;
			width: 100%;
			min-height: 3.125rem;
			padding: 0 var(--space-4);
			border-radius: 8px;
			border: 1px solid color-mix(in oklch, var(--accent) 40%, var(--border));
			background: var(--surface-raised);
			color: var(--accent);
			font-family: var(--font-control);
			font-size: var(--text-xl);
			font-weight: 700;
			letter-spacing: .02em;
		}
		.share-shortcuts .dock-new-draft svg { width: 1.25rem; height: 1.25rem; transition: transform 160ms; }
		.share-shortcuts .dock-new-draft:active svg { transform: translateX(4px); }
	}
</style>
