/**
 * Whether an address names its machine's own loopback, which this computer's browser would look for
 * here: the rule the document disables Open in System Browser by for a page of another machine.
 */
export function isLoopbackAddress(url: string): boolean {
	const host = URL.parse(url)?.hostname ?? '';
	return (
		host === 'localhost' ||
		host.endsWith('.localhost') ||
		host === '[::1]' ||
		host === '[::]' ||
		host === '0.0.0.0' ||
		/^127(?:\.\d{1,3}){3}$/u.test(host)
	);
}
