import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, fileTimelineMessages } from '@orchbee/i18n';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

import type {
	CodeEditorDiffHandle,
	CodeEditorOverlayDocuments,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_LOCAL_HISTORY_ACTION_IDS,
} from '../../../../../../../../../file-overlay-actions';
import type { FileTabChange as ChangeTabInput } from '../../../../../../../../../file-tab-inputs';
import { fileTabPath, splitFileTabPath } from '../../../../../../../../../model';
import {
	useFileOverlayHostChangeDiffView,
	useFileOverlayHostContents,
	useFileOverlayHostDiffView,
	useFileOverlayHostReplacePreviews,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabGit } from '../../hooks/useFileTabGit';
import { useFileTabGitActions, type FileTabGitVersion } from '../../hooks/useFileTabGitActions';
import { useFileTabQuickDiffVersions } from '../../hooks/useFileTabQuickDiffVersions';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';
import { useFileTabVersionScope } from '../../hooks/useFileTabVersionScope';
import { FileTabEditorFrame } from '../file-tab-editor-frame/FileTabEditorFrame';
import { FileTabMarkdown } from '../file-tab-markdown/FileTabMarkdown';
import { FileTabTextEditor } from '../file-tab-text-editor/FileTabTextEditor';
import { useFileTabHeldElsewhere } from '../../contexts/file-tab-held-elsewhere';
import { useDiffActions } from './hooks/useDiffActions';
import { useDiffTitle } from './hooks/useDiffTitle';
import { useFileTabChangeDocuments } from './hooks/useFileTabChangeDocuments';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

type ChangeDocument = NonNullable<ReturnType<typeof useFileTabChangeDocuments>>['modified'];

const subscribeToNothing = (): (() => void) => () => undefined;

interface FileTabChangeProps {
	readonly change: ChangeTabInput;
	readonly documents: CodeEditorOverlayDocuments;
	readonly runtime: CodeEditorRuntime;
	/** The documents of its terminal, which hold its versions in Git before its repository is found. */
	readonly scope: CodeEditorOverlayDocuments;
	readonly tabId: string;
	/** The terminal whose files the tab shows, by its Presentation; absent for the Workspace's own. */
	readonly terminal: string | undefined;
}

/** Whether a side shows its text, once it is read, and no placeholder in its place. */
function showsText(document: ChangeDocument | null): boolean {
	const kind = document?.getState().kind;
	return kind === 'loading' || kind === 'text';
}

/** The version of the file on the right of a Git diff; null for any other change. */
function diffVersionOf({ left, right }: ChangeTabInput): FileTabGitVersion | null {
	if (left?.kind !== 'git') return null;
	if (right.kind === 'file') return 'workingTree';
	return right.kind === 'git' && right.ref === 'index' ? 'index' : null;
}

/**
 * Whether the diff's sides are those VS Code's range commands act on: the index and the working
 * tree's file, or `HEAD` and the index.
 */
function comparesRanges({ left }: ChangeTabInput, version: FileTabGitVersion): boolean {
	return left?.kind === 'git' && left.ref === (version === 'index' ? 'HEAD' : 'index');
}

/**
 * What a change's tab adds to its title: VS Code's Restore Contents where it shows an entry of the
 * file's local history, and its Git's Open File for any other change, which opens the file the right
 * side shows, pinned, with the keys; nothing on a replace preview, on the sides of merge conflicts and
 * on a new file, which VS Code's Git does not name.
 */
function titleItems(
	{ right }: ChangeTabInput,
	workspaceId: string | null,
	terminal: string | undefined,
	tabId: string,
): readonly FileTabTitleItem[] {
	switch (right.kind) {
		case 'conflicts':
		case 'replace':
		case 'untitled':
			return [];
		case 'history':
			return [
				{
					actionId: FILE_OVERLAY_LOCAL_HISTORY_ACTION_IDS.restore,
					icon: 'check',
					id: 'workbench.action.localHistory.restoreViaEditor',
					input: { entry: right.entry, resource: right.resource, terminal, workspaceId },
					label: fileTimelineMessages.restore,
				},
			];
		case 'disk':
		case 'empty':
		case 'file':
		case 'git':
			return [
				{
					actionId: FILE_OVERLAY_ACTION_IDS.openFile,
					icon: 'go-to-file',
					id: 'git.openFile',
					input: {
						focus: true,
						from: tabId,
						preview: false,
						resource: right.resource,
						workspaceId,
					},
					label: fileOverlayMessages.openFile,
				},
			];
	}
}

/**
 * A change's tab, as VS Code's Git opens it, or two files compared, as VS Code's Explorer opens them:
 * its sides in the diff editor, or the one version a change without a left side shows in the text
 * editor, read-only, each keeping its view under the tab. The right side of a Git diff has VS Code's
 * commands that stage and revert what it shows. A line an open asked for shows in the middle of the
 * diff, as VS Code's replace preview reveals its match.
 */
export function FileTabChange({
	change: opened,
	documents,
	runtime,
	scope,
	tabId: openedId,
	terminal,
}: FileTabChangeProps): ReactNode {
	const workspaceId = useFileOverlayHostWorkspaceId();
	const diffView = useFileOverlayHostDiffView();
	const changeDiffView = useFileOverlayHostChangeDiffView();
	const previews = useFileOverlayHostReplacePreviews();
	const git = useFileTabGit(openedId);
	const versionScope = useFileTabVersionScope(git, scope);
	const held = useFileTabChangeDocuments(documents, versionScope, opened, openedId, previews);
	const change = held?.change ?? opened;
	const tabId = held?.tabId ?? openedId;
	const openings = useFileOverlayHostContents()?.store.openings ?? null;
	const reveal = useSyncExternalStore(
		openings?.subscribe ?? subscribeToNothing,
		() => openings?.selection(tabId) ?? null,
	);
	const onRevealed = useMemoizedFn((serial: number) => openings?.revealed(tabId, serial));
	const [handle, setHandle] = useState<CodeEditorDiffHandle | null>(null);
	const heldElsewhere = useFileTabHeldElsewhere();
	const { right } = change;
	const side = right.kind === 'untitled' ? null : right;
	const resource = side?.resource ?? null;
	const items = useMemo(
		() => titleItems(change, workspaceId, terminal, tabId),
		[change, tabId, terminal, workspaceId],
	);
	useFileTabTitleButtons(items);
	const original = held?.original ?? null;
	const modified = held?.modified ?? null;
	const originalShows = useSyncExternalStore(original?.subscribe ?? subscribeToNothing, () =>
		showsText(original),
	);
	const modifiedShows = useSyncExternalStore(modified?.subscribe ?? subscribeToNothing, () =>
		showsText(modified),
	);
	// VS Code opens other editors for sides that are not text.
	const diff = originalShows && modifiedShows ? handle : null;
	useDiffActions({
		change,
		handle: diff,
		originalWritable: original?.writable === true,
		tabId,
	});
	useDiffTitle(diff);
	const showWhitespace = useMemoizedFn(() => changeDiffView({ ignoreTrimWhitespace: false }));
	const version = diffVersionOf(change);
	const ranges = version === null || !comparesRanges(change, version) ? null : version;
	const modifiedIsCurrent = (): boolean => handle?.modifiedIsCurrent() === true;
	// VS Code's Git tells what a line comes from where the left side is the version before it.
	const fileVersions = useFileTabQuickDiffVersions(
		git,
		versionScope,
		modified,
		ranges === 'workingTree' ? resource : null,
	);
	const versions = useMemo(
		() => (ranges === 'index' ? { primary: null, secondary: original } : fileVersions),
		[fileVersions, original, ranges],
	);
	useFileTabGitActions(
		version === null || modified === null || resource === null
			? null
			: {
					current: modifiedIsCurrent,
					diff: true,
					encoding: () => {
						const state = modified.getState();
						if (state.kind !== 'text') return null;
						const { bom, encoding } = state.content;
						return { bom, encoding };
					},
					ranges: () => (ranges === null ? null : (handle?.ranges ?? null)),
					resource,
					tabId,
					version,
				},
	);
	if (modified === null) return null;
	const { name } = splitFileTabPath(fileTabPath(change));
	if (original === null) {
		return (
			<FileTabTextEditor
				commitMessage={false}
				document={modified}
				name={name}
				resource={null}
				runtime={runtime}
				scope={scope}
				tabId={tabId}
				version={side}
				viewStateKey={tabId}
				viewStates={documents.textViewStates}
			/>
		);
	}
	return (
		<FileTabEditorFrame
			diffVersion={() => (modifiedIsCurrent() ? ranges : null)}
			document={modified}
			handle={handle}
			main={handle?.modified ?? null}
			original={original}
			side={side}
			tabId={tabId}
		>
			<runtime.CodeEditorDiffView
				modified={modified}
				name={name}
				onHandle={setHandle}
				onRevealed={onRevealed}
				onShowWhitespace={showWhitespace}
				options={diffView}
				original={original}
				readOnly={heldElsewhere}
				reveal={reveal}
				runtime={runtime}
				// VS Code's replace preview only scrolls to its line.
				selectsReveal={right.kind !== 'replace'}
				versions={versions}
				viewStateKey={tabId}
				viewStates={documents.diffViewStates}
			/>
			{right.kind === 'file' ? (
				<FileTabMarkdown contents={null} document={modified} resource={resource} tabId={tabId} />
			) : null}
		</FileTabEditorFrame>
	);
}
