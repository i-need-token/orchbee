import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	useMemo,
	useState,
	useSyncExternalStore,
	type ComponentProps,
	type ReactNode,
} from 'react';

import type {
	CodeEditorOverlayDocuments,
	CodeEditorTextHandle,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { isFilePathWithin, type FileResource } from '../../../../../../../../../../file-session';
import type { FileChangeSide } from '../../../../../../../../../file-tab-inputs';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostCommands,
	useFileOverlayHostContents,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostStore,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabGit } from '../../hooks/useFileTabGit';
import { useFileTabQuickDiffVersions } from '../../hooks/useFileTabQuickDiffVersions';
import { useFileTabVersionScope } from '../../hooks/useFileTabVersionScope';
import { FileTabEditorFrame } from '../file-tab-editor-frame/FileTabEditorFrame';
import { FileTabGit } from '../file-tab-git/FileTabGit';
import { FileTabCommitMessage } from './components/file-tab-commit-message/FileTabCommitMessage';
import { FileTabEmptyHint } from './components/file-tab-empty-hint/FileTabEmptyHint';
import { FileTabMergeConflicts } from './components/file-tab-merge-conflicts/FileTabMergeConflicts';
import { FileTabQuickDiff } from './components/file-tab-quick-diff/FileTabQuickDiff';
import { useFileTabConflictLenses } from './hooks/useFileTabConflictLenses';
import { useFileTabHeldElsewhere } from '../../contexts/file-tab-held-elsewhere';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type TextViewProps = ComponentProps<CodeEditorRuntime['CodeEditorTextView']>;

interface FileTabTextEditorProps {
	/** Whether the tab shows a commit's message, which its editor commits or cancels. */
	readonly commitMessage: boolean;
	readonly document: TextViewProps['document'];
	/** Whether the tab shows a new file, which says how to start while it is empty. */
	readonly emptyHint?: boolean | undefined;
	readonly name: string;
	/** The file that Git's commands and Quick Diff act on; null where the text is no file's own. */
	readonly resource: FileResource | null;
	readonly runtime: CodeEditorRuntime;
	/** The documents of the tab's terminal, which hold the file's versions before its Git is found. */
	readonly scope: CodeEditorOverlayDocuments | null;
	/** The tab the editor shows, whose open may have asked for a range to select. */
	readonly tabId: string;
	/** The version of a file the text is, where it is no file's own; null or absent for none. */
	readonly version?: FileChangeSide | null | undefined;
	readonly viewStateKey: string;
	readonly viewStates: TextViewProps['viewStates'];
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** The active tab's text editor, which takes the range its open asked for. */
export function FileTabTextEditor({
	commitMessage,
	document,
	emptyHint = false,
	name,
	resource,
	runtime,
	scope,
	tabId,
	version = null,
	viewStateKey,
	viewStates,
}: FileTabTextEditorProps): ReactNode {
	const openings = useFileOverlayHostContents()?.store.openings ?? null;
	const reveal = useSyncExternalStore(
		openings?.subscribe ?? subscribeToNothing,
		() => openings?.selection(tabId) ?? null,
	);
	const changes = useFileOverlayHostChanges();
	const commands = useFileOverlayHostCommands();
	const focusRequest = useFileOverlayHostFocusRequest();
	const preview = useFileOverlayHostStore((state) => state.tabs.previewId === tabId);
	// VS Code opens the file it created as a tab that stays, with the keys.
	const createFile = useMemoizedFn(() => {
		void document.createFile().then((there) => {
			if (!there) return;
			if (preview) commands.keepTab(tabId, 'button');
			focusRequest.ask();
		});
	});
	const place = useSyncExternalStore(
		changes?.subscribe ?? subscribeToNothing,
		() => changes?.place() ?? null,
	);
	const root = place?.root ?? null;
	const inExplorer =
		resource !== null &&
		place !== null &&
		root !== null &&
		isFilePathWithin(resource.path, root, place.rules);
	const revealFolder = useMemoizedFn(() => commands.revealTab(tabId, 'button'));
	const onRevealed = useMemoizedFn((serial: number) => openings?.revealed(tabId, serial));
	const [handle, setHandle] = useState<CodeEditorTextHandle | null>(null);
	const git = useFileTabGit(tabId);
	const versionScope = useFileTabVersionScope(git, scope);
	const versions = useFileTabQuickDiffVersions(git, versionScope, document, resource);
	const { conflictLenses, onConflictLens } = useFileTabConflictLenses(document, resource);
	const side = useMemo(
		(): FileChangeSide | null => (resource === null ? version : { kind: 'file', resource }),
		[resource, version],
	);
	const mergeConflicts = handle?.mergeConflicts ?? null;
	const quickDiff = handle?.quickDiff ?? null;
	const heldElsewhere = useFileTabHeldElsewhere();
	return (
		<FileTabEditorFrame document={document} handle={handle} side={side} tabId={tabId}>
			<runtime.CodeEditorTextView
				conflictLenses={conflictLenses}
				document={document}
				name={name}
				onConflictLens={onConflictLens}
				onCreateFile={createFile}
				onHandle={setHandle}
				onRevealed={onRevealed}
				onRevealFolder={inExplorer ? revealFolder : undefined}
				readOnly={heldElsewhere}
				reveal={reveal}
				runtime={runtime}
				versions={versions}
				viewStateKey={viewStateKey}
				viewStates={viewStates}
			/>
			{commitMessage && handle !== null ? (
				<FileTabCommitMessage document={document} handle={handle} tabId={tabId} />
			) : null}
			{emptyHint && handle !== null ? <FileTabEmptyHint handle={handle} /> : null}
			{mergeConflicts === null ? null : (
				<FileTabMergeConflicts
					mergeConflicts={mergeConflicts}
					name={name}
					resource={resource}
					tabId={tabId}
					writable={document.writable}
				/>
			)}
			{resource === null ? null : (
				<FileTabGit quickDiff={quickDiff} resource={resource} tabId={tabId} />
			)}
			{resource === null || quickDiff === null ? null : (
				<FileTabQuickDiff
					document={document}
					name={name}
					quickDiff={quickDiff}
					resource={resource}
					tabId={tabId}
				/>
			)}
		</FileTabEditorFrame>
	);
}
