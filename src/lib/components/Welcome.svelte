<script lang="ts">
 import DailyStandings from '#lib/components/DailyStandings.svelte';
 import type { DailyStandingsView } from '#lib/game/standings.ts';
 import { draftProgress } from '#lib/game/format.ts';
 import type { Draft, Manifest } from '#lib/game/types.ts';
 import type { DailyRun } from '#lib/game/persistence.ts';
 import { countdown, dailyLabel, dailyStadium, nextDailyAt } from '#lib/game/daily.ts';
 import { MONTH_BEST } from '#lib/game/monthly.ts';
 import type { CardMediaStatus, CardViewModel } from '#lib/cards/view-model.ts';
 import Card from '#lib/cards/Card.svelte';
 import CardReview from '#lib/cards/CardReview.svelte';
 import { onMount, tick } from 'svelte';
 import HomeWall from './HomeWall.svelte';
 import InfoTooltip from './InfoTooltip.svelte';
 import ShopMilestone from './ShopMilestone.svelte';

 interface ShowcaseCardView {
  seasonId: string;
  playerId: string;
  model: CardViewModel;
 }
 let { manifest, loading, savedDraft = null, firstSeasonBonus = false, daily = null, dailyStandings = null, onDaily = () => {}, event = null, eventStandings = null, eventTheme = null, onEvent = () => {}, onDailyRollover = () => {}, onStart, onResume, cards = [], showcaseStatus = 'ready', mediaStatus = 'ready' }: {
  manifest: Manifest | null;
  loading: boolean;
  savedDraft?: Draft | null;
  /** No season has completed on this device yet, so the first one earns a bonus token. */
  firstSeasonBonus?: boolean;
  /** Today's daily and this device's run of it; null until read. */
  daily?: { date: string; run: DailyRun } | null;
  /** Where this device's finished daily stands, once the standings answer. */
  dailyStandings?: DailyStandingsView | null;
  onDaily?: () => void;
  /** Today's themed event and this device's run of it; null until read. */
  event?: { date: string; run: DailyRun } | null;
  eventStandings?: DailyStandingsView | null;
  /** Today's event theme: its name and one-line rule. */
  eventTheme?: { name: string; summary: string } | null;
  onEvent?: () => void;
  /** The next daily went live while this screen was open. */
  onDailyRollover?: () => void;
  onStart: () => void;
  onResume: () => void;
  cards?: readonly ShowcaseCardView[];
  showcaseStatus?: 'ready' | 'loading' | 'unavailable';
  mediaStatus?: CardMediaStatus;
 } = $props();
 let loadedPhotos = $state.raw(new Set<string>());
 const galleryCards = $derived(cards.filter(({ model }) => loadedPhotos.has(model.photo)));
 $effect(() => {
  const urls = [...new Set(cards.map(({ model }) => model.photo).filter(Boolean))];
  let active = true;
  for (const url of urls) {
   const image = new Image();
   image.src = url;
   void image.decode().then(() => {
    if (active && !loadedPhotos.has(url)) loadedPhotos = new Set([...loadedPhotos, url]);
   }, () => { /* A gallery card needs a readable photo. */ });
  }
  return () => { active = false; };
 });
 const ERAS = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020] as const;
 const eraCards = $derived.by(() => ERAS.flatMap(decade => {
  const card = galleryCards.find(entry => Math.floor(Number(entry.model.year) / 10) * 10 === decade);
  return card ? [{ decade, card }] : [];
 }));
 const noDetails = () => {};

 // Until today's daily is finished it leads the screen and Classic play steps back to a secondary button.
 const dailyPending = $derived(daily?.run.kind === 'unplayed' || daily?.run.kind === 'active');
 // A first visit, before any season or team: drafting a team leads, ahead of the daily.
 const newcomer = $derived(firstSeasonBonus && !savedDraft);
 const dailyLeads = $derived(dailyPending && !newcomer);
 const dailyPark = $derived(daily && manifest?.stadiums.length ? dailyStadium(daily.date, manifest).name : null);
 let now = $state(new Date());
 const nextDaily = $derived(daily ? nextDailyAt(new Date(`${daily.date}T12:00:00Z`)) : null);
 onMount(() => {
  const timer = setInterval(() => { now = new Date(); }, 1000);
  return () => clearInterval(timer);
 });
 let rolledFor: string | null = null;
 $effect(() => {
  if (!daily || !nextDaily || now < nextDaily || rolledFor === daily.date) return;
  rolledFor = daily.date;
  onDailyRollover();
 });

 let raisedDecade = $state<number | null>(null);
 let raisedOpened = $state(false);
 let raisedTurned = $state(false);
 let raisedSource = $state<HTMLElement | null>(null);
 let raisedTrigger: HTMLButtonElement | null = null;
 const raisedCard = $derived(eraCards.find(era => era.decade === raisedDecade)?.card.model);

 /** Raises an era card from the strip into the same reader the draft and lineup use. */
 async function raise(decade: number, trigger: HTMLButtonElement): Promise<void> {
  raisedOpened = false;
  raisedTurned = false;
  raisedTrigger = trigger;
  raisedSource = trigger.querySelector<HTMLElement>('.card');
  raisedDecade = decade;
  await tick();
  if (raisedDecade === decade) raisedOpened = true;
 }

 function lower(): void {
  const trigger = raisedTrigger;
  raisedDecade = null;
  raisedTrigger = null;
  raisedSource = null;
  raisedOpened = false;
  raisedTurned = false;
  void tick().then(() => trigger?.focus({ preventScroll: true }));
 }
</script>

<section class="welcome" aria-labelledby="home-heading">
 <div class="welcome-copy">
  <h1 id="home-heading">Can you go <strong>162-0?</strong></h1>
  <p class="pitch">Draft 16 players from baseball history and try to win every game.</p>
  <!-- Lead with the primary playable action: Classic play when daily is finished or on a first visit, Daily when it is live and unplayed. -->
  {#if !dailyLeads}{@render actions()}{/if}
  {#if daily}
   <section class="daily" aria-labelledby="daily-heading">
    {#if daily.run.kind === 'complete'}
     <div class="daily-head">
      <h2 id="daily-heading"><span>Daily</span> {dailyLabel(daily.date)}</h2>
      {#if nextDaily}<span class="daily-next" role="timer" aria-label={`Next daily in ${countdown(nextDaily, now)}`}>Next in {countdown(nextDaily, now)}</span>{/if}
     </div>
     <div class="daily-result">
      <p class="daily-record" aria-label={`${daily.run.record.wins} wins, ${daily.run.record.losses} losses`}>{daily.run.record.wins}–{daily.run.record.losses}</p>
      {#if dailyStandings?.date === daily.date}<DailyStandings standings={dailyStandings} compact />{/if}
     </div>
     <div class="daily-links">
      {#if daily.run.draft}<button class="secondary" disabled={loading || !manifest} onclick={onDaily}>See results</button>{/if}
      <a class="button secondary" href={`/daily/${daily.date}`} aria-label="Daily leaderboard">Leaderboard <span aria-hidden="true">›</span></a>
     </div>
    {:else if daily.run.kind === 'unavailable'}
     <h2 id="daily-heading"><span>Daily</span> {dailyLabel(daily.date)}</h2>
     <p class="daily-rules">{daily.run.message}</p>
    {:else}
     <div class="daily-head">
      <h2 id="daily-heading"><span>Daily</span> {dailyLabel(daily.date)}</h2>
      <span class="daily-help">{#if daily.run.kind === 'active'}{draftProgress(daily.run.draft)}{/if}<InfoTooltip label="Daily" text="One try a day. Same park and opening pack for everyone. Your best {MONTH_BEST} verified Daily runs count toward the monthly Ball Knower standings. Finish Daily or Event first for a bonus token." /></span>
     </div>
     {#if dailyPark}<p class="daily-park">Home ballpark: <strong>{dailyPark}</strong></p>{/if}
     <button class="start daily-start" class:primary={dailyLeads} class:secondary={!dailyLeads} disabled={loading || !manifest} onclick={onDaily}>{daily.run.kind === 'active' ? 'Resume daily' : 'Play daily'} <span aria-hidden="true">↗</span></button>
    {/if}
   </section>
  {/if}
  {#if dailyLeads && savedDraft}{@render actions()}{/if}
  {#if event && eventTheme}
   <section class="daily event" aria-labelledby="event-heading">
    <div class="daily-head">
     <h2 id="event-heading"><span>Event</span> {eventTheme.name}</h2>
     {#if event.run.kind !== 'complete' && event.run.kind !== 'unavailable'}
      <span class="daily-help">{#if event.run.kind === 'active'}{draftProgress(event.run.draft)}{/if}<InfoTooltip label="Event" text="One try a day on a separate leaderboard. Event won’t use your Daily attempt or count toward monthly standings. The first mode you finish earns the day’s bonus token." /></span>
     {/if}
    </div>
    {#if event.run.kind === 'complete'}
     <div class="daily-result">
      <p class="daily-record" aria-label={`${event.run.record.wins} wins, ${event.run.record.losses} losses`}>{event.run.record.wins}–{event.run.record.losses}</p>
      {#if eventStandings?.date === event.date}<DailyStandings standings={eventStandings} compact kind="event" />{/if}
     </div>
     <div class="daily-links">
      {#if event.run.draft}<button class="secondary" disabled={loading || !manifest} onclick={onEvent}>See results</button>{/if}
      <a class="button secondary" href={`/daily/${event.date}?kind=event`} aria-label="Event leaderboard">Leaderboard <span aria-hidden="true">›</span></a>
     </div>
    {:else if event.run.kind === 'unavailable'}
     <p class="daily-rules">{event.run.message}</p>
    {:else}
     <p class="daily-park">{eventTheme.summary}</p>
     <button class="start daily-start secondary" disabled={loading || !manifest} onclick={onEvent}>{event.run.kind === 'active' ? 'Resume event' : 'Play event'} <span aria-hidden="true">↗</span></button>
    {/if}
   </section>
  {/if}
  {#if dailyLeads && !savedDraft}{@render actions()}{/if}
  {#snippet actions()}
   <div class="actions">
    {#if savedDraft}
     <h2 id="draft-progress"><span>Classic</span> {draftProgress(savedDraft)}</h2>
     <button class="start resume" class:primary={!dailyLeads} class:secondary={dailyLeads} aria-describedby="draft-progress" disabled={loading} onclick={onResume}>Resume draft <span aria-hidden="true">↗</span></button>
     <button class="secondary new-team" disabled={loading || !manifest} onclick={onStart}>New draft</button>
    {:else}
     <button class="start" class:primary={!dailyLeads} class:secondary={dailyLeads} disabled={loading || !manifest} onclick={onStart}>Start draft <span aria-hidden="true">↗</span></button>
    {/if}
   </div>
  {/snippet}
  {#if firstSeasonBonus}
   <p class="home-meta"><span class="bonus-note">Your first finished season earns a bonus token.</span></p>
  {/if}
  {#if loading}
   <p class="start-status muted" role="status">Loading historical players…</p>
  {:else if showcaseStatus === 'loading'}
   <p class="start-status muted" role="status">Loading preview cards…</p>
  {:else if showcaseStatus === 'unavailable'}
   <p class="start-status muted" role="status">Preview cards couldn’t load, but you can still start a draft.</p>
  {:else if mediaStatus === 'unavailable'}
   <p class="start-status muted" role="status">Preview photos couldn’t load, but you can still start a draft.</p>
  {/if}
 </div>
 {#if eraCards.length}
  <div class="era-strip" role="region" aria-label="Card designs from different eras">
   {#each eraCards as era (era.decade)}
    <figure>
     <button type="button" class="era-card" aria-label="Look at the {era.decade}s card, {era.card.model.year} {era.card.model.full}" aria-expanded={raisedDecade === era.decade && raisedOpened} aria-controls="era-card-review" onclick={event => void raise(era.decade, event.currentTarget)}><Card s={era.card.model} onDetails={noDetails} /></button>
     <figcaption>{era.decade}s</figcaption>
    </figure>
   {/each}
  </div>
 {/if}
 {#if raisedCard}
  {#key raisedDecade}
   <CardReview id="era-card-review" s={raisedCard} bind:opened={raisedOpened} bind:turned={raisedTurned} showControl={false} sourceElement={raisedSource} raisedOnly onClose={lower} />
  {/key}
 {/if}
 <HomeWall cards={galleryCards} franchises={manifest?.franchises ?? []} />
 <ShopMilestone />
</section>

<style>
 .welcome {
  position: relative;
  display: flex;
  min-height: max(43rem, calc(100svh - 4rem));
  flex-direction: column;
  isolation: isolate;
 }
 .welcome-copy {
  position: relative;
  z-index: 1;
  width: min(100%, 41.5rem);
  padding: clamp(4rem, 9vh, 7rem) 2rem 2rem;
 }
 h1 { font-size: 3rem; }
 h1 strong {
  display: block;
  margin-top: var(--space-2);
  white-space: nowrap;
  font-size: 7rem;
  font-weight: 850;
  line-height: 1.05;
  letter-spacing: -.065em;
 }
 .pitch { max-width: 36ch; margin: var(--space-5) 0; color: var(--muted); font-size: var(--text-lg); text-wrap: pretty; }
 .actions, .daily { max-width: 26rem; gap: var(--space-3); }
 :is(.actions, .daily) + :is(.actions, .daily) {
  margin-top: var(--space-5);
  padding-top: var(--space-5);
  border-top: 1px solid var(--border);
 }
 .actions { display: flex; flex-wrap: wrap; align-items: center; }
 .actions h2 { width: 100%; }
 .resume { flex: 1; }
 .start {
  display: flex;
  width: 100%;
  min-height: 3rem;
  align-items: center;
  justify-content: space-between;
  padding-inline: var(--space-5);
  font-size: var(--text-base);
 }
 .new-team { min-height: 3rem; white-space: nowrap; }
 .daily { display: grid; }
 h2 { display: flex; align-items: baseline; gap: var(--space-2); margin: 0; color: var(--muted); font: italic 800 var(--text-lg) / 1 'Barlow Condensed', sans-serif; letter-spacing: .04em; text-transform: uppercase; }
 h2 span { color: var(--accent); }
 .daily p { margin: 0; }
 .daily-park { font-size: var(--text-base); }
 .daily-rules, .daily-next { color: var(--muted); font-size: var(--text-sm); }
 /* Every few seconds a sheen crosses the primary start button and its arrow nudges. */
 .start.primary {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  font-weight: 800;
  box-shadow: 0 8px 24px -10px color-mix(in oklch, var(--accent) 60%, transparent);
 }
 .start.primary:not(:disabled)::after {
  content: '';
  position: absolute;
  inset: -20% auto -20% 0;
  z-index: 1;
  width: 45%;
  background: linear-gradient(100deg, transparent 10%, oklch(100% 0 0 / .48) 50%, transparent 90%);
  transform: translateX(-120%) skewX(-18deg);
  animation: daily-sheen 3.6s cubic-bezier(.45, 0, .25, 1) 0.6s infinite;
  pointer-events: none;
 }
 .start.primary span { display: inline-block; }
 .start.primary:not(:disabled) span { animation: daily-nudge 3.6s var(--ease-out, ease-out) 0.6s infinite; }
 @keyframes daily-sheen {
  0% { transform: translateX(-120%) skewX(-18deg); }
  40%, 100% { transform: translateX(260%) skewX(-18deg); }
 }
 @keyframes daily-nudge {
  0%, 44%, 100% { transform: none; }
  26% { transform: translate(3px, -3px); }
 }
 @media (prefers-reduced-motion: reduce) {
  .start.primary::after { display: none; }
  .start.primary span { animation: none; }
 }
 .daily-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--space-3); }
 .daily-help { display: inline-flex; align-items: center; margin: -12px -12px -12px 0; color: var(--muted); font-size: var(--text-xs); }
 .daily-head .daily-next { font-size: var(--text-xs); white-space: nowrap; font-variant-numeric: tabular-nums; }
 .daily-result { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-4); }
 .daily .daily-record { font-size: 2rem; font-weight: 850; line-height: 1; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
 .daily-result :global(.standings) { flex: 1 1 10rem; }
 .daily-result :global(.summary) { color: var(--muted); }
 .daily-links { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: var(--space-2); }
 .daily-links > * { gap: var(--space-1); min-height: 2.5rem; font-size: var(--text-sm); }
 .home-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); margin: var(--space-3) 0 0; font-size: var(--text-sm); }
 .bonus-note { color: var(--accent); font-size: var(--text-sm); font-weight: 650; }
 .start-status { margin: var(--space-3) 0 0; color: var(--muted); font-size: var(--text-xs); }
 /* Always two even rows of four, oldest to newest. */
 .era-strip {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  max-width: min(100%, calc(4 * 80px + 3 * var(--space-3)));
  margin: 0 2rem 2rem;
 }
 .era-strip figure {
  display: grid;
  gap: 6px;
  justify-items: center;
  min-width: 0;
  margin: 0;
 }
 .era-card { display: block; width: 100%; min-width: 0; padding: 0; border: 0; border-radius: .3rem; background: none; color: inherit; cursor: zoom-in; }
 .era-card > :global(*) { pointer-events: none; }
 .era-card:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
 .era-strip figcaption {
  color: var(--muted);
  font-family: 'Barlow Condensed', sans-serif;
  font-size: var(--text-sm);
  font-style: italic;
  font-weight: 800;
  letter-spacing: .04em;
 }
 @media (min-width: 48rem) {
  .era-strip { max-width: min(100%, calc(4 * var(--home-era-card-width, 128px) + 3 * var(--space-3))); }
 }
 @media (max-width: 47.999rem) {
  .welcome {
   min-height: 0;
   padding-top: 128px;
  }
  .welcome-copy {
   width: 100%;
   padding: 0 max(var(--space-4), env(safe-area-inset-left)) var(--space-6) max(var(--space-4), env(safe-area-inset-right));
  }
  h1 { font-size: var(--text-xl); }
  h1 strong { margin-top: 2px; font-size: 3.75rem; }
  .pitch { margin: var(--space-3) 0 var(--space-4); font-size: var(--text-base); }
  .actions, .daily { max-width: none; gap: var(--space-2); }
  :is(.actions, .daily) + :is(.actions, .daily) { margin-top: var(--space-4); padding-top: var(--space-4); }
  .start { padding-inline: var(--space-3); }
  .era-strip { margin: 0 max(var(--space-4), env(safe-area-inset-right)) var(--space-6) max(var(--space-4), env(safe-area-inset-left)); }
  .era-strip figure { gap: 4px; }
  .era-strip figcaption { font-size: var(--text-xs); letter-spacing: 0; }
 }
 /* Wide screens set the copy on the left and the era showcase in its own panel on the right. */
 @media (min-width: 68rem) {
  .welcome { display: grid; grid-template-columns: minmax(0, 41.5rem) minmax(0, 1fr); align-items: end; }
  .welcome > :global(.logo-strip) { grid-column: 1 / -1; }
  .welcome-copy { margin-left: max(0px, calc((100vw - 90rem) / 2 - 2rem)); }
  .era-strip {
   box-sizing: border-box;
   justify-self: end;
   width: 100%;
   max-width: calc(4 * var(--home-era-card-width, 128px) + 3 * var(--space-3) + 2 * var(--space-4));
   margin: 0 max(2rem, calc((100vw - 90rem) / 2)) 2rem 2rem;
   padding: var(--space-4);
   border: 1px solid var(--border);
   border-radius: var(--radius-lg);
   /* Nearly opaque instead of a backdrop blur, which would re-blur the moving wall behind it every frame. */
   background: oklch(16% .009 255 / .94);
  }
 }
 @media (max-width: 24rem) {
  h1 strong { font-size: 3.25rem; }
  .era-strip figcaption { font-size: .6875rem; }
 }
</style>
