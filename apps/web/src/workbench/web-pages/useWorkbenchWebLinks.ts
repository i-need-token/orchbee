import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { readSetting, type UserSettingsControl } from '../../user-settings';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchPanelTerminal } from '../types/workbench-focused-panel';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import type {
	WorkbenchMachineMarks,
	WorkbenchOtherMachines,
} from '../types/workbench-other-machines';
import type {
	WorkbenchPanelTerminalWebLinks,
	WorkbenchTerminalFileOpenResult,
	WorkbenchTerminalLinkOtherWay,
	WorkbenchTerminalLinkWay,
} from '../types/workbench-terminal-surface';
import type { WorkbenchWebContents } from '../types/workbench-web-contents';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { FloatingPageOpener, type OpenFilePage, type OpenTerminalPage } from './FloatingPageOpener';
import { isLocalWebAddress } from './isLocalWebAddress';

interface UseWorkbenchWebLinksOptions {
	readonly beginTerminalHandover: WorkbenchFocusRouting['beginTerminalHandover'];
	readonly floatingWindows: WorkbenchFloatingWindows;
	/** Opens an address in the system browser; absent where the window has none. */
	readonly openExternal: ((url: string) => void) | undefined;
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** The person's settings, where Open links says how a terminal's web links open. */
	readonly userSettings: UserSettingsControl | undefined;
	/** The Session's commands on pages; absent where it serves none. */
	readonly webContents: WorkbenchWebContents | undefined;
	/** Desktop's pages; null where the window shows none. */
	readonly webPages: WorkbenchWebPages | null;
}

interface WorkbenchWebLinks {
	/** Opens a file as a page of the shown Workspace; null where the window opens no files as pages. */
	readonly openFile: OpenFilePage | null;
	/**
	 * Opens an address a terminal links to or serves as a page of the shown Workspace, whatever Open
	 * links says; null where the window opens no pages.
	 */
	readonly openPage: OpenTerminalPage | null;
	/**
	 * Opens the web addresses that terminals, and the conversations of the Agents in them, show, as Open
	 * links says; absent where the window opens no pages.
	 */
	readonly terminalWebLinks: WorkbenchPanelTerminalWebLinks | undefined;
}

type WebLinkWay = WorkbenchTerminalLinkOtherWay['kind'];

const LINK_COMPLETED: WorkbenchTerminalFileOpenResult = { kind: 'completed' };
const LINK_CANCELLED: WorkbenchTerminalFileOpenResult = { kind: 'cancelled' };
const LINK_FAILED: WorkbenchTerminalFileOpenResult = {
	code: 'page-refused',
	kind: 'failed',
	retryable: true,
};
/** Only the terminal's machine reaches the address, which this computer's browser cannot open. */
const LINK_BLOCKED: WorkbenchTerminalFileOpenResult = {
	code: 'link-policy-blocked',
	kind: 'failed',
	retryable: false,
};
const LOCAL = 'local';

/**
 * How the web addresses of terminals open. A person's `Ctrl`/`Cmd`+click opens one as Open links says:
 * as a page in the shown Workspace's floating window, with the Default profile and on the terminal's
 * machine, or in the system browser. A remote terminal's local address only its machine reaches, so it
 * opens as a page whatever the setting. The pages other Clients ask this window for open there too.
 */
export function useWorkbenchWebLinks({
	beginTerminalHandover,
	floatingWindows,
	openExternal,
	otherMachines,
	projectWorkspaceRuntime: runtime,
	userSettings,
	webContents,
	webPages,
}: UseWorkbenchWebLinksOptions): WorkbenchWebLinks {
	const opener = React.useMemo(
		() =>
			webContents === undefined || webPages === null
				? null
				: new FloatingPageOpener({
						beginTerminalHandover,
						floatingWindows,
						runtime,
						webContents,
						webPages,
					}),
		[beginTerminalHandover, floatingWindows, runtime, webContents, webPages],
	);
	React.useEffect(() => {
		if (opener === null) return undefined;
		const unbind = runtime.bindPageRequests(opener.openRequested);
		return () => {
			unbind();
			opener.dispose();
		};
	}, [opener, runtime]);
	const readMachineMarks = (): WorkbenchMachineMarks | null =>
		otherMachines?.getSnapshot().marks ?? null;
	const machineMarks = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		readMachineMarks,
		readMachineMarks,
	);
	/** A machine's name, as its mark writes it; one no longer saved goes by the start of its identity. */
	const machineName = (machine: string): string =>
		machineMarks?.machines[machine]?.name ?? machine.slice(0, 8);
	/** Where a terminal runs: `local`, or a machine's identity. */
	const terminalMachine = (presentationId: string): string =>
		otherMachines?.getSnapshot().placement?.levels.terminals[presentationId] ?? LOCAL;
	/** The way Open links gives an address of a machine, and whether only that machine reaches it. */
	const linkWay = (machine: string, url: string) => {
		const local = isLocalWebAddress(url);
		const onlyThere = machine !== LOCAL && local;
		const setting =
			userSettings === undefined
				? 'orchbee'
				: readSetting(userSettings.getSnapshot().snapshot, 'terminal.open_links');
		const main: WebLinkWay =
			onlyThere ||
			openExternal === undefined ||
			setting === 'orchbee' ||
			(setting === 'local-in-orchbee' && local)
				? 'orchbee'
				: 'system-browser';
		return { main, onlyThere };
	};
	const otherWay = useMemoizedFn(
		(terminal: WorkbenchPanelTerminal, url: string): WorkbenchTerminalLinkOtherWay => {
			const machine = terminalMachine(terminal.presentationId);
			const { main, onlyThere } = linkWay(machine, url);
			if (main === 'system-browser') return { kind: 'orchbee', onlyOn: null };
			return { kind: 'system-browser', onlyOn: onlyThere ? machineName(machine) : null };
		},
	);
	const open = useMemoizedFn(
		async (
			{ presentationId }: WorkbenchPanelTerminal,
			url: string,
			way: WorkbenchTerminalLinkWay,
			signal: AbortSignal,
		): Promise<WorkbenchTerminalFileOpenResult> => {
			if (opener === null) return LINK_FAILED;
			const machine = terminalMachine(presentationId);
			const { main, onlyThere } = linkWay(machine, url);
			const other: WebLinkWay = main === 'orchbee' ? 'system-browser' : 'orchbee';
			if ((way === 'main' ? main : other) === 'system-browser') {
				if (onlyThere || openExternal === undefined) return LINK_BLOCKED;
				openExternal(url);
				return LINK_COMPLETED;
			}
			const context = { markCommitted: () => undefined, signal };
			const opened = await opener.openLinked(context, { machine, presentationId, url });
			if (opened.kind === 'completed') return LINK_COMPLETED;
			return opened.kind === 'cancelled' ? LINK_CANCELLED : LINK_FAILED;
		},
	);
	const opensPages = opener !== null;
	const terminalWebLinks = React.useMemo<WorkbenchPanelTerminalWebLinks | undefined>(
		() => (opensPages ? { open, otherWay } : undefined),
		[open, opensPages, otherWay],
	);
	return {
		openFile: webContents?.opensFiles === true ? (opener?.openFile ?? null) : null,
		openPage: opener?.openLinked ?? null,
		terminalWebLinks,
	};
}
