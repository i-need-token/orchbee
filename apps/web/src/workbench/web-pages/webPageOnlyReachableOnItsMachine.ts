/** The machine id the Session gives this computer. */
const WEB_PAGE_LOCAL_MACHINE = 'local';

/**
 * Whether an address names its machine's own loopback, which a browser on another machine cannot
 * reach: `localhost` and its subdomains, `127.0.0.0/8`, `[::1]`, and `0.0.0.0`, which browsers
 * connect to the machine they run on.
 */
function isLoopbackWebAddress(url: string): boolean {
	let host: string;
	try {
		host = new URL(url).hostname.toLowerCase();
	} catch {
		return false;
	}
	return (
		host === 'localhost' ||
		host.endsWith('.localhost') ||
		host === '[::1]' ||
		host === '0.0.0.0' ||
		/^127(?:\.\d{1,3}){3}$/u.test(host)
	);
}

/**
 * Whether the system browser on this computer would reach a different place than the page does: a
 * page on another machine whose address is that machine's loopback.
 */
export function webPageOnlyReachableOnItsMachine(page: {
	readonly machine: string;
	readonly url: string | null;
}): boolean {
	return (
		page.url !== null && page.machine !== WEB_PAGE_LOCAL_MACHINE && isLoopbackWebAddress(page.url)
	);
}
