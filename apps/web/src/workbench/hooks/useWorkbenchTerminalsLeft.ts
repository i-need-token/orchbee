import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalsLeftRequests } from '../model/WorkbenchTerminalsLeftRequests';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchClientUpdate } from '../types/workbench-client-update';
import {
	locateWorkbenchTerminal,
	type WorkbenchTerminalLocation,
} from '../utils/locateWorkbenchTerminal';
import { findActiveTerminalFocusTarget } from '../utils/workbench-terminal-focus-target';
import type { WorkbenchConfirmationTerminal } from '../components/workbench-confirmation-dialog/WorkbenchConfirmationDialog';

/** The question before the terminals left on older Hosts restart. */
export interface WorkbenchTerminalsLeftConfirmationView {
	readonly cancel: () => void;
	readonly cancelLabel: string;
	readonly confirm: () => void;
	readonly confirmLabel: string;
	readonly description: string;
	readonly terminals: readonly WorkbenchConfirmationTerminal[];
	readonly title: string;
}

export interface WorkbenchTerminalsLeftView {
	readonly confirmation: WorkbenchTerminalsLeftConfirmationView | null;
	/** What the status line says while terminals are left, with the action that asks; null for none. */
	readonly offer: {
		readonly actionLabel: string;
		readonly message: string;
		readonly open: () => void;
	} | null;
}

interface UseWorkbenchTerminalsLeftOptions {
	/** The authority as the host gave it: the restart says its own failure, once for every terminal. */
	readonly authority: WorkbenchAuthority;
	readonly clientUpdate: WorkbenchClientUpdate | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** Says that `count` terminals did not restart and keep running on Orchbee `version`. */
	readonly reportFailed: (count: number, version: string) => void;
	/** Asks from surfaces beside the Workbench, as About › Updates does. */
	readonly requests?: WorkbenchTerminalsLeftRequests | undefined;
}

interface Asking {
	readonly hostVersion: string;
	readonly targets: readonly WorkbenchTerminalLocation[];
	readonly version: string;
}

const NO_OFFER = (): null => null;
const NO_SUBSCRIPTION = (): (() => void) => () => undefined;

/**
 * The terminals a Session that runs this Client's version left on older Terminal Hosts, as the host
 * names them: the status line says how many run on which version, and Restart terminals… asks, listing
 * them by the names the Workbench shows, before each starts again in its folder on this version
 * through the terminal's own Change machine to this computer, one at a time. Cancel only closes the
 * question; nothing asks again by itself, and a question whose terminals are no longer left closes.
 * Terminals that did not restart are said once, and the host reads what is left again.
 */
export function useWorkbenchTerminalsLeft({
	authority,
	clientUpdate,
	projectWorkspaceRuntime,
	reportFailed,
	requests,
}: UseWorkbenchTerminalsLeftOptions): WorkbenchTerminalsLeftView {
	const intl = useOrchbeeIntl();
	const offer = React.useSyncExternalStore(
		clientUpdate?.subscribe ?? NO_SUBSCRIPTION,
		clientUpdate?.getSnapshot ?? NO_OFFER,
		clientUpdate?.getSnapshot ?? NO_OFFER,
	);
	const left = offer?.kind === 'terminals-left' ? offer : null;
	const [asking, setAsking] = React.useState<Asking | null>(null);
	const [restarting, setRestarting] = React.useState(false);
	if (asking !== null && left === null) setAsking(null);
	const terminalPresentation = authority.terminalPresentation;
	const open = useMemoizedFn(() => {
		if (left === null || restarting || terminalPresentation === undefined) return;
		const targets = left.terminalIds.flatMap((terminalId) => {
			const presentationId = terminalPresentation(terminalId);
			const location =
				presentationId === null
					? null
					: locateWorkbenchTerminal(projectWorkspaceRuntime, presentationId);
			return location === null ? [] : [location];
		});
		if (targets.length === 0) return;
		setAsking({ hostVersion: left.hostVersion, targets, version: left.version });
	});
	React.useEffect(() => requests?.subscribe(open), [open, requests]);
	// The status line's action left with the question; the keys go back to the terminal.
	React.useEffect(() => {
		if (!restarting) return;
		const active = document.activeElement;
		if (active === null || active === document.body) {
			findActiveTerminalFocusTarget(projectWorkspaceRuntime)?.focus();
		}
	}, [projectWorkspaceRuntime, restarting]);
	const restart = useMemoizedFn(async ({ hostVersion, targets }: Asking) => {
		setAsking(null);
		setRestarting(true);
		const context = { markCommitted: () => undefined, signal: new AbortController().signal };
		let failed = 0;
		try {
			for (const target of targets) {
				const result = await authority
					.change(context, {
						level: {
							kind: 'terminal',
							panelId: target.panelId,
							...(target.presentationId === undefined
								? {}
								: { presentationId: target.presentationId }),
							tabId: target.tabId,
							terminalContextId: target.terminalContextId,
						},
						machine: 'local',
						type: 'machine-set',
						whenIdle: false,
					})
					.catch(() => null);
				if (result?.kind !== 'completed' && result?.kind !== 'unchanged') failed += 1;
			}
		} finally {
			setRestarting(false);
			clientUpdate?.refresh?.();
		}
		if (failed > 0) reportFailed(failed, hostVersion);
	});
	const confirmation: WorkbenchTerminalsLeftConfirmationView | null =
		asking === null
			? null
			: {
					cancel: () => setAsking(null),
					cancelLabel: intl.formatMessage(workbenchMessages.panelCancel),
					confirm: () => void restart(asking),
					confirmLabel: intl.formatMessage(workbenchMessages.updateTerminalsLeftConfirm),
					description: intl.formatMessage(workbenchMessages.updateTerminalsLeftDescription, {
						activeVersion: asking.version,
					}),
					terminals: asking.targets.map((target) => ({
						key: `${target.terminalContextId}:${target.tabId}:${target.panelId}:${target.presentationId ?? ''}`,
						title: target.title,
						workspaceName: target.workspaceName,
					})),
					title: intl.formatMessage(workbenchMessages.updateTerminalsLeftTitle, {
						count: asking.targets.length,
					}),
				};
	return {
		confirmation,
		offer:
			left === null || restarting || terminalPresentation === undefined
				? null
				: {
						actionLabel: intl.formatMessage(workbenchMessages.updateTerminalsLeftAction),
						message: intl.formatMessage(workbenchMessages.updateTerminalsLeftNotice, {
							count: left.terminalIds.length,
							version: left.hostVersion,
						}),
						open,
					},
	};
}
