import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileHover, FileLinkHover } from '../../file-hover';
import type { FileOverlayOpenFile } from '../../file-overlay';
import type { FileSessionRegistry } from '../../file-session';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchPanelTerminal } from '../types/workbench-focused-panel';
import type {
	WorkbenchPanelTerminalFileLinks,
	WorkbenchTerminalFileMatch,
	WorkbenchTerminalFileOpenResult,
	WorkbenchTerminalFileTarget,
} from '../types/workbench-terminal-surface';
import { TerminalFileFinder } from './TerminalFileFinder';
import { TerminalFileLinkProbe, type TerminalFileLinkPlace } from './TerminalFileLinkProbe';

interface UseWorkbenchTerminalFileLinksOptions {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** The window's card that looks into the file of a link. */
	readonly fileHover: FileHover;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** The machine that holds a Workspace's files, or that runs a terminal, given by its Presentation. */
	readonly machineOf: (id: string) => string;
	/** The Client's file sessions, which state a link's path; without them no link opens a file. */
	readonly sessions: FileSessionRegistry | null;
	/** Where the terminal a Panel shows stands; absent where nothing reads it. */
	readonly terminalDirectory: WorkbenchAuthority['terminalDirectory'];
	/** The active Workspace, whose terminals the terminal area shows; null outside a Workspace. */
	readonly workspaceId: string | null;
}

const NOTHING_RESTS = (): void => undefined;

/** How long the whole path of what a link names is looked for, well past who waits for it, in ms. */
const WHOLE_PATH_MS = 5_000;

const CANCELLED: WorkbenchTerminalFileOpenResult = { kind: 'cancelled' };

function failed(code: string): WorkbenchTerminalFileOpenResult {
	return { code, kind: 'failed', retryable: false };
}

/**
 * Terminal file links in a window that offers the File Bar: a followed link's file opens in the file
 * overlay, as `openTerminalFileLink` does it, from the files of the machine that runs the terminal.
 * That code loads as its own chunk the first time a link is followed, and a chunk that fails to load
 * fails the link as a file that cannot open does. While the pointer rests on a link,
 * `TerminalFileLinkProbe` asks whether following it would open a file, and tells where that file is
 * once its path may be copied; `lookIntoTerminalFile`, in a chunk of its own as well, then reads what
 * the window's card shows of that file. `TerminalFileFinder` lists the files under where a terminal
 * stands for the conversation of the Agent it runs, and `readTerminalPicture`, in another chunk,
 * reads the pictures that conversation names.
 */
export function useWorkbenchTerminalFileLinks({
	actionScope,
	fileHover,
	machineOf,
	openFile,
	sessions,
	terminalDirectory,
	workspaceId,
}: UseWorkbenchTerminalFileLinksOptions): WorkbenchPanelTerminalFileLinks | undefined {
	const intl = useOrchbeeIntl();
	const locale = resolveOrchbeeLocale([intl.locale]);
	const [probes] = React.useState(() => new TerminalFileLinkProbe());
	const [finder] = React.useState(() => new TerminalFileFinder());
	React.useEffect(() => () => probes.clear(), [probes, sessions]);
	React.useEffect(() => () => finder.clear(), [finder, sessions]);
	/** Where a link in the terminal names its files, which a Workspace in view holds. */
	const placeOf = (terminal: WorkbenchPanelTerminal, shown: string): TerminalFileLinkPlace => {
		// A terminal that runs on another machine than its Workspace's names that machine's files,
		// which a session of its own reads, where the Session can name terminals.
		const elsewhere =
			sessions?.capabilities.has('files-terminal') === true &&
			machineOf(terminal.presentationId) !== machineOf(shown);
		return {
			presentationId: terminal.presentationId,
			terminal: elsewhere ? terminal.presentationId : null,
			terminalDirectory: async () => (await terminalDirectory?.(shown, terminal)) ?? null,
			workspaceId: shown,
		};
	};
	const open = useMemoizedFn(
		async (
			terminal: WorkbenchPanelTerminal,
			target: WorkbenchTerminalFileTarget,
			signal: AbortSignal,
		): Promise<WorkbenchTerminalFileOpenResult> => {
			// A link is followed in a shown terminal, which the active Workspace holds.
			if (sessions === null || workspaceId === null) return failed('no-workspace');
			const link = { ...placeOf(terminal, workspaceId), actionScope, openFile, sessions };
			return import('./openTerminalFileLink').then(
				(loaded) =>
					signal.aborted ? CANCELLED : loaded.openTerminalFileLink(link, target, signal),
				() => failed('failed'),
			);
		},
	);
	const probe = useMemoizedFn(
		async (
			terminal: WorkbenchPanelTerminal,
			target: WorkbenchTerminalFileTarget,
			signal: AbortSignal,
		): Promise<boolean | null> => {
			if (sessions === null || workspaceId === null) return null;
			return probes.probe(sessions, placeOf(terminal, workspaceId), target, signal);
		},
	);
	const hover = useMemoizedFn(
		(
			terminal: WorkbenchPanelTerminal,
			{ lines, path: named, ...link }: FileLinkHover,
		): (() => void) => {
			if (sessions === null || workspaceId === null) return NOTHING_RESTS;
			const place = placeOf(terminal, workspaceId);
			return fileHover.rest(
				{ ...link, key: JSON.stringify([terminal.presentationId, named, lines]) },
				async (show, signal) => {
					const path = await probes.file(sessions, place, { path: named }, signal);
					if (path === null || signal.aborted) return;
					const { lookIntoTerminalFile } = await import('./lookIntoTerminalFile');
					if (signal.aborted) return;
					await lookIntoTerminalFile(sessions, place, { lines, path }, locale, show, signal);
				},
			);
		},
	);
	const wholePath = useMemoizedFn(
		async (
			terminal: WorkbenchPanelTerminal,
			target: WorkbenchTerminalFileTarget,
		): Promise<string | null> => {
			if (sessions === null || workspaceId === null) return null;
			const signal = AbortSignal.timeout(WHOLE_PATH_MS);
			return probes.wholePath(sessions, placeOf(terminal, workspaceId), target, signal);
		},
	);
	const find = useMemoizedFn(
		async (
			terminal: WorkbenchPanelTerminal,
			query: string,
			named: readonly string[],
			signal: AbortSignal,
		): Promise<readonly WorkbenchTerminalFileMatch[] | null> => {
			if (sessions === null || workspaceId === null) return null;
			return finder.find(sessions, placeOf(terminal, workspaceId), query, named, signal);
		},
	);
	const readImage = useMemoizedFn(
		async (
			terminal: WorkbenchPanelTerminal,
			path: string,
			namedBy: 'agent' | 'person',
		): Promise<string | null> => {
			if (sessions === null || workspaceId === null) return null;
			const { readTerminalPicture } = await import('./readTerminalPicture');
			return readTerminalPicture(
				sessions,
				placeOf(terminal, workspaceId),
				path,
				// A person names a picture in their message by adding it there, as they open one by a link.
				namedBy === 'person',
			);
		},
	);
	const links = React.useMemo(
		() => ({ find, hover, open, probe, readImage, wholePath }),
		[find, hover, open, probe, readImage, wholePath],
	);
	return sessions === null ? undefined : links;
}
