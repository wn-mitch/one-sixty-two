<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
</script>

<svelte:head>
	<title>Privacy policy | 162-0</title>
	<meta name="description" content="How 162-0 handles device saves, public replay links, shared images, hosting information, and privacy requests." />
	<link rel="canonical" href="https://162-0.dev/privacy" />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://162-0.dev/privacy" />
	<meta property="og:title" content="Privacy policy | 162-0" />
	<meta property="og:description" content="How 162-0 handles device saves, public replay links, shared images, hosting information, and privacy requests." />
</svelte:head>

<ReadingPage title="Privacy policy">
	{#snippet intro()}
		<p>This policy covers Alpaca Software’s game at 162-0.dev and in the iOS app.</p>
		<p>You don’t need an account. Saves stay on your device, but finishing a season can publish your replay and images automatically.</p>
	{/snippet}

	<section aria-labelledby="device-data">
		<h2 id="device-data">On your device</h2>
		<p>Your browser and the iOS app keep separate drafts, seasons, series, cards, earned tokens, finishes and settings. We can’t recover or sync them.</p>
		<p>Delete a season in <strong>My teams</strong>, clear site data or delete the app to remove local saves. Offloading the app may keep them. None of these actions removes published copies.</p>
		<p>Phone tilt uses the orientation sensor locally. Turn it off in Settings or limit motion with Reduce Motion.</p>
	</section>

	<section aria-labelledby="public-sharing">
		<h2 id="public-sharing">Replays and shared images</h2>
		<p>Finishing a Classic season uploads your replay, record and roster images, even before you tap <strong>Challenge a friend</strong>. Anyone with a link can view and share it.</p>
		<p>Replays and foil lab links don’t expire automatically. We schedule images and their publication records for deletion after 90 days. Other people’s copies may last longer.</p>
		<details>
			<summary>What’s in a shared link?</summary>
			<p>A replay includes your picks, draft moves, lineup, park, seed and the versions of the game and data you used. Sharing a saved team uploads its replay if needed. Images show the roster and results.</p>
			<p>In the foil lab, <strong>Copy link</strong> can upload design settings. A head-to-head link contains the series data. We don’t store a separate series record.</p>
		</details>
	</section>

	<section aria-labelledby="daily-standings">
		<h2 id="daily-standings">Daily standings</h2>
		<p>Finishing the Daily sends us your record, replay link and optional <a href="/conduct">board name</a>. A name saved in Settings goes with every finish. The board shows these details publicly for the top verified runs and counts the rest by record.</p>
		<p>Finishing a Classic season also records its win total at your home park, for the park standings.</p>
		<p>We delete entries, names, reports and park records after 90 days. The replays remain.</p>
		<details>
			<summary>How do you count entries, players and Shop unlocks?</summary>
			<p>Your device stores a random code. We keep only its hash, a scrambled version we don’t link to you. We use it to limit daily entries, count cosmetic unlocks and record name reports.</p>
			<p>We also use it to count how many devices finish seasons, how often they come back and which modes they play. We look at these numbers as totals to improve the game. We don’t build a profile of you or share them.</p>
			<p>Reinstalling or clearing site data creates a new code. Old entries stay until they expire.</p>
		</details>
	</section>

	<section aria-labelledby="hosting">
		<h2 id="hosting">Hosting and analytics</h2>
		<p>Cloudflare hosts the site and stores published replays, images and lab links. It receives your IP address, browser details, requested URL and request time. We limit uploads by IP and may log errors.</p>
		<p>Cloudflare’s <a href="https://developers.cloudflare.com/web-analytics/about/" target="_blank" rel="noreferrer">Web Analytics</a> measures visits and performance separately from saves. Its <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">privacy policy</a> and retention terms apply. Processing may happen abroad. We don’t use ad trackers or sell personal information.</p>
	</section>

	<section aria-labelledby="external-services">
		<h2 id="external-services">Links and purchases</h2>
		<p>External sites have their own policies. When you share, only the app you choose gets the content. On the website, Ko-fi and its payment providers handle support payments and contact details.</p>
		<p>On iOS, Apple handles token purchases. The app saves transaction IDs to avoid double credits. Your Apple Account can restore purchased tokens, but not the finishes you unlocked.</p>
	</section>

	<section aria-labelledby="your-choices">
		<h2 id="your-choices">Access and deletion</h2>
		<p>For questions or to remove a publication, <a href="https://alpacasoft.dev/" target="_blank" rel="noreferrer">contact Alpaca Software</a> by email. Include the link. For a board entry or name, send the replay link. Keep sensitive information out of public issues and game links.</p>
		<p>We may need to verify your request. We use your message to handle it. We can’t delete copies others hold.</p>
		<p>Depending on where you live, you may also ask us to correct, delete, restrict or give you access to your data, or complain to your local privacy regulator.</p>
	</section>

	<section aria-labelledby="children">
		<h2 id="children">Children’s privacy</h2>
		<p>We don’t ask for email, birth date or a profile. Don’t use your real name on the board. Parents and guardians can request review or removal by email. Send a child’s details only if needed for that request.</p>
	</section>

	<section aria-labelledby="policy-changes">
		<h2 id="policy-changes">Policy changes</h2>
		<p>We’ll update this page when our practices change, including before adding accounts.</p>
	</section>
</ReadingPage>
