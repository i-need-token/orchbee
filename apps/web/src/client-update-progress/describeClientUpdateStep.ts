import { workbenchMessages, type IntlShape } from '@orchbee/i18n';

import type { ClientUpdateRunning } from './client-update-progress';

/**
 * What an update under way does now, as every surface that shows Update says it: the machines it
 * first waits for, or its step, toward the `version` of an offer of `kind`.
 */
export function describeClientUpdateStep(
	intl: IntlShape,
	{ machines, percent, step }: ClientUpdateRunning,
	{ kind, version }: { readonly kind: string; readonly version: string },
): string {
	if (machines > 0) {
		return intl.formatMessage(workbenchMessages.updateMachines, { count: machines });
	}
	// The Session moves and the window stays, so no step of the window's own is under way.
	if (kind === 'session') {
		return intl.formatMessage(workbenchMessages.updateSessionUpdating, { version });
	}
	if (step === 'downloading') {
		return percent === null
			? intl.formatMessage(workbenchMessages.updateDownloading, { version })
			: intl.formatMessage(workbenchMessages.updateDownloadingProgress, {
					progress: percent / 100,
					version,
				});
	}
	return step === 'installing'
		? intl.formatMessage(workbenchMessages.updateInstalling)
		: intl.formatMessage(workbenchMessages.updateSwitching, { version });
}
