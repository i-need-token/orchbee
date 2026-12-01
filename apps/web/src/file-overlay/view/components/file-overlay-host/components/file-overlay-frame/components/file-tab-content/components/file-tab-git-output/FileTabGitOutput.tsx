import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';

import type {
	CodeEditorOverlayDocuments,
	CodeEditorTextHandle,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { FileTabEditorFrame } from '../file-tab-editor-frame/FileTabEditorFrame';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

interface FileTabGitOutputProps {
	readonly document: ComponentProps<CodeEditorRuntime['CodeEditorOutputView']>['document'];
	/** The Workspace's documents, which read on what Git writes while the tab shows. */
	readonly documents: CodeEditorOverlayDocuments;
	readonly name: string;
	readonly runtime: CodeEditorRuntime;
	readonly tabId: string;
}

/** The active tab's log of what the Workspace's Git ran and wrote, which grows as Git runs on. */
export function FileTabGitOutput({
	document,
	documents,
	name,
	runtime,
	tabId,
}: FileTabGitOutputProps): ReactNode {
	const [handle, setHandle] = useState<CodeEditorTextHandle | null>(null);
	useEffect(() => documents.followGitOutput(), [documents]);
	return (
		<FileTabEditorFrame document={document} handle={handle} tabId={tabId}>
			<runtime.CodeEditorOutputView
				document={document}
				name={name}
				onHandle={setHandle}
				runtime={runtime}
			/>
		</FileTabEditorFrame>
	);
}
