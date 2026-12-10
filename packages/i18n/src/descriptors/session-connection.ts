import { defineMessages } from 'react-intl';

import { enUSSessionConnectionMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSSessionConnectionMessages);

/** The variables of a refusal that names the refused versions. */
const REFUSED_VERSIONS =
	'desktopVersion is this Desktop’s product version; hasSessionVersion is true when the running Session stated its product version, sessionVersion.';

/** The variable that names where the Orchbee that started a Session asks for its name. */
const STOP_WINDOW =
	'system is windows, macos or linux and names the window: a console window on Windows, a window of the Terminal app on macOS, a terminal program’s window on Linux.';

export const sessionConnectionMessages = defineMessages({
	disconnected: message('session.connection.disconnected'),
	editsHeldBack: message(
		'session.connection.editsHeldBack',
		'Shown beside Reconnect while a Server serves the Session again: the window does not reconnect by itself, because the reload that reconnects it would lose unsaved edits of open files too large to keep in memory.',
	),
	reconnect: message('session.connection.reconnect'),
	reconnectDescription: message('session.connection.reconnectDescription'),
	unavailableDescription: message('session.connection.unavailable.description'),
	unavailableDesktopTooOld: message(
		'session.connection.unavailable.desktopTooOld',
		`The running Session refused this Desktop as too old, and the Desktop found no newer version of itself to switch to. Matches the TUI and CLI refusal; once orchbee update installs a newer version, the window switches to it by itself. The <command> tag holds a command, which is not translated. ${REFUSED_VERSIONS}`,
	),
	unavailableDevelopmentBuildMismatch: message(
		'session.connection.unavailable.developmentBuildMismatch',
		'A development build whose protocol differs from the running Session’s was refused. Matches the TUI and CLI refusal. The <command> tag holds a command, which is not translated.',
	),
	unavailableOlderSessionCommand: message(
		'session.connection.unavailable.olderSession.command',
		'Shown after Restart Terminals when Orchbee found no terminal program to open, above the command that stops the Session, which is not translated. sessionVersion is the product version of the Orchbee that started the Session.',
	),
	unavailableOlderSessionCopied: message(
		'session.connection.unavailable.olderSession.copied',
		'Replaces Copy Command once the command is on the clipboard.',
	),
	unavailableOlderSessionCopy: message(
		'session.connection.unavailable.olderSession.copy',
		'Copies the command that stops the Session.',
	),
	unavailableOlderSessionOffered: message(
		'session.connection.unavailable.olderSession.offered',
		`The running Session is too old for this Desktop to join or update, and only the Orchbee that started it can end its terminals. Shown above the Restart Terminals button, whose window asks for the Session’s name, as the TUI asks in the same case. sessionVersion and desktopVersion are product versions. ${STOP_WINDOW}`,
	),
	unavailableOlderSessionOpened: message(
		'session.connection.unavailable.olderSession.opened',
		`Shown once Restart Terminals opened its window, while Desktop waits for the Session to stop. sessionVersion is the product version of the Orchbee that started the Session. ${STOP_WINDOW}`,
	),
	unavailableOlderSessionRestart: message(
		'session.connection.unavailable.olderSession.restart',
		'The button that opens a window where the Orchbee that started the Session stops it once the person types its name; the ellipsis says that window asks for more.',
	),
	unavailableOtherEnvironment: message(
		'session.connection.unavailable.otherEnvironment',
		'The running Session belongs to another environment, such as release beside a development build. Matches the TUI and CLI refusal.',
	),
	unavailableRecoveryBlocked: message(
		'session.connection.unavailable.recoveryBlocked',
		'A process an earlier start left running keeps the Session from recovering. Matches the TUI and CLI refusal word for word. role is server, worker or terminal-host, whose names Server, Worker and Terminal Host stay in English; program is its program file name and processId its process ID, neither translated. system is linux, macos or windows and picks how the system ends a process: kill with the process ID on Linux, Activity Monitor on macOS, Task Manager on Windows. command marks the kill command, which stays as written.',
	),
	unavailableRecoveryRequired: message(
		'session.connection.unavailable.recoveryRequired',
		'The <command> tag holds a command, which is not translated.',
	),
	unavailableServerNotStarted: message(
		'session.connection.unavailable.serverNotStarted',
		'The system refused to create the Session’s Server process. Matches the TUI and CLI refusal word for word. cause is missing when the program file was not found, denied when access to it was denied, code when the system stated an error number, code, and other otherwise.',
	),
	unavailableSessionTooOld: message(
		'session.connection.unavailable.sessionTooOld',
		`The running Session is too old for this Desktop, which could not update it: without a version it predates version checks. Desktop already tried to restart it keeping every terminal, so trying again may still work; otherwise only the Orchbee that started the Session can stop it, after which its terminals start again in their folders. Matches the TUI. The <command> tag holds a command, which is not translated. ${REFUSED_VERSIONS}`,
	),
	unavailableStoreUnavailable: message(
		'session.connection.unavailable.storeUnavailable',
		'An AppImage cannot run a Session from its own mount, which ends when the window quits, and Orchbee could not install its version into the release store on this computer. Matches the TUI and CLI refusal, which say to open Orchbee again where this page offers Try Again. The <command> tag holds the environment variable name, which is not translated.',
	),
	unavailableTitle: message('session.connection.unavailable.title'),
	unavailableTryAgain: message('session.connection.unavailable.tryAgain'),
	workbenchFailedDescription: message('session.connection.workbenchFailed.description'),
	workbenchFailedReload: message('session.connection.workbenchFailed.reload'),
	workbenchFailedTitle: message('session.connection.workbenchFailed.title'),
});

const PATH_REFUSED =
	'A data folder, socket folder or a file in one failed Orchbee’s ownership or permission check. Matches the TUI and CLI refusal word for word. path is the refused item, which is not translated; system, where present, is windows on Windows, whose remedy uses the folder’s Security settings, and other elsewhere. The <command> tag holds a command, which is not translated.';

/**
 * A refused folder or file, keyed by the rule it breaks as `server start` names it, for the page and
 * for Main's startup dialog alike.
 */
export const sessionPathRefusalMessages = defineMessages({
	'access-control-list': message(
		'session.connection.unavailable.pathRefused.accessControlList',
		PATH_REFUSED,
	),
	'locks-unsupported': message(
		'session.connection.unavailable.pathRefused.locksUnsupported',
		PATH_REFUSED,
	),
	'other-owner': message('session.connection.unavailable.pathRefused.otherOwner', PATH_REFUSED),
	'others-can-change': message(
		'session.connection.unavailable.pathRefused.othersCanChange',
		PATH_REFUSED,
	),
	'others-can-read': message(
		'session.connection.unavailable.pathRefused.othersCanRead',
		PATH_REFUSED,
	),
	'permissions-not-kept': message(
		'session.connection.unavailable.pathRefused.permissionsNotKept',
		PATH_REFUSED,
	),
	'symbolic-link': message('session.connection.unavailable.pathRefused.symbolicLink', PATH_REFUSED),
	'unsafe-socket-folder': message(
		'session.connection.unavailable.pathRefused.unsafeSocketFolder',
		PATH_REFUSED,
	),
});
