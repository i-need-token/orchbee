import { fileOverlayMessages } from '@orchbee/i18n';
import { useMemo, useRef, type ReactNode } from 'react';

import type {
	CodeEditorOverlayDocuments,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { codeEditorKeyChords } from '../../../../../../../../../../code-editor-keys';
import { useWorkbenchKeyboardScope } from '../../../../../../../../../../workbench-keyboard-scopes';
import { FILE_OVERLAY_ACTION_IDS } from '../../../../../../../../../file-overlay-actions';
import type { FileTabChange as ChangeTabInput } from '../../../../../../../../../file-tab-inputs';
import { splitFileTabPath } from '../../../../../../../../../model';
import {
	useFileOverlayHostPlatform,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';
import { FileTabTextEditor } from '../file-tab-text-editor/FileTabTextEditor';
import { useFileTabChangeDocuments } from './hooks/useFileTabChangeDocuments';
import styles from './FileTabChange.module.css';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

interface FileTabChangeProps {
	readonly change: ChangeTabInput;
	readonly documents: CodeEditorOverlayDocuments;
	readonly runtime: CodeEditorRuntime;
	readonly tabId: string;
}

/**
 * A change's tab, as VS Code's Git opens it: its sides in the diff editor, or the one version a change
 * without a left side shows in the text editor, read-only, each keeping its view under the tab. Its
 * title adds VS Code's Open File, which opens the file the right side shows, pinned, with the keys.
 */
export function FileTabChange({
	change,
	documents,
	runtime,
	tabId,
}: FileTabChangeProps): ReactNode {
	const platform = useFileOverlayHostPlatform();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const rootReference = useRef<HTMLDivElement>(null);
	const held = useFileTabChangeDocuments(documents, change);
	const { resource } = change.right;
	const items = useMemo(
		(): readonly FileTabTitleItem[] => [
			{
				actionId: FILE_OVERLAY_ACTION_IDS.openFile,
				icon: 'go-to-file',
				id: 'git.openFile',
				input: { focus: true, preview: false, resource, workspaceId },
				label: fileOverlayMessages.openFile,
			},
		],
		[resource, workspaceId],
	);
	useFileTabTitleButtons(items);
	const diff = held !== null && held.original !== null;
	useWorkbenchKeyboardScope(
		rootReference,
		diff
			? { kind: 'code-editor', yields: codeEditorKeyChords(platform, navigator.userAgent) }
			: null,
	);
	if (held === null) return null;
	const { name } = splitFileTabPath(resource.path);
	if (held.original === null) {
		return (
			<FileTabTextEditor
				document={held.modified}
				name={name}
				runtime={runtime}
				tabId={tabId}
				viewStateKey={tabId}
				viewStates={documents.textViewStates}
			/>
		);
	}
	return (
		<div className={styles['root']} ref={rootReference}>
			<runtime.CodeEditorDiffView
				modified={held.modified}
				name={name}
				original={held.original}
				runtime={runtime}
				viewStateKey={tabId}
				viewStates={documents.diffViewStates}
			/>
		</div>
	);
}
