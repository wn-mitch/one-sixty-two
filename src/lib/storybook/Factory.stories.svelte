<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import CosmeticsWorkshop from './CosmeticsWorkshop.svelte';
	const { Story } = defineMeta({
		title: 'Modes/Card factory', component: CosmeticsWorkshop,
		args: { screen: 'factory', wallet: 'funded' },
		argTypes: { screen: { control: false }, wallet: { control: 'inline-radio', options: ['funded', 'unavailable'] } }
	});
</script>
<Story exportName="Rack" />
<Story exportName="WalletUnavailable" name="Wallet unavailable" args={{ wallet: 'unavailable' }} />
