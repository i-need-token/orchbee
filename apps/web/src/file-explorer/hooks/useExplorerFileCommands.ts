import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import * as React from 'react';

import type { FileOverlayOpenFile } from '../../file-overlay';
import type { DesktopFileDownloads } from '../../file-session';
import type { UserSettingsControl } from '../../user-settings';
import type { ExplorerEdit } from '../model/ExplorerEdit';
import { ExplorerFileCommands } from '../model/ExplorerFileCommands';
import { ExplorerFileContext } from '../model/ExplorerFileContext';
import { ExplorerFileDownloads } from '../model/ExplorerFileDownloads';
import { ExplorerFileImports } from '../model/ExplorerFileImports';
import type { ExplorerFileProgress } from '../model/ExplorerFileProgress';
import { ExplorerFileTransfers } from '../model/ExplorerFileTransfers';
import type { ExplorerQuestions } from '../model/ExplorerQuestions';
import type { ExplorerTree } from '../model/ExplorerTree';
import { ExplorerUndoElements } from '../model/ExplorerUndoElements';
import type { ExplorerFileOperations } from '../types/explorer-file-operations';
import type { FileExplorerNotifications } from '../types/file-explorer-notifications';

interface ExplorerFileCommandsOptions {
	/** Downloads to this computer, for files on another machine; null where there are none. */
	readonly downloads: DesktopFileDownloads | null;
	readonly edit: ExplorerEdit;
	/** Gives the keys back to the tree. */
	readonly focusTree: () => void;
	/** Marks the system clipboard as holding what was cut or copied; null when it could not. */
	readonly markClipboard: () => string | null;
	readonly notifications: FileExplorerNotifications;
	readonly openFile: FileOverlayOpenFile;
	readonly operations: ExplorerFileOperations;
	readonly progress: ExplorerFileProgress;
	readonly questions: ExplorerQuestions;
	/** The Explorer's own scope. */
	readonly scope: ActionScope;
	readonly settings: UserSettingsControl | undefined;
	/** The tree the operations act on; null while there is none. */
	readonly tree: ExplorerTree | null;
}

/** A tree's file operations, by its commands and by drops on it. */
interface ExplorerTreeFiles {
	readonly commands: ExplorerFileCommands;
	/** Null where there is nothing to download to. */
	readonly downloads: ExplorerFileDownloads | null;
	readonly imports: ExplorerFileImports;
	readonly transfers: ExplorerFileTransfers;
}

/**
 * The file operations of the tree the Explorer shows, in the tree's own session. Another tree
 * builds others, and the ones it replaces call off their questions; what they run goes on, and the
 * changes they make stay on the Workspace's stack to undo.
 */
export function useExplorerFileCommands({
	downloads,
	edit,
	focusTree,
	markClipboard,
	notifications,
	openFile,
	operations,
	progress,
	questions,
	scope,
	settings,
	tree,
}: ExplorerFileCommandsOptions): ExplorerTreeFiles | null {
	const intl = useOrchbeeIntl();
	const [files, setFiles] = React.useState<ExplorerTreeFiles | null>(null);
	// An edit runs across renders, so what changes with them reaches the operations without
	// building others, which would call the edit off.
	const formatMessage = useMemoizedFn(
		(descriptor: MessageDescriptor, values?: Readonly<Record<string, number | string>>) =>
			intl.formatMessage(descriptor, values),
	);
	const notify = useMemoizedFn((request: Parameters<FileExplorerNotifications['notify']>[0]) =>
		notifications.notify(request),
	);
	const open = useMemoizedFn((...args: Parameters<FileOverlayOpenFile>) => openFile(...args));
	// Before the browser paints, so that a tree shown again offers its commands with its rows.
	React.useLayoutEffect(() => {
		if (tree === null) return undefined;
		const context = new ExplorerFileContext({
			formatMessage,
			notifications: { notify },
			openFile: open,
			operations,
			progress,
			questions,
			scope,
			session: tree.session,
			settings,
			tree,
		});
		const elements = new ExplorerUndoElements(context);
		const commands = new ExplorerFileCommands({
			context,
			edit,
			elements,
			focusTree,
			markClipboard,
		});
		setFiles({
			commands,
			downloads: downloads === null ? null : new ExplorerFileDownloads({ context, downloads }),
			imports: new ExplorerFileImports({ context, elements }),
			transfers: new ExplorerFileTransfers({ context, elements }),
		});
		return () => {
			setFiles(null);
			commands.dispose();
			context.dispose();
		};
	}, [
		downloads,
		edit,
		focusTree,
		formatMessage,
		markClipboard,
		notify,
		open,
		operations,
		progress,
		questions,
		scope,
		settings,
		tree,
	]);
	return files;
}
