<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import ShareStylesWorkshop from './ShareStylesWorkshop.svelte';

	const { Story } = defineMeta({ title: 'Results/Share styles', component: ShareStylesWorkshop, parameters: { mediaState: 'runtime' } });
</script>

<Story name="1950s tiers" exportName="Era1950sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '1950s' }} />
<Story name="1960s tiers" exportName="Era1960sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '1960s' }} />
<Story name="1970s tiers" exportName="Era1970sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '1970s' }} />
<Story name="1980s tiers" exportName="Era1980sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '1980s' }} />
<Story name="1990s tiers" exportName="Era1990sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '1990s' }} />
<Story name="2000s tiers" exportName="Era2000sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '2000s' }} />
<Story name="2010s tiers" exportName="Era2010sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '2010s' }} />
<Story name="2020s tiers" exportName="Era2020sTiers" args={{ format: 'fan', theme: 'ATL', finish: 'gold', era: '2020s' }} />
<Story name="Braves standard" exportName="BravesCards" args={{ format: 'fan', theme: 'ATL', finish: 'gold' }} />
<Story name="Braves standard field" exportName="BravesField" args={{ format: 'field', theme: 'ATL', finish: 'chrome' }} />
<Story name="Stock" exportName="Stock" args={{ format: 'fan', theme: '', finish: 'holo' }} />
