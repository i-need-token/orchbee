import { createTypedActionRuntime, type ActionRuntime, type ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { marksNewVersion } from '../../client-update-progress';
import { invokeWorkbenchClientUpdate } from '../actions/invokeWorkbenchClientUpdate';
import { registerWorkbenchClientUpdateAction } from '../actions/registerWorkbenchClientUpdateAction';
import type { WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import { readUpdateStanding } from '../model/readUpdateStanding';
import { requestableUpdateOffer } from '../model/requestableUpdateOffer';
import type {
	WorkbenchClientUpdate,
	WorkbenchUpdateInstallState,
	WorkbenchUpdateOffer,
	WorkbenchUpdateWait,
} from '../types/workbench-client-update';

/** A move of the Session onto this window's version, as Update offers it. */
export type WorkbenchSessionUpdateOffer = Extract<WorkbenchUpdateOffer, { kind: 'session' }>;

/**
 * What the rail shows of Update, with the same identity until that changes: its `sign`, while a
 * press can carry the offer out and from then on until the window switched, which reads the version
 * and where the update stands from `source` by itself; or only the `mark` on the way to About, while
 * a newer version is out that nothing has downloaded.
 */
export interface WorkbenchClientUpdateView {
	readonly onUpdate: () => void;
	/** Whether a sign of it says a step or why it stands still, and not only that it is there. */
	readonly saysStanding: boolean;
	readonly shows: 'mark' | 'sign';
	readonly source: Pick<
		WorkbenchClientUpdate,
		'getNotes' | 'getProgress' | 'getSnapshot' | 'ownVersion' | 'subscribe'
	>;
}

interface UseWorkbenchClientUpdateOptions {
	readonly clientUpdate: WorkbenchClientUpdate | undefined;
	/**
	 * Where Update is registered: the host's scope when the host's own surfaces, such as Settings'
	 * About, run it too, else the Workbench's. The rail runs it from `scope`, at or below it.
	 */
	readonly registrationScope: ActionScope;
	/**
	 * Shows, in the window's notice, that launching the newer window failed, and what to do: try
	 * again, or Reconnect once a confirmed Host replacement had stopped the Session (`sessionStopped`).
	 */
	readonly reportFailed: (sessionStopped: boolean) => void;
	/** Shows, in the window's notice, that the Session ran the version after all, so nothing restarts. */
	readonly reportHostReplacementWithdrawn: () => void;
	/** Shows, in the window's notice, that a clicked install runs, and withdraws it or says it failed. */
	readonly reportInstall: (state: WorkbenchUpdateInstallState) => void;
	/**
	 * Shows, in the window's notice, that a Session move runs or why it waits, and withdraws that
	 * notice once no move is offered (`null`).
	 */
	readonly reportSessionUpdate: (offer: WorkbenchSessionUpdateOffer | null) => void;
	/** Shows, in the window's notice, that Update had nothing to carry out when it ran. */
	readonly reportUnavailable: () => void;
	/**
	 * Shows why the update waits, in the window's notice, and whether the Session moves by itself
	 * once that ends.
	 */
	readonly reportWaiting: (reason: WorkbenchUpdateWait, movesItself: boolean) => void;
	/**
	 * Shows how many managed machines the update first waits for, in the window's status notice; 0
	 * withdraws it.
	 */
	readonly reportUpdatingMachines: (pending: number) => void;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	/** Suppresses the window notice on async launch failure while Settings presents its own. */
	readonly suppressFailureNotice?: boolean | undefined;
}

const NO_OFFER = (): null => null;
const NO_SUBSCRIPTION = (): (() => void) => () => undefined;

/** What the rail shows of the update `clientUpdate` offers now, or null for nothing. */
function shownUpdate(
	clientUpdate: WorkbenchClientUpdate | undefined,
): WorkbenchClientUpdateView['shows'] | null {
	if (clientUpdate === undefined) return null;
	if (marksNewVersion(clientUpdate)) return 'mark';
	const progress = clientUpdate.getProgress?.() ?? null;
	return progress === null && requestableUpdateOffer(clientUpdate) === null ? null : 'sign';
}

/**
 * Update, while the host offers a newer version or a move of an older Session onto this window's
 * version: its Action, registered again whenever it becomes or stops being something a press can
 * carry out, so every surface reads its availability anew, what the rail shows of it, and the notice
 * the host's progress, waiting or failure answer shows, whichever surface asked. A Session move says
 * in the notice that it runs, and why it waits once it could not happen.
 */
export function useWorkbenchClientUpdate({
	clientUpdate,
	registrationScope,
	reportFailed,
	reportHostReplacementWithdrawn,
	reportInstall,
	reportSessionUpdate,
	reportUnavailable,
	reportUpdatingMachines,
	reportWaiting,
	runtime,
	scope,
	suppressFailureNotice = false,
}: UseWorkbenchClientUpdateOptions): WorkbenchClientUpdateView | undefined {
	const subscribe = clientUpdate?.subscribe ?? NO_SUBSCRIPTION;
	const readOffer = clientUpdate?.getSnapshot ?? NO_OFFER;
	const offer = React.useSyncExternalStore(subscribe, readOffer, readOffer);
	const readRequestable = (): WorkbenchUpdateOffer | null =>
		clientUpdate === undefined ? null : requestableUpdateOffer(clientUpdate);
	const requestable = React.useSyncExternalStore(subscribe, readRequestable, readRequestable);
	const readShown = (): WorkbenchClientUpdateView['shows'] | null => shownUpdate(clientUpdate);
	const shows = React.useSyncExternalStore(subscribe, readShown, readShown);
	const readSaysStanding = (): boolean => {
		const { running, stopped } = readUpdateStanding(
			readOffer(),
			clientUpdate?.getProgress?.() ?? null,
		);
		return running !== null || stopped !== null;
	};
	const saysStanding = React.useSyncExternalStore(subscribe, readSaysStanding, readSaysStanding);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(runtime),
		[runtime],
	);
	React.useEffect(() => {
		if (clientUpdate === undefined) return undefined;
		const registration = registerWorkbenchClientUpdateAction({
			clientUpdate,
			scope: registrationScope,
			typedRuntime,
		});
		return () => registration.dispose();
	}, [clientUpdate, registrationScope, requestable, typedRuntime]);
	const sessionOffer = offer?.kind === 'session' ? offer : null;
	React.useEffect(() => reportSessionUpdate(sessionOffer), [reportSessionUpdate, sessionOffer]);
	React.useEffect(
		() =>
			clientUpdate?.subscribeWaiting((reason, movesItself) => {
				// A Session move's own notice already names why it waits.
				const current = clientUpdate.getSnapshot();
				if (current?.kind === 'session') reportSessionUpdate(current);
				else reportWaiting(reason, movesItself);
			}),
		[clientUpdate, reportSessionUpdate, reportWaiting],
	);
	React.useEffect(
		() => clientUpdate?.subscribeInstall?.(reportInstall),
		[clientUpdate, reportInstall],
	);
	React.useEffect(
		() => clientUpdate?.subscribeHostReplacementWithdrawn?.(reportHostReplacementWithdrawn),
		[clientUpdate, reportHostReplacementWithdrawn],
	);
	React.useEffect(
		() =>
			clientUpdate?.subscribeMachines?.((pending) => {
				// Once no machine holds it, a Session move says again that it runs.
				const current = clientUpdate.getSnapshot();
				if (pending === 0 && current?.kind === 'session' && current.state === 'updating') {
					reportSessionUpdate(current);
				} else reportUpdatingMachines(pending);
			}),
		[clientUpdate, reportSessionUpdate, reportUpdatingMachines],
	);
	React.useEffect(() => {
		if (suppressFailureNotice) return undefined;
		return clientUpdate?.subscribeFailed?.(reportFailed);
	}, [clientUpdate, reportFailed, suppressFailureNotice]);
	const onUpdate = useMemoizedFn((): void =>
		invokeWorkbenchClientUpdate(runtime, scope, { onUnavailable: reportUnavailable }),
	);
	return React.useMemo(
		() =>
			clientUpdate === undefined || shows === null
				? undefined
				: { onUpdate, saysStanding, shows, source: clientUpdate },
		[clientUpdate, onUpdate, saysStanding, shows],
	);
}
