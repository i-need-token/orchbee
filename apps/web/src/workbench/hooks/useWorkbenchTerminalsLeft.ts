import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	collectWorkbenchTerminalDestinations,
	type WorkbenchAgentDestination,
	type WorkbenchAgentNavigationInput,
} from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalsLeftChannel } from '../model/WorkbenchTerminalsLeftChannel';
import type { WorkbenchWorkspaceAgentRowView } from '../types/workbench-agent-overview';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchClientUpdate } from '../types/workbench-client-update';
import { findActiveTerminalFocusTarget } from '../utils/workbench-terminal-focus-target';

/** One terminal left on an older Terminal Host, as the list shows it. */
export interface WorkbenchTerminalLeftRow {
	/** Its Agent as its sidebar row shows it; null for a terminal that runs none. */
	readonly agent: WorkbenchWorkspaceAgentRowView | null;
	/** Closes the list and shows the terminal, as its sidebar row does. */
	readonly goTo: () => void;
	readonly key: string;
	/** The name it goes by where the person finds it: its sidebar row's, else its Tab's or Panel's. */
	readonly name: string;
	/** Restarts it now, after any restart already asked for; null while it restarts. */
	readonly restart: (() => void) | null;
	/** Restarting, or waiting its turn to; failed once a restart did not restart it; else null. */
	readonly state: 'failed' | 'restarting' | null;
	readonly workspaceName: string;
}

/** The list of the terminals left, which only a person's choice restarts. */
export interface WorkbenchTerminalsLeftList {
	readonly close: () => void;
	/** Where the keys go once the list closed: nowhere for Go to, which hands them to its terminal. */
	readonly finalFocus: () => boolean | HTMLElement;
	/** Shows the terminal Go to closed the list for, once it has closed. */
	readonly onClosed: () => void;
	readonly open: boolean;
	/** Restarts every row not restarting yet, one at a time; null while every row restarts. */
	readonly restartAll: (() => void) | null;
	readonly rows: readonly WorkbenchTerminalLeftRow[];
}

export interface WorkbenchTerminalsLeftView {
	readonly list: WorkbenchTerminalsLeftList;
	/** What the status line says while a terminal is left and not restarting, and its button. */
	readonly notice: {
		readonly actionLabel: string;
		readonly message: string;
		readonly open: () => void;
	} | null;
}

interface UseWorkbenchTerminalsLeftOptions {
	/** The sidebar's Agent rows by Presentation, whose names and states the rows show. */
	readonly agentRows: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>;
	/** The authority as the host gave it: a restart says its own failure on its row. */
	readonly authority: WorkbenchAuthority;
	/** The surfaces beside the Workbench, as About › Updates, that show its notice and open its list. */
	readonly channel?: WorkbenchTerminalsLeftChannel | undefined;
	readonly clientUpdate: WorkbenchClientUpdate | undefined;
	/** Goes to a terminal as its sidebar row does. */
	readonly navigate: (input: WorkbenchAgentNavigationInput) => void;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/** A restart asked for: running or waiting its turn, done, or failed. */
type RestartState = 'failed' | 'restarted' | 'restarting';

interface LeftTerminal {
	readonly destination: WorkbenchAgentDestination;
	/** Whether it is its Tab's only terminal, which the Tab strip names. */
	readonly soleInTab: boolean;
	readonly state: RestartState | undefined;
	readonly terminalId: string;
}

/** The terminals the list showed last, by their ids and restart states. */
interface ShownTerminals {
	readonly key: string;
	readonly terminals: readonly LeftTerminal[];
}

const NO_OFFER = (): null => null;
const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NO_RESTARTS: ReadonlyMap<string, RestartState> = new Map();
const NONE_SHOWN: ShownTerminals = { key: '', terminals: [] };

/**
 * The terminals a Session that runs this Client's version left on older Terminal Hosts, as the host
 * names them, in the sidebar's order and by the names the person finds them by. The status line
 * names the first of them and how many more, and its button opens the list; nothing restarts until
 * the person chooses Restart on a row or Restart all, which restart through the terminal's own
 * Change machine to this computer, one at a time and without asking again. A failure stays on its
 * row, and a restarted terminal leaves the list, which closes once none is left and shows its last
 * rows while it closes. Closing the list stops no restart, and the terminals not restarted are
 * named again.
 */
export function useWorkbenchTerminalsLeft({
	agentRows,
	authority,
	channel,
	clientUpdate,
	navigate,
	projectWorkspaceRuntime,
}: UseWorkbenchTerminalsLeftOptions): WorkbenchTerminalsLeftView {
	const intl = useOrchbeeIntl();
	const offer = React.useSyncExternalStore(
		clientUpdate?.subscribe ?? NO_SUBSCRIPTION,
		clientUpdate?.getSnapshot ?? NO_OFFER,
		clientUpdate?.getSnapshot ?? NO_OFFER,
	);
	const left = offer?.kind === 'terminals-left' ? offer : null;
	const terminalPresentation = authority.terminalPresentation;
	// While terminals are left, a terminal that restarted, moved or closed changes the rows.
	const readTopology = (): string | null =>
		left === null ? null : projectWorkspaceRuntime.getTerminalTopologyRevision();
	React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeTerminalTopology,
		readTopology,
		readTopology,
	);
	const [restarts, setRestarts] = React.useState(NO_RESTARTS);
	const [listOpen, setListOpen] = React.useState(false);
	const queueReference = React.useRef<string[]>([]);
	const drainingReference = React.useRef(false);
	const openerReference = React.useRef<Element | null>(null);
	const goingToReference = React.useRef<WorkbenchAgentDestination | null>(null);

	const terminals: LeftTerminal[] = [];
	if (left !== null && terminalPresentation !== undefined) {
		const byPresentation = new Map<string, string>();
		for (const terminalId of left.terminalIds) {
			const presentationId = terminalPresentation(terminalId);
			if (presentationId !== null) byPresentation.set(presentationId, terminalId);
		}
		if (byPresentation.size > 0) {
			const destinations = collectWorkbenchTerminalDestinations(projectWorkspaceRuntime);
			const tabKey = (destination: WorkbenchAgentDestination): string =>
				`${destination.terminalContextId} ${destination.tabId}`;
			const perTab = new Map<string, number>();
			for (const destination of destinations) {
				perTab.set(tabKey(destination), (perTab.get(tabKey(destination)) ?? 0) + 1);
			}
			for (const destination of destinations) {
				const terminalId = byPresentation.get(destination.presentationId);
				if (terminalId === undefined) continue;
				const state = restarts.get(terminalId);
				if (state === 'restarted') continue;
				const soleInTab = perTab.get(tabKey(destination)) === 1;
				terminals.push({ destination, soleInTab, state, terminalId });
			}
		}
	}
	if (listOpen && terminals.length === 0) setListOpen(false);
	// A list that closes once the last terminal left shows its last rows until it is gone.
	const shownKey = terminals
		.map(({ state, terminalId }) => `${terminalId}:${state ?? ''}`)
		.join(' ');
	const [lastShown, setLastShown] = React.useState(NONE_SHOWN);
	if (terminals.length > 0 && lastShown.key !== shownKey) {
		setLastShown({ key: shownKey, terminals });
	}
	const listed = terminals.length > 0 ? terminals : lastShown.terminals;

	const setRestart = (terminalIds: readonly string[], state: RestartState): void =>
		setRestarts((current) => {
			const next = new Map(current);
			for (const terminalId of terminalIds) next.set(terminalId, state);
			return next;
		});
	// One restart, where the Workbench shows the terminal by the time its turn comes.
	const restartNow = useMemoizedFn(async (terminalId: string): Promise<void> => {
		const presentationId = authority.terminalPresentation?.(terminalId) ?? null;
		const destination =
			presentationId === null
				? undefined
				: collectWorkbenchTerminalDestinations(projectWorkspaceRuntime).find(
						(candidate) => candidate.presentationId === presentationId,
					);
		if (destination === undefined) {
			setRestart([terminalId], 'restarted');
			return;
		}
		let restarted = false;
		try {
			const result = await authority.change(
				{ markCommitted: () => undefined, signal: new AbortController().signal },
				{
					level: {
						kind: 'terminal',
						panelId: destination.panelId,
						...(destination.terminalPosition.kind === 'primary'
							? {}
							: { presentationId: destination.presentationId }),
						tabId: destination.tabId,
						terminalContextId: destination.terminalContextId,
					},
					machine: 'local',
					type: 'machine-set',
					whenIdle: false,
				},
			);
			restarted = result.kind === 'completed' || result.kind === 'unchanged';
		} catch {
			restarted = false;
		}
		setRestart([terminalId], restarted ? 'restarted' : 'failed');
		clientUpdate?.refresh?.();
	});
	const drain = useMemoizedFn(async (): Promise<void> => {
		if (drainingReference.current) return;
		drainingReference.current = true;
		try {
			for (
				let terminalId = queueReference.current.shift();
				terminalId !== undefined;
				terminalId = queueReference.current.shift()
			) {
				await restartNow(terminalId);
			}
		} finally {
			drainingReference.current = false;
		}
	});
	const restart = useMemoizedFn((terminalIds: readonly string[]): void => {
		const asked = terminalIds.filter(
			(terminalId) =>
				restarts.get(terminalId) !== 'restarting' && !queueReference.current.includes(terminalId),
		);
		if (asked.length === 0) return;
		queueReference.current.push(...asked);
		setRestart(asked, 'restarting');
		void drain();
	});
	const open = useMemoizedFn((): void => {
		if (terminals.length === 0) return;
		goingToReference.current = null;
		openerReference.current = document.activeElement;
		setListOpen(true);
	});
	React.useEffect(() => channel?.subscribeShow(open), [channel, open]);
	const close = useMemoizedFn((): void => setListOpen(false));
	const goTo = useMemoizedFn((destination: WorkbenchAgentDestination): void => {
		goingToReference.current = destination;
		setListOpen(false);
	});
	// The terminal takes the keys only once the modal list no longer holds them.
	const onClosed = useMemoizedFn((): void => {
		const destination = goingToReference.current;
		goingToReference.current = null;
		if (destination === null) return;
		navigate({
			presentationId: destination.presentationId,
			terminal: true,
			workspaceId: destination.workspaceId,
		});
	});
	const finalFocus = useMemoizedFn((): boolean | HTMLElement => {
		if (goingToReference.current !== null) return false;
		const opener = openerReference.current;
		if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
			return opener;
		}
		return findActiveTerminalFocusTarget(projectWorkspaceRuntime) ?? true;
	});

	const toRow = (terminal: LeftTerminal): WorkbenchTerminalLeftRow => {
		const { destination, state, terminalId } = terminal;
		const agent = agentRows.get(destination.presentationId) ?? null;
		return {
			agent,
			goTo: () => goTo(destination),
			key: terminalId,
			name: terminalName(agent, terminal),
			restart: state === 'restarting' ? null : () => restart([terminalId]),
			state: state === 'restarting' || state === 'failed' ? state : null,
			workspaceName: destination.workspaceName,
		};
	};
	const rows = listed.map(toRow);
	const startable = terminals.map(toRow).filter((row) => row.state !== 'restarting');
	const startableIds = startable.map((row) => row.key);
	const [first] = startable;
	const message =
		first === undefined
			? null
			: intl.formatMessage(workbenchMessages.updateTerminalsLeftNotice, {
					count: startable.length,
					title: first.name,
					workspace: first.workspaceName,
				});
	const count = startable.length;
	React.useEffect(() => {
		channel?.publish(message === null ? null : { count, message });
	}, [channel, count, message]);
	React.useEffect(() => () => channel?.publish(null), [channel]);
	return {
		list: {
			close,
			finalFocus,
			onClosed,
			open: listOpen,
			restartAll: startable.length === 0 ? null : () => restart(startableIds),
			rows,
		},
		notice:
			message === null
				? null
				: {
						actionLabel: intl.formatMessage(workbenchMessages.updateTerminalsLeftAction, {
							count: startable.length,
						}),
						message,
						open,
					},
	};
}

/**
 * The name the person finds the terminal by: an Agent's title, else the Agent, as its sidebar row
 * names it; else the Tab's name when it is the Tab's only terminal, as the Tab strip shows it; else
 * the terminal's own, as its Panel names it.
 */
function terminalName(
	agent: WorkbenchWorkspaceAgentRowView | null,
	{ destination, soleInTab }: LeftTerminal,
): string {
	if (agent !== null) return agent.titleLabel === '' ? agent.agentLabel : agent.titleLabel;
	return soleInTab ? destination.tabTitle : destination.terminalTitle;
}
