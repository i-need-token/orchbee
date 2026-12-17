/**
 * Whether an address names its machine's own loopback, as VS Code counts a local address for its
 * links: `localhost` and its subdomains, `127.0.0.0/8`, `[::1]`, `0.0.0.0` and `[::]`, on any port.
 * A browser on another machine cannot reach it, and browsers connect the two unspecified addresses
 * to the machine they run on.
 */
export function isLocalWebAddress(url: string): boolean {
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
		host === '[::]' ||
		host === '0.0.0.0' ||
		/^127(?:\.\d{1,3}){3}$/u.test(host)
	);
}
