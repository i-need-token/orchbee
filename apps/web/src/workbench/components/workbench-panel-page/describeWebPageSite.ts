import { webPageMessages, type IntlShape } from '@orchbee/i18n';

import { webPageFilePath } from '../../web-pages/webPageFilePath';

/**
 * The site an address or origin is at, as a browser names one in what it asks and reports: its host
 * and port, or the path of the file it is of, and for a page on another machine, that machine, since
 * `localhost` there is not this computer's.
 */
export function describeWebPageSite(
	intl: IntlShape,
	address: string | null | undefined,
	machine: string | undefined,
): string {
	let site = address ?? '';
	try {
		site = webPageFilePath(site) ?? new URL(site).host;
	} catch {
		// What does not read as an address is named as it is written.
	}
	return machine === undefined
		? site
		: intl.formatMessage(webPageMessages.siteOn, { machine, site });
}
