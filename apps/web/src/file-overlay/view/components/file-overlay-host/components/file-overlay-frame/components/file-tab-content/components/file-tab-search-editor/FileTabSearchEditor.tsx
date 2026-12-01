import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages } from '@orchbee/i18n';
import { useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';

import type {
	CodeEditorTextHandle,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { SEARCH_EDITOR_ACTION_IDS } from '../../../../../../../../../../file-search-actions';
import type { FileTabSearchEditor as SearchEditor } from '../../../../../../../../../workspace-stores';
import {
	useFileOverlayHostContents,
	useFileOverlayHostEditor,
	useFileOverlayHostPlatform,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';
import { FileTabEditorFrame } from '../file-tab-editor-frame/FileTabEditorFrame';
import { searchEditorYields } from './utils/searchEditorYields';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type TextViewProps = ComponentProps<CodeEditorRuntime['CodeEditorTextView']>;

interface FileTabSearchEditorProps {
	readonly document: TextViewProps['document'];
	readonly editor: SearchEditor;
	readonly name: string;
	readonly runtime: CodeEditorRuntime;
	/** The tab the editor shows, whose open may have asked for a range to select. */
	readonly tabId: string;
	readonly viewStateKey: string;
	readonly viewStates: TextViewProps['viewStates'];
}

const ITEMS: readonly FileTabTitleItem[] = [
	{
		actionId: SEARCH_EDITOR_ACTION_IDS.searchAgain,
		icon: 'refresh',
		id: 'search-editor.search-again',
		input: undefined,
		label: fileSearchMessages.editorSearchAgain,
	},
];

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The active tab's search editor: its search, and below it the text editor of its results, with
 * VS Code's Search Again in the tab's title. An ask for the keys reaches the part that had them last.
 */
export function FileTabSearchEditor({
	document,
	editor,
	name,
	runtime,
	tabId,
	viewStateKey,
	viewStates,
}: FileTabSearchEditorProps): ReactNode {
	const { actionRuntime, actionScope, shortcutLabelForAction } = useFileOverlayHostEditor();
	const platform = useFileOverlayHostPlatform();
	const openings = useFileOverlayHostContents()?.store.openings ?? null;
	const reveal = useSyncExternalStore(
		openings?.subscribe ?? subscribeToNothing,
		() => openings?.selection(tabId) ?? null,
	);
	const onRevealed = useMemoizedFn((serial: number) => openings?.revealed(tabId, serial));
	const giveKeys = useMemoizedFn(() => editor.focus());
	const [results, setResults] = useState<CodeEditorTextHandle | null>(null);
	useFileTabTitleButtons(ITEMS);
	return editor.render({
		actionRuntime,
		actionScope,
		children: (
			<FileTabEditorFrame
				document={document}
				giveKeys={giveKeys}
				handle={results}
				tabId={tabId}
				yields={searchEditorYields(platform, navigator.userAgent)}
			>
				<runtime.CodeEditorTextView
					document={document}
					name={name}
					onHandle={setResults}
					onRevealed={onRevealed}
					reveal={reveal}
					runtime={runtime}
					viewStateKey={viewStateKey}
					viewStates={viewStates}
				/>
			</FileTabEditorFrame>
		),
		platform,
		results,
		shortcutLabelForAction,
	});
}
