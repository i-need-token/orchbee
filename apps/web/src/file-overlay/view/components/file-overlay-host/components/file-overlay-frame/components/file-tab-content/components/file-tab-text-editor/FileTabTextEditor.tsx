import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';

import type {
	CodeEditorTextHandle,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { useFileOverlayHostContents } from '../../../../../../contexts/file-overlay-host-store';
import { FileTabEditorFrame } from '../file-tab-editor-frame/FileTabEditorFrame';
import { FileTabCommitMessage } from './components/file-tab-commit-message/FileTabCommitMessage';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type TextViewProps = ComponentProps<CodeEditorRuntime['CodeEditorTextView']>;

interface FileTabTextEditorProps {
	/** Whether the tab shows a commit's message, which its editor commits or cancels. */
	readonly commitMessage: boolean;
	readonly document: TextViewProps['document'];
	readonly name: string;
	readonly runtime: CodeEditorRuntime;
	/** The tab the editor shows, whose open may have asked for a range to select. */
	readonly tabId: string;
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
	name,
	runtime,
	tabId,
	viewStateKey,
	viewStates,
}: FileTabTextEditorProps): ReactNode {
	const openings = useFileOverlayHostContents()?.store.openings ?? null;
	const reveal = useSyncExternalStore(
		openings?.subscribe ?? subscribeToNothing,
		() => openings?.selection(tabId) ?? null,
	);
	const onRevealed = useMemoizedFn((serial: number) => openings?.revealed(tabId, serial));
	const [handle, setHandle] = useState<CodeEditorTextHandle | null>(null);
	return (
		<FileTabEditorFrame document={document} handle={handle} tabId={tabId}>
			<runtime.CodeEditorTextView
				document={document}
				name={name}
				onHandle={setHandle}
				onRevealed={onRevealed}
				reveal={reveal}
				runtime={runtime}
				viewStateKey={viewStateKey}
				viewStates={viewStates}
			/>
			{commitMessage && handle !== null ? (
				<FileTabCommitMessage document={document} handle={handle} tabId={tabId} />
			) : null}
		</FileTabEditorFrame>
	);
}
