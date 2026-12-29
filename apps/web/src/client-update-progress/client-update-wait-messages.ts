import { workbenchMessages } from '@orchbee/i18n';

import type { ClientUpdateWait } from './client-update-progress';

type WorkbenchMessage = (typeof workbenchMessages)[keyof typeof workbenchMessages];
type WaitMessages = Readonly<Record<ClientUpdateWait, WorkbenchMessage>>;

/** A switch of the window to a newer version waits. */
const WINDOW_WAITS: WaitMessages = {
	'background-programs': workbenchMessages.updateWaitingBackgroundPrograms,
	busy: workbenchMessages.updateWaitingBusy,
	clients: workbenchMessages.updateWaitingClients,
	'host-required': workbenchMessages.updateWaitingHostRequired,
	other: workbenchMessages.updateWaitingOther,
};

/** The same while the Session's Server moves the Session by itself once that ends. */
const WINDOW_WAITS_BY_ITSELF: WaitMessages = {
	...WINDOW_WAITS,
	'background-programs': workbenchMessages.updateWaitingBackgroundProgramsByItself,
	busy: workbenchMessages.updateWaitingBusyByItself,
	clients: workbenchMessages.updateWaitingClientsByItself,
};

/** A move of the Session onto the window's version waits; each names the `sessionVersion` it runs. */
const SESSION_WAITS: WaitMessages = {
	'background-programs': workbenchMessages.updateSessionBackgroundPrograms,
	busy: workbenchMessages.updateSessionBusy,
	clients: workbenchMessages.updateSessionClients,
	'host-required': workbenchMessages.updateSessionHostRequired,
	other: workbenchMessages.updateSessionOther,
};

/** The same while the Session's Server makes that move by itself once that ends. */
const SESSION_WAITS_BY_ITSELF: WaitMessages = {
	...SESSION_WAITS,
	'background-programs': workbenchMessages.updateSessionBackgroundProgramsByItself,
	busy: workbenchMessages.updateSessionBusyByItself,
	clients: workbenchMessages.updateSessionClientsByItself,
};

/** Every message {@link clientUpdateWaitMessage} has for a move of the Session. */
export const SESSION_UPDATE_WAIT_MESSAGES: readonly WorkbenchMessage[] = [
	...Object.values(SESSION_WAITS),
	...Object.values(SESSION_WAITS_BY_ITSELF),
];

/** Every message it has for the switch of a window. */
export const WINDOW_UPDATE_WAIT_MESSAGES: readonly WorkbenchMessage[] = [
	...Object.values(WINDOW_WAITS),
	...Object.values(WINDOW_WAITS_BY_ITSELF),
];

/**
 * Why an update waits and what ends the wait, as the window's notice and About say it: the switch of
 * this window to a newer version, or the move of an older Session onto this window's.
 */
export function clientUpdateWaitMessage(
	waiting: 'session' | 'window',
	reason: ClientUpdateWait,
	movesItself: boolean,
): WorkbenchMessage {
	if (waiting === 'session') {
		return (movesItself ? SESSION_WAITS_BY_ITSELF : SESSION_WAITS)[reason];
	}
	return (movesItself ? WINDOW_WAITS_BY_ITSELF : WINDOW_WAITS)[reason];
}
