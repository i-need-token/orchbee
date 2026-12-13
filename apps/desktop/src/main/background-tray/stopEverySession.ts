import type {
	DesktopQuitAllFailure,
	DesktopQuitAllFailureReason,
} from './desktop-background-lifecycle';
import type { DesktopSessionStopResult } from './DesktopSessionStop';

/** The Sessions' process ends each stop within 65 seconds; this bounds one that never answers. */
const ANSWER_MILLISECONDS = 75_000;

/**
 * How one Session's stop through this computer's Sessions' process ended: `done`; `refused` when
 * nothing changed, with the reason `session stop` gives; `failed` when it could not finish, with
 * the stage or reason that failed, or no reason when the process ended first.
 */
interface DesktopListedSessionStopAnswer {
	readonly outcome: 'done' | 'failed' | 'refused';
	readonly reason: string | null;
}

/** One Session's stop as the Sessions' process carries it out, as the Session switcher's Stop does. */
export interface DesktopListedSessionStop {
	readonly answer: Promise<DesktopListedSessionStopAnswer>;
	/** The Session's label, as the switcher shows it. */
	readonly label: string;
}

export type DesktopEverySessionStopResult =
	| { readonly failures: readonly DesktopQuitAllFailure[]; readonly kind: 'failed' }
	| { readonly kind: 'stopped' };

/**
 * Quit All's stop: every Session of this computer through the Sessions' process, side by side,
 * where `stopListed` starts them; where it cannot, the window's Session alone, through its page. It
 * has stopped once every stop has completed; otherwise it names each Session that did not stop and
 * why, by its label where it stopped more than one.
 */
export async function stopEverySession(
	stopListed: () => readonly DesktopListedSessionStop[] | undefined,
	stopWindowSession: () => Promise<DesktopSessionStopResult>,
): Promise<DesktopEverySessionStopResult> {
	const listed = stopListed();
	if (listed === undefined || listed.length === 0) {
		const result = await stopWindowSession();
		return result.kind === 'stopped'
			? result
			: { failures: [{ reason: result.reason, session: null }], kind: 'failed' };
	}
	let timer: ReturnType<typeof setTimeout> | undefined;
	const unanswered = new Promise<undefined>((resolve) => {
		timer = setTimeout(resolve, ANSWER_MILLISECONDS, undefined);
	});
	const named = listed.length > 1;
	const outcomes = await Promise.all(
		listed.map(async ({ answer, label }): Promise<DesktopQuitAllFailure | null> => {
			const settled = await Promise.race([answer, unanswered]).catch(() => undefined);
			const reason = settled === undefined ? 'unconfirmed' : failureReason(settled);
			return reason === null ? null : { reason, session: named ? label : null };
		}),
	).finally(() => clearTimeout(timer));
	const failures = outcomes.filter((failure) => failure !== null);
	return failures.length === 0 ? { kind: 'stopped' } : { failures, kind: 'failed' };
}

/**
 * Why a Session's stop left it running, or null where it stopped: done, or a Session the process no
 * longer finds, which runs nothing. A failure reads by the reason `session stop` names it
 * (apps/orchbee/docs/native-cli-query.md), and `thread` and `unavailable` say the process or Main
 * could not carry the request; any other reason cannot say that nothing was sent, so the Session
 * may have stopped and reads as unconfirmed.
 */
function failureReason({
	outcome,
	reason,
}: DesktopListedSessionStopAnswer): DesktopQuitAllFailureReason | null {
	if (outcome === 'done') return null;
	if (outcome === 'refused') return reason === 'not-found' ? null : 'not-sent';
	switch (reason) {
		case 'draining':
			return 'busy';
		case 'exit-unsupported':
		case 'predates-handshake':
		case 'terminals-open':
			return 'unmanaged';
		case 'rejected':
			return 'refused';
		case 'stop-failed':
			return 'stop-failed';
		case 'thread':
		case 'transport':
		case 'unavailable':
			return 'not-sent';
		default:
			return 'unconfirmed';
	}
}
