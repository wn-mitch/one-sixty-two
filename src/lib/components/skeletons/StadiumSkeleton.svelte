<script lang="ts">
 import Skeleton from './Skeleton.svelte';
</script>

<!-- Mirrors StadiumDeck: heading, intro, search, sort and random-park tools, the venue grid and the sticky commit bar. -->
<Skeleton label="Loading the stadiums…">
 <div class="stadium-skeleton">
  <div class="heading"><span class="sk-line" style:--sk-width="24rem"></span><span class="sk-line extra" style:--sk-width="8rem"></span></div>
  <!-- One line; phones wrap it onto a second. -->
  <div class="intro"><span class="sk-line" style:--sk-width="96%"></span><span class="sk-line wrapped" style:--sk-width="45%"></span></div>
  <div class="tools"><span class="sk search"></span><span class="sk toggle"></span><span class="sk random"></span><span class="sk-line hint" style:--sk-width="100%"></span></div>
  <div class="grid">{#each { length: 8 } as _}<span class="sk sk-card"></span>{/each}</div>
  <div class="commit"><span class="sk-line" style:--sk-width="9rem"></span><span class="sk button"></span></div>
 </div>
</Skeleton>

<style>
 .stadium-skeleton { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); padding-bottom: var(--space-16); }
 .heading { font-size: var(--text-2xl); line-height: 1.15; }
 .intro { max-width: 68ch; }
 .heading .extra { display: none; }
 .intro .wrapped { display: none; }
 @media (max-width: 42.5rem) { .intro .wrapped { display: flex; } }
 /* Wraps like StadiumDeck's tools: search, sort toggle, random park, then the pin hint. */
 .tools { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); font-size: var(--text-sm); }
 .search { flex: 1 1 14rem; max-width: 22rem; height: 2.75rem; border-radius: var(--radius); }
 .toggle { flex: none; width: 105px; height: 2.75rem; }
 .random { flex: none; width: 158px; height: 2.75rem; }
 .hint { flex: none; width: 152px; }
 .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-5) var(--space-4); }
 @media (min-width: 48rem) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
 @media (min-width: 72rem) { .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
 .commit { position: sticky; z-index: 2; bottom: 0; display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-top: var(--space-4); padding: var(--space-3) 0 calc(var(--space-3) + env(safe-area-inset-bottom)); background: var(--background); border-top: 1px solid var(--border); }
 .button { width: 12rem; height: 2.75rem; }
 /* The heading wraps onto a second line on phones. */
 @media (max-width: 30rem) { .heading .extra { display: flex; } }
</style>
