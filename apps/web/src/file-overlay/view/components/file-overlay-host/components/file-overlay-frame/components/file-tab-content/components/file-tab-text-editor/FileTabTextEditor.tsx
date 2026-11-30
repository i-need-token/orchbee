import { useMemoizedFn } from '@orchbee/foundation/react';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import { useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';

import type {
	CodeEditorTextHandle,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { codeEditorKeyChords } from '../../../../../../../../../../code-editor-keys';
import { useWorkbenchKeyboardScope } from '../../../../../../../../../../workbench-keyboard-scopes';
import {
	useFileOverlayHostContents,
	useFileOverlayHostEditor,
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPlatform,
	useFileOverlayHostPublishTextEditor,
} from '../../../../../../contexts/file-overlay-host-store';
import { FileTabEditorMenu } from './components/file-tab-editor-menu/FileTabEditorMenu';
import { useFileTabEditorActions } from './hooks/useFileTabEditorActions';
import { useFileTabEditorMenu } from './hooks/useFileTabEditorMenu';
import styles from './FileTabTextEditor.module.css';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type TextViewProps = ComponentProps<CodeEditorRuntime['CodeEditorTextView']>;

interface FileTabTextEditorProps {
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

/**
 * The active tab's text editor with what VS Code gives an editor around it: the keys Monaco binds,
 * which no wider scope takes while focus is in the editor, the editor's commands as Actions that its
 * `Mod+K` keys and Action search run, and VS Code's editor menu in place of Monaco's. An ask for the
 * keys reaches the text once the file shows, or the placeholder that says why it does not.
 */
export function FileTabTextEditor({
	document,
	name,
	runtime,
	tabId,
	viewStateKey,
	viewStates,
}: FileTabTextEditorProps): ReactNode {
	const platform = useFileOverlayHostPlatform();
	const openings = useFileOverlayHostContents()?.store.openings ?? null;
	const reveal = useSyncExternalStore(
		openings?.subscribe ?? subscribeToNothing,
		() => openings?.selection(tabId) ?? null,
	);
	const onRevealed = useMemoizedFn((serial: number) => openings?.revealed(tabId, serial));
	const host = useFileOverlayHostEditor();
	const rootReference = useRef<HTMLDivElement>(null);
	const [handle, setHandle] = useState<CodeEditorTextHandle | null>(null);
	useFileOverlayHostPublishTextEditor(handle);
	const kind = useSyncExternalStore(document.subscribe, () => document.getState().kind);
	const placeholderShown = kind !== 'loading' && kind !== 'text';
	const takeKeys = useMemoizedFn(() => {
		if (placeholderShown) rootReference.current?.focus({ preventScroll: true });
		else handle?.focus();
	});
	useFileOverlayHostOfferContentFocus(
		tabId,
		handle === null || kind === 'loading' ? null : takeKeys,
	);
	const actionScope = useFileTabEditorActions(handle, host);
	const hasTextFocus = useMemoizedFn(() => handle?.hasTextFocus() === true);
	useWorkbenchKeyboardScope(rootReference, {
		actionScope,
		hasTextFocus,
		kind: 'code-editor',
		yields: codeEditorKeyChords(platform, navigator.userAgent),
	});
	const menu = useFileTabEditorMenu(handle, host, platform);
	return (
		<ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
			<ContextMenuTrigger
				className={styles['root']}
				ref={rootReference}
				// The placeholder takes the keys as a whole, as VS Code's does.
				tabIndex={placeholderShown ? -1 : undefined}
			>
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
			</ContextMenuTrigger>
			<FileTabEditorMenu
				entries={menu.entries}
				finalFocus={menu.finalFocus}
				onChoose={menu.choose}
			/>
		</ContextMenu>
	);
}
