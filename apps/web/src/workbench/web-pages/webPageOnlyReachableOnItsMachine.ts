import { isLocalWebAddress } from './isLocalWebAddress';

/** The machine id the Session gives this computer. */
const WEB_PAGE_LOCAL_MACHINE = 'local';

/**
 * Whether the system browser on this computer would reach a different place than the page does: a
 * page on another machine whose address is that machine's loopback.
 */
export function webPageOnlyReachableOnItsMachine(page: {
	readonly machine: string;
	readonly url: string | null;
}): boolean {
	return (
		page.url !== null && page.machine !== WEB_PAGE_LOCAL_MACHINE && isLocalWebAddress(page.url)
	);
}
