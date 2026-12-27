import { workbenchMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { ClientUpdateStopReason } from './client-update-progress';

const STOPPED: Readonly<Record<ClientUpdateStopReason, MessageDescriptor>> = {
	'background-programs': workbenchMessages.updateStoppedBackgroundPrograms,
	busy: workbenchMessages.updateStoppedBusy,
	'check-failed': workbenchMessages.updateStoppedCheckFailed,
	clients: workbenchMessages.updateStoppedClients,
	'download-failed': workbenchMessages.updateStoppedDownloadFailed,
	'host-required': workbenchMessages.updateStoppedHostRequired,
	'install-failed': workbenchMessages.updateStoppedInstallFailed,
	'launch-failed': workbenchMessages.updateStoppedLaunchFailed,
	other: workbenchMessages.updateStoppedOther,
	'session-stopped': workbenchMessages.updateStoppedLaunchFailed,
};

/** Why the last try stopped, in a few words: the notice said it whole, and About still does. */
export function describeClientUpdateStop(intl: IntlShape, reason: ClientUpdateStopReason): string {
	return intl.formatMessage(STOPPED[reason]);
}
