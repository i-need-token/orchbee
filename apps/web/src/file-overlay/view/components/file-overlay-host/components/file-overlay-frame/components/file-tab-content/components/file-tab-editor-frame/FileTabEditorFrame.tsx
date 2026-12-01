import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages } from '@orchbee/i18n';
import type { KeyboardShortcutChord } from '@orchbee/keyboard-shortcuts';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import { useRef, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';

import {
	CODE_EDITOR_ACTION_IDS,
	type CodeEditorTextHandle,
	type loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { codeEditorKeyChords } from '../../../../../../../../../../code-editor-keys';
import { useWorkbenchKeyboardScope } from '../../../../../../../../../../workbench-keyboard-scopes';
import type { FileChangeSide } from '../../../../../../../../../file-tab-inputs';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPlatform,
	useFileOverlayHostPublishTextEditor,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabFind } from '../../hooks/useFileTabFind';
import type { FileTabGitVersion } from '../../hooks/useFileTabGitActions';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';
import { useFileTabWordWrap } from '../../hooks/useFileTabWordWrap';
import { FileTabEditorMenu } from './components/file-tab-editor-menu/FileTabEditorMenu';
import { useFileTabEditorActions } from './hooks/useFileTabEditorActions';
import { useFileTabEditorMenu } from './hooks/useFileTabEditorMenu';
import { useFileTabPlaces } from './hooks/useFileTabPlaces';
import styles from './FileTabEditorFrame.module.css';

type TextViewProps = ComponentProps<
	Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
>;

interface FileTabEditorFrameProps {
	/** The editor's view, which fills the frame. */
	readonly children: ReactNode;
	/**
	 * The version on the right of a Git diff whose ranges VS Code's menu acts on, while that side is
	 * the current one; absent outside such a diff.
	 */
	readonly diffVersion?: (() => FileTabGitVersion | null) | undefined;
	/** The text the editor shows, in a diff its right side's. */
	readonly document: TextViewProps['document'];
	/**
	 * Gives the keys an ask meant for the editor to what stands around it instead; false leaves them
	 * to the editor. Absent where nothing does.
	 */
	readonly giveKeys?: (() => boolean) | undefined;
	readonly handle: CodeEditorTextHandle | null;
	/**
	 * The editor the info row shows and changes and the keys its tab opened with go to, a diff's right
	 * side; by default the handle's own.
	 */
	readonly main?: CodeEditorTextHandle | null | undefined;
	/** The text on the left of a diff; absent outside one. */
	readonly original?: TextViewProps['document'] | undefined;
	/** The version of a file the editor shows, a diff's right side's; null or absent for none. */
	readonly side?: FileChangeSide | null | undefined;
	/** The tab the editor shows. */
	readonly tabId: string;
	/** The keys the editor keeps from wider scopes; by default every key it binds. */
	readonly yields?: readonly KeyboardShortcutChord[] | undefined;
}

const subscribeToNothing = (): (() => void) => () => undefined;

const NO_ITEMS: readonly FileTabTitleItem[] = [];

/** VS Code's title button over a text whose lines are mostly very long. */
const LONG_LINES_ITEMS: Readonly<Record<'unwrapped' | 'wrapped', readonly FileTabTitleItem[]>> = {
	unwrapped: [
		{
			actionId: CODE_EDITOR_ACTION_IDS.toggleWordWrap,
			icon: 'word-wrap',
			id: 'editor.action.toggleWordWrap',
			input: undefined,
			label: codeEditorMessages.wrapLongLines,
		},
	],
	wrapped: [
		{
			actionId: CODE_EDITOR_ACTION_IDS.toggleWordWrap,
			icon: 'word-wrap',
			id: 'editor.action.toggleWordWrap',
			input: undefined,
			label: codeEditorMessages.unwrapLongLines,
		},
	],
};

/**
 * What VS Code gives an editor around its text, for the active tab's text editor or diff editor: the
 * keys Monaco binds, which no wider scope takes while focus is in the editor, the editor's commands
 * as Actions that its `Mod+K` keys and Action search run, and VS Code's editor menu in place of
 * Monaco's. An ask for the keys reaches the editor once it shows, or the placeholder that says why it
 * does not.
 */
export function FileTabEditorFrame({
	children,
	diffVersion,
	document,
	giveKeys,
	handle,
	main = handle,
	original,
	side = null,
	tabId,
	yields,
}: FileTabEditorFrameProps): ReactNode {
	const platform = useFileOverlayHostPlatform();
	const host = useFileOverlayHostEditor();
	const rootReference = useRef<HTMLDivElement>(null);
	const kinds = [
		useSyncExternalStore(document.subscribe, () => document.getState().kind),
		useSyncExternalStore(
			original?.subscribe ?? subscribeToNothing,
			() => original?.getState().kind ?? 'text',
		),
	];
	// The view then shows a placeholder that says why it shows no editor.
	const refused = kinds.some((kind) => kind !== 'loading' && kind !== 'text');
	const loading = !refused && kinds.includes('loading');
	useFileOverlayHostPublishTextEditor({ main, side, whole: handle });
	const takeKeys = useMemoizedFn(() => {
		if (giveKeys?.() === true) return;
		if (refused) rootReference.current?.focus({ preventScroll: true });
		else main?.focus();
	});
	useFileOverlayHostOfferContentFocus(tabId, handle === null || loading ? null : takeKeys);
	useFileTabPlaces(main, tabId, !refused && !loading);
	const actionScope = useFileTabEditorActions(handle, host);
	useFileTabWordWrap(handle);
	const longLines = useSyncExternalStore(
		handle?.subscribeStatus ?? subscribeToNothing,
		() => handle?.status()?.longLines ?? null,
	);
	useFileTabTitleButtons(
		longLines === null || original !== undefined ? NO_ITEMS : LONG_LINES_ITEMS[longLines],
		1,
	);
	const hasTextFocus = useMemoizedFn(() => handle?.hasTextFocus() === true);
	useFileTabFind(
		refused || loading || main === null
			? null
			: {
					run: (id) => {
						const editor = hasTextFocus() ? (handle ?? main) : main;
						editor.focus();
						editor.run(id);
					},
					writable: () => main.writable(),
				},
	);
	useWorkbenchKeyboardScope(rootReference, {
		actionScope,
		hasTextFocus,
		kind: 'code-editor',
		yields: yields ?? codeEditorKeyChords(platform, navigator.userAgent),
	});
	const menu = useFileTabEditorMenu({ diffVersion, handle, host, platform, rootReference });
	return (
		<ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
			<ContextMenuTrigger
				className={styles['root']}
				ref={rootReference}
				// The placeholder takes the keys as a whole, as VS Code's does.
				tabIndex={refused ? -1 : undefined}
			>
				{children}
			</ContextMenuTrigger>
			<FileTabEditorMenu
				entries={menu.entries}
				finalFocus={menu.finalFocus}
				onChoose={menu.choose}
			/>
		</ContextMenu>
	);
}
