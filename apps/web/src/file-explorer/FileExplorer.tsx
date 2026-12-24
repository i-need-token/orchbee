import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ViewProgress } from '@orchbee/ui/components';
import {
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent,
	type ReactNode,
	type Ref,
} from 'react';

import type { FileOverlayOpenFile } from '../file-overlay';
import type {
	DesktopFileDownloads,
	DesktopLocalFileHost,
	FileRecordStorage,
	FileResource,
	FileWorkspaceSession,
} from '../file-session';
import { useScmPathDecorations } from '../source-control';
import type { UserSettingsControl } from '../user-settings';
import type { ViewSectionDisclosure, ViewSectionViews } from '../view-section';
import {
	VirtualTree,
	VirtualTreeMenu,
	type VirtualTreeRow,
	type VirtualTreeRowState,
	type VirtualTreeSurface,
} from '../virtual-tree';
import { ExplorerHeader } from './components/explorer-header/ExplorerHeader';
import { ExplorerQuestionDialog } from './components/explorer-question-dialog/ExplorerQuestionDialog';
import { ExplorerRow } from './components/explorer-row/ExplorerRow';
import { ExplorerUnresolvedRow } from './components/explorer-unresolved-row/ExplorerUnresolvedRow';
import { EXPLORER_ROW_HEIGHT } from './constants/explorer-row-height';
import { useExplorerActiveFile } from './hooks/useExplorerActiveFile';
import { useExplorerDrag } from './hooks/useExplorerDrag';
import { useExplorerFind } from './hooks/useExplorerFind';
import { useExplorerFileActions } from './hooks/useExplorerFileActions';
import { useExplorerFileCommands } from './hooks/useExplorerFileCommands';
import { useExplorerFocus } from './hooks/useExplorerFocus';
import { useExplorerMenu } from './hooks/useExplorerMenu';
import { useExplorerOpen } from './hooks/useExplorerOpen';
import { useExplorerPaste } from './hooks/useExplorerPaste';
import { useExplorerRequest } from './hooks/useExplorerRequest';
import { useExplorerShown } from './hooks/useExplorerShown';
import { useExplorerTree } from './hooks/useExplorerTree';
import { useExplorerWindowFocus } from './hooks/useExplorerWindowFocus';
import { useFileExplorerActions } from './hooks/useFileExplorerActions';
import { useHasExpandedFolder } from './hooks/useHasExpandedFolder';
import { ExplorerEdit } from './model/ExplorerEdit';
import { ExplorerFileProgress } from './model/ExplorerFileProgress';
import type { ExplorerItem } from './model/explorer-item';
import type { ExplorerMenuTarget } from './model/explorer-menus';
import { ExplorerQuestions } from './model/ExplorerQuestions';
import type { ExplorerFileEditors } from './types/explorer-file-editors';
import type { ExplorerFileOperations } from './types/explorer-file-operations';
import type { FileExplorerReportActionOutcome } from './types/explorer-menu';
import type { ExplorerOpenGitGraph } from './types/explorer-open-git-graph';
import type { ExplorerOpenTimeline } from './types/explorer-open-timeline';
import type { ExplorerRequest } from './types/explorer-request';
import type { ExplorerTerminals } from './types/explorer-terminals';
import type { FileExplorerFocus } from './types/file-explorer-focus';
import type { FileExplorerNotifications } from './types/file-explorer-notifications';
import { buildExplorerMenu } from './utils/buildExplorerMenu';
import { canTakeFocus } from './utils/canTakeFocus';
import { markClipboard } from './utils/explorer-clipboard-mark';
import styles from './FileExplorer.module.css';

export interface FileExplorerProps {
	readonly actionRuntime: ActionRuntime;
	/** The scope the Explorer's own Actions nest in while it shows. */
	readonly actionScope: ActionScope;
	/** The file the overlay's active tab shows, as VS Code's active editor; null without tabs. */
	readonly activeFile: FileResource | null;
	/** What collapses the Explorer to its header; null while it is the view's only section. */
	readonly disclosure: ViewSectionDisclosure | null;
	/**
	 * Downloads to this computer, where Download... saves items: only Desktop does, for files on another
	 * machine. Null hides the command.
	 */
	readonly downloads: DesktopFileDownloads | null;
	/**
	 * The window's editors, where the context menu's compare commands and Open With show files: the
	 * one file to compare others with, and the editors a file can open in.
	 */
	readonly fileEditors: ExplorerFileEditors;
	/**
	 * What the Explorer's file operations share with the window: the Explorer clipboard, the
	 * overlay's tabs, which follow what they move and delete, and each Workspace's undo stack.
	 */
	readonly fileOperations: ExplorerFileOperations;
	/**
	 * Shows the Search view with `includes` as files to include, a glob for each folder, as VS Code's
	 * Find in Folder fills it; empty, it searches every file.
	 */
	readonly findInFolders: (includes: string) => void;
	/**
	 * This computer's file manager, where Reveal in File Explorer shows items: only Desktop reaches
	 * it, for files on this computer. Null hides the command.
	 */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** Where a folder that could not be listed is reported. */
	readonly notifications: FileExplorerNotifications;
	/** Opens a file in the file overlay, where the tree opens its files. */
	readonly openFile: FileOverlayOpenFile;
	/** Opens one that a click on its row asks for, which a double click may follow. */
	readonly openPressedFile: FileOverlayOpenFile;
	/** Shows an item's history in the Git graph; null without one, which hides the command. */
	readonly openGitGraph: ExplorerOpenGitGraph | null;
	/** Shows and pins an item's timeline; null without one, which hides the command. */
	readonly openTimeline: ExplorerOpenTimeline | null;
	/** Which platform's keys the tree answers to. */
	readonly platform: KeyboardShortcutPlatform;
	/** Receives what moves focus into the Explorer. */
	readonly ref?: Ref<FileExplorerFocus> | undefined;
	/** Runs a command chosen from the context menu and says its refusal or failure. */
	readonly reportActionOutcome: FileExplorerReportActionOutcome;
	/**
	 * Gives the keys back to the current terminal, or to what covers it, as Escape does once the tree
	 * has nothing to clear.
	 */
	readonly returnToTerminal: () => void;
	/** The latest ask of a command outside the Explorer, which takes it once; null before the first. */
	readonly request: ExplorerRequest | null;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	/**
	 * The user's settings, where Do not ask me again turns the trash's confirmation off; without them
	 * each keeps its default.
	 */
	readonly settings: UserSettingsControl | undefined;
	/** The keys that run an Action now, which the context menu shows beside its command. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	/** Where each Workspace's expanded folders are saved between runs; without it they are not. */
	readonly storage?: FileRecordStorage | undefined;
	/** The surface the tree stands on, which its sticky rows paint. */
	readonly surface: VirtualTreeSurface;
	/** Where the context menu's terminal commands open Tabs and type paths. */
	readonly terminals: ExplorerTerminals;
	/** The container's views, which the header's menus show and hide. */
	readonly views: ViewSectionViews;
}

/**
 * The tree's widget in the shortcut catalog: bindings declared with the scope `widget:explorer`
 * apply while it has focus, and no wider binding takes the tree's own keys.
 */
const EXPLORER_WIDGET = 'explorer';

function subscribeToNothing(): () => void {
	return () => undefined;
}

// Typing moves to the next entry whose name starts with what was typed, as in VS Code's Explorer,
// which names a compact row by its folders' names joined with `/`.
function navigationLabel(row: VirtualTreeRow<string, ExplorerItem>): string {
	return row.segments.map((segment) => segment.element.name).join('/');
}

// Seti draws icons for files and none for folders, so a file's icon takes the place of its twistie
// and lines up with the folders' twisties, as VS Code's `align-icons-and-twisties` sets for such a
// theme. A folder that cannot open has no icon to put there, so it keeps the room and its name stays
// in line with the other folders' names.
function hasFileIcon(row: VirtualTreeRow<string, ExplorerItem>): boolean {
	return !row.element.directory;
}

/**
 * The File Bar's Explorer: VS Code's Folders view over the active Workspace's current directory,
 * with its title Actions, and the one sentence VS Code's welcome view becomes when there is no
 * directory. Its tree answers keys, clicks and type navigation as VS Code's Explorer does, opens
 * files in the file overlay and follows the overlay's active tab, its rows carry VS Code's Git
 * decorations from the status Source Control reads, and they drag as the File Bar's files and folders,
 * which its tree takes as VS Code's does: a drop moves them, and copies them with the copy key held.
 * A drop or a paste of files from outside Orchbee copies them in. Its context menu holds the commands
 * of VS Code's that Orchbee offers, among them VS Code's file operations, which name items in their
 * rows, ask VS Code's questions in a dialog and undo through the Workspace's stack; a double click on
 * the empty space below the rows begins a new file. Escape returns the
 * keys to the current terminal once VS Code's Escape has nothing left to do in the tree.
 */
export function FileExplorer({
	actionRuntime,
	actionScope,
	activeFile,
	disclosure,
	downloads,
	fileEditors,
	fileOperations,
	findInFolders,
	localFileHost,
	notifications,
	openFile,
	openGitGraph,
	openPressedFile,
	openTimeline,
	platform,
	ref,
	reportActionOutcome,
	request,
	returnToTerminal,
	session,
	settings,
	shortcutLabelForAction,
	storage,
	surface,
	terminals,
	views,
}: FileExplorerProps): ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = useRef<HTMLDivElement>(null);
	const treeReference = useRef<HTMLDivElement>(null);
	const [edit] = useState(() => new ExplorerEdit());
	const [questions] = useState(() => new ExplorerQuestions());
	const [running] = useState(() => new ExplorerFileProgress());
	const { filtering, progress, state, tree } = useExplorerTree({
		notifications,
		session,
		settings,
		storage,
	});
	const find = useExplorerFind(tree, state, session);
	const findOptions = useMemo(() => (find === null ? undefined : { provider: find }), [find]);
	const finding = useSyncExternalStore(
		find === null ? subscribeToNothing : find.subscribe,
		() => find?.progress === true,
	);
	const naming = useSyncExternalStore(edit.subscribe, () => edit.key !== null);
	const decorations = useScmPathDecorations(session);
	const { clipboard } = fileOperations;
	const machine = session?.machine ?? '';
	// Rows follow the decorations, the edit, the clipboard and the find themselves, so the renderer
	// changes only when they do.
	const renderRow = useMemo(
		() =>
			(row: VirtualTreeRow<string, ExplorerItem>, rowState: VirtualTreeRowState): ReactNode => (
				<ExplorerRow
					clipboard={clipboard}
					decorations={decorations}
					edit={edit}
					find={find}
					machine={machine}
					row={row}
					state={rowState}
				/>
			),
		[clipboard, decorations, edit, find, machine],
	);
	const operating = useSyncExternalStore(
		running.subscribe,
		() => session !== null && running.shows(session.workspaceId),
	);
	const canCollapse = useHasExpandedFolder(state.kind === 'tree' ? state.model : null);
	const commands = useFileExplorerActions({
		fileEditors,
		findInFolders,
		localFileHost,
		openFile,
		openGitGraph,
		openTimeline,
		parentScope: actionScope,
		runtime: actionRuntime,
		session,
		terminals,
		tree,
	});
	const focusTree = useMemoizedFn(() => {
		const frame = treeReference.current;
		if (canTakeFocus(frame)) frame.focus({ preventScroll: true });
	});
	const markSystemClipboard = useMemoizedFn(() => {
		const ownerDocument = rootReference.current?.ownerDocument;
		return ownerDocument === undefined ? null : markClipboard(ownerDocument);
	});
	const files = useExplorerFileCommands({
		downloads,
		edit,
		focusTree,
		markClipboard: markSystemClipboard,
		notifications,
		openFile,
		operations: fileOperations,
		progress: running,
		questions,
		scope: commands.scope,
		settings,
		tree,
	});
	const fileCommands = files?.commands ?? null;
	const editableFiles = fileCommands?.editable === true ? files : null;
	const arrivingPaths = useMemoizedFn(
		() => localFileHost?.arrivingPaths() ?? Promise.resolve(null),
	);
	const dragAndDrop = useExplorerDrag({
		arrivingPaths,
		files: editableFiles,
		platform,
		state,
		terminal: session?.terminal ?? null,
		workspaceId: session?.workspaceId ?? '',
	});
	const fileActions = useExplorerFileActions({
		commands: fileCommands,
		downloads: files?.downloads ?? null,
		scope: commands.scope,
		typedRuntime: commands.actions,
	});
	const onPaste = useExplorerPaste({
		arrivingPaths,
		clipboard,
		imports: editableFiles?.imports ?? null,
		paste: fileActions.paste,
		treeReference,
	});
	// VS Code's Escape calls a cut off before it clears the tree's selection.
	const cancelCut = useMemoizedFn(() => fileCommands?.cancelCut() === true);
	const questionFocus = useMemoizedFn((): HTMLElement | true => {
		const frame = treeReference.current;
		return canTakeFocus(frame) ? frame : true;
	});
	const buildMenu = useMemoizedFn((target: ExplorerMenuTarget, alternative: boolean) =>
		buildExplorerMenu({
			alternative,
			formatMessage: (descriptor, values) => intl.formatMessage(descriptor, values),
			report: reportActionOutcome,
			scope: commands.scope,
			shortcutLabelForAction,
			target,
			terminals,
			typedRuntime: commands.actions,
		}),
	);
	const menu = useExplorerMenu(
		state.kind === 'tree' ? state.model : null,
		treeReference,
		platform,
		buildMenu,
	);
	const open = useExplorerOpen(
		openFile,
		openPressedFile,
		commands.scope,
		session,
		state.kind === 'tree' ? state.rules : null,
	);
	const shown = useExplorerShown(rootReference);
	const collapsed = disclosure?.collapsed === true;
	useExplorerActiveFile(tree, activeFile, shown && !collapsed);
	useExplorerWindowFocus(tree, edit, shown && !collapsed);
	// VS Code's Explorer brings its focused row to the middle when the view takes focus.
	const revealFocus = useMemoizedFn(() => {
		if (state.kind !== 'tree') return;
		const { model } = state;
		if (model.focus !== null) model.reveal(model.focus, { relativeTop: 0.5 });
	});
	const focus = useExplorerFocus(
		ref,
		rootReference,
		treeReference,
		state.kind === 'tree',
		revealFocus,
	);
	// Below the active file's, so its reveal comes second and stays.
	useExplorerRequest(request, {
		commands: fileCommands,
		focus,
		shown: shown && !collapsed,
		state,
		tree,
	});
	// VS Code's Escape closes the tree's find, then clears its selection and focus, and the tree takes
	// the key while it does. Then the key reaches the view, which gives the keys back to the terminal,
	// as the Sidebar does; a control or a menu inside the view keeps its own Escape.
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		if (
			event.key !== 'Escape' ||
			event.defaultPrevented ||
			event.nativeEvent.isComposing ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			(event.target !== treeReference.current && event.target !== event.currentTarget)
		) {
			return;
		}
		event.preventDefault();
		returnToTerminal();
	});
	const root =
		state.kind === 'opening' || state.kind === 'tree' || state.kind === 'unresolved' ? state : null;
	const busy =
		(root !== null && (progress || finding || operating)) || (state.kind === 'loading' && progress);
	return (
		<div
			className={styles['root']}
			data-slot='file-explorer'
			data-view-section=''
			onKeyDown={onKeyDown}
			onPaste={onPaste}
			ref={rootReference}
			tabIndex={-1}
		>
			<ExplorerHeader
				canCollapse={canCollapse}
				canCreate={state.kind === 'tree' && fileCommands?.editable === true}
				canRefresh={root !== null && !filtering}
				disclosure={disclosure}
				name={root?.name ?? intl.formatMessage(fileExplorerMessages.folders)}
				path={root?.root}
				views={views}
				onCollapse={commands.collapseFolders}
				onNewFile={fileActions.newFile}
				onNewFolder={fileActions.newFolder}
				onRefresh={commands.refresh}
			/>
			<div className={styles['content']} hidden={collapsed}>
				{busy ? <ViewProgress label={intl.formatMessage(fileExplorerMessages.progress)} /> : null}
				{state.kind === 'none' ? (
					<p className={styles['empty']}>{intl.formatMessage(fileExplorerMessages.noDirectory)}</p>
				) : null}
				{state.kind === 'tree' ? (
					<VirtualTreeMenu menu={menu}>
						<VirtualTree
							alignIconWithTwistie={hasFileIcon}
							dimmed={naming}
							dragAndDrop={dragAndDrop}
							find={findOptions}
							keyboardNavigationLabel={navigationLabel}
							keyboardScope={{ actionScope: commands.scope, widget: EXPLORER_WIDGET }}
							label={intl.formatMessage(fileExplorerMessages.tree)}
							model={state.model}
							onContextMenu={menu.onTreeContextMenu}
							onDoubleClickEmpty={editableFiles === null ? undefined : fileActions.newFile}
							onEscape={cancelCut}
							onOpen={open}
							paddingBottom={EXPLORER_ROW_HEIGHT}
							platform={platform}
							renderRow={renderRow}
							rowHeight={EXPLORER_ROW_HEIGHT}
							surface={surface}
							treeReference={treeReference}
						/>
					</VirtualTreeMenu>
				) : null}
				{state.kind === 'unresolved' ? (
					<ExplorerUnresolvedRow error={state.error} name={state.name} />
				) : null}
			</div>
			<ExplorerQuestionDialog finalFocus={questionFocus} questions={questions} />
		</div>
	);
}
