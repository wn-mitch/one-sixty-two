<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import CosmeticsWorkshop from './CosmeticsWorkshop.svelte';
	const { Story } = defineMeta({
		title: 'Modes/Shop', component: CosmeticsWorkshop,
		args: { screen: 'shop', wallet: 'funded' },
		argTypes: { screen: { control: false }, wallet: { control: 'inline-radio', options: ['funded', 'empty', 'unavailable'] } }
	});
</script>
<Story exportName="Finishes" />
<Story exportName="NoTokens" name="No tokens" args={{ wallet: 'empty' }} />
<Story exportName="WalletUnavailable" name="Wallet unavailable" args={{ wallet: 'unavailable' }} />
