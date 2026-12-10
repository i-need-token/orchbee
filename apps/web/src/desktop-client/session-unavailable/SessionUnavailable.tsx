import type {
	DesktopOlderSessionStop,
	DesktopSessionRefusal,
} from '@orchbee/desktop-client-protocol';
import {
	sessionConnectionMessages,
	sessionPathRefusalMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { WorkbenchSessions } from '../../workbench';
import { StandaloneSessionSwitcher } from '../standalone-session-switcher';
import { StopCommand } from './components/stop-command/StopCommand';

import styles from './SessionUnavailable.module.css';

/** The system a Desktop window and its Session run on. */
export type DesktopSystem = 'linux' | 'macos' | 'windows';

/**
 * Main's restart of the terminals of a Session too old to join: where it stands, null while Main
 * offers none, its changes, and the request that opens the window where the Orchbee that started
 * the Session stops it.
 */
export interface OlderSessionStopSource {
	readonly getSnapshot: () => DesktopOlderSessionStop | null;
	readonly request: () => void;
	readonly subscribe: (listener: () => void) => () => void;
}

export interface SessionUnavailableProps {
	/** The restart of a too-old Session's terminals, where Main can offer one. */
	readonly olderSessionStop?: OlderSessionStopSource | undefined;
	readonly onTryAgain: () => void;
	/** Why starting the Session was refused, or null when nothing says why the window cannot reach it. */
	readonly refusal: DesktopSessionRefusal | null;
	/** This computer's Sessions, where the build offers the Session switcher, which leads elsewhere. */
	readonly sessions?: WorkbenchSessions | undefined;
	/** The system this window and its Session run on, whose own way to end a process the copy names. */
	readonly system: DesktopSystem;
}

/** A command the copy names stays on one line, so it reads and copies as written. */
function command(chunks: readonly ReactNode[]): ReactNode {
	return <code className={styles['command']}>{chunks}</code>;
}

/** A command that holds a path can outgrow a line, so it wraps instead of leaving the page. */
function pathCommand(chunks: readonly ReactNode[]): ReactNode {
	return <code className={styles['pathCommand']}>{chunks}</code>;
}

/** The restart where Main offers none, as for every other refusal. */
const NO_STOP: OlderSessionStopSource = {
	getSnapshot: () => null,
	request: () => undefined,
	subscribe: () => () => undefined,
};

type ServerNotStarted = Extract<DesktopSessionRefusal, { reason: 'server-not-started' }>;

/**
 * Which sentence names what the system refused, as the TUI and CLI choose it: a missing or denied
 * program file by name, any other refusal by the system's error number when it stated one.
 */
function systemAnswer({ ioKind, osError }: ServerNotStarted): { cause: string; code: string } {
	if (ioKind === 'not-found') return { cause: 'missing', code: '' };
	if (ioKind === 'permission-denied') return { cause: 'denied', code: '' };
	return osError === null ? { cause: 'other', code: '' } : { cause: 'code', code: String(osError) };
}

/**
 * Says what the TUI and CLI say for the same refusal, with Desktop naming itself; a Session too old
 * to join says instead where the restart of its terminals (`stop`) stands, where Main offers one.
 */
function describe(
	intl: ReturnType<typeof useOrchbeeIntl>,
	refusal: DesktopSessionRefusal | null,
	system: SessionUnavailableProps['system'],
	stop: DesktopOlderSessionStop | null,
): ReactNode {
	switch (refusal?.reason) {
		case undefined:
			return intl.formatMessage(sessionConnectionMessages.unavailableDescription);
		case 'recovery-required':
			// Process IDs stay as the system writes them, without digit grouping.
			return refusal.blockingProcess === undefined
				? intl.formatMessage(sessionConnectionMessages.unavailableRecoveryRequired, { command })
				: intl.formatMessage(sessionConnectionMessages.unavailableRecoveryBlocked, {
						command,
						processId: String(refusal.blockingProcess.processId),
						program: refusal.blockingProcess.program,
						role: refusal.blockingProcess.role,
						system,
					});
		case 'server-not-started':
			return intl.formatMessage(
				sessionConnectionMessages.unavailableServerNotStarted,
				systemAnswer(refusal),
			);
		case 'desktop-too-old':
			return intl.formatMessage(sessionConnectionMessages.unavailableDesktopTooOld, {
				command,
				desktopVersion: refusal.desktopVersion,
				hasSessionVersion: String(refusal.sessionVersion !== null),
				sessionVersion: refusal.sessionVersion ?? '',
			});
		case 'session-too-old':
			if (stop !== null && refusal.sessionVersion !== null) {
				const { desktopVersion, sessionVersion } = refusal;
				switch (stop.state) {
					case 'offered':
						return intl.formatMessage(sessionConnectionMessages.unavailableOlderSessionOffered, {
							desktopVersion,
							sessionVersion,
							system,
						});
					case 'opened':
						return intl.formatMessage(sessionConnectionMessages.unavailableOlderSessionOpened, {
							sessionVersion,
							system,
						});
					case 'command':
						return intl.formatMessage(sessionConnectionMessages.unavailableOlderSessionCommand, {
							sessionVersion,
						});
				}
			}
			return intl.formatMessage(sessionConnectionMessages.unavailableSessionTooOld, {
				command,
				desktopVersion: refusal.desktopVersion,
				hasSessionVersion: String(refusal.sessionVersion !== null),
				sessionVersion: refusal.sessionVersion ?? '',
			});
		case 'other-environment':
			return intl.formatMessage(sessionConnectionMessages.unavailableOtherEnvironment);
		case 'development-build-mismatch':
			return intl.formatMessage(sessionConnectionMessages.unavailableDevelopmentBuildMismatch, {
				command,
			});
		case 'store-unavailable':
			return intl.formatMessage(sessionConnectionMessages.unavailableStoreUnavailable, {
				command,
			});
		case 'path-refused':
			return intl.formatMessage(sessionPathRefusalMessages[refusal.cause], {
				command: pathCommand,
				path: refusal.path,
				system: refusal.system,
			});
	}
}

/**
 * Takes the place of a window that never reached its Session, as a TUI that cannot start says why
 * and stops. A refusal names its own remedy, without quitting Desktop: a Session too old to join
 * was already restarted where that keeps its terminals, so its remedy is the stop only the Orchbee
 * that started it can make, which Restart Terminals opens a window for where Main offers it, as the
 * TUI asks for it, or shows the command for where no window opens; a Desktop too old for the
 * Session already switched where the store held a newer version, and one installed later switches
 * to by itself. Besides that restart, trying again is the only effect here, and the Session
 * switcher's, which shows another Session. The window keeps a title-bar strip to be moved by, since
 * no Workbench draws one.
 */
export function SessionUnavailable({
	olderSessionStop,
	onTryAgain,
	refusal,
	sessions,
	system,
}: SessionUnavailableProps): ReactNode {
	const intl = useOrchbeeIntl();
	const source =
		refusal?.reason === 'session-too-old' && refusal.sessionVersion !== null
			? (olderSessionStop ?? NO_STOP)
			: NO_STOP;
	const stop = useSyncExternalStore(source.subscribe, source.getSnapshot);
	return (
		<main
			className={styles['root']}
			data-reason={refusal?.reason ?? 'unavailable'}
			data-slot='session-unavailable'
		>
			<div aria-hidden='true' className={styles['dragRegion']} />
			{sessions === undefined ? null : (
				<StandaloneSessionSwitcher
					sessions={sessions}
					windowControls={system === 'macos' ? 'leading' : 'trailing'}
				/>
			)}
			<div className={styles['content']}>
				<h1 className={styles['title']}>
					{intl.formatMessage(sessionConnectionMessages.unavailableTitle)}
				</h1>
				<p className={styles['description']}>{describe(intl, refusal, system, stop)}</p>
				{stop?.state === 'command' ? <StopCommand command={stop.command} /> : null}
				<div className={styles['actions']}>
					{stop?.state === 'offered' ? (
						<Button data-slot='session-restart-terminals' onClick={source.request}>
							{intl.formatMessage(sessionConnectionMessages.unavailableOlderSessionRestart)}
						</Button>
					) : null}
					<Button data-slot='session-try-again' onClick={onTryAgain} variant='outline'>
						{intl.formatMessage(sessionConnectionMessages.unavailableTryAgain)}
					</Button>
				</div>
			</div>
		</main>
	);
}
