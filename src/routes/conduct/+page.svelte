<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
</script>

<svelte:head>
	<title>Board names | 162-0</title>
	<meta name="description" content="Rules for names on the 162-0 daily board, how reports work, and how to ask about a hidden name." />
	<link rel="canonical" href="https://162-0.dev/conduct" />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://162-0.dev/conduct" />
	<meta property="og:title" content="Board names | 162-0" />
	<meta property="og:description" content="Rules for names on the 162-0 daily board, how reports work, and how to ask about a hidden name." />
</svelte:head>

<ReadingPage title="Board names">
	{#snippet intro()}
		<p>Your name is optional and public. Use a nickname. Save it in Settings to use it on every Daily.</p>
	{/snippet}

	<section aria-labelledby="name-rules">
		<h2 id="name-rules">Pick a nickname</h2>
		<p>Use 3 to 20 characters: letters, digits, spaces or <code>. - ' _</code>.</p>
		<p>No profanity, sexual content, hate, threats, drug references, links or social handles. Don’t impersonate a real person, the game, its studio or staff.</p>
		<p>The filter sometimes blocks harmless names. Your run still counts as “Anonymous”. Try another name that day.</p>
	</section>

	<section aria-labelledby="reports">
		<h2 id="reports">Reports and removal</h2>
		<p>Anyone who finished the same Daily can report a name. We may hide it during review. For rule violations or fake scores, we can remove a device from all standings without notice.</p>
		<p>Was your name hidden? Email Alpaca Software through the footer link and include your replay link.</p>
	</section>
</ReadingPage>
