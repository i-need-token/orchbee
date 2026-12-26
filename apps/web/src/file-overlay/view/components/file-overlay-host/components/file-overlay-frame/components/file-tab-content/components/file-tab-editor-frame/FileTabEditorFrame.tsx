import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages } from '@orchbee/i18n';
import type { KeyboardShortcutChord } from '@orchbee/keyboard-shortcuts';
import { useRef, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';

import {
	CODE_EDITOR_ACTION_IDS,
	type CodeEditorTextHandle,
	type loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import type { FileChangeSide } from '../../../../../../../../../file-tab-inputs';
import {
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPublishTextEditor,
} from '../../../../../../contexts/file-overlay-host-store';
import { FORMAT_DOCUMENT_COMMAND } from '../../constants/editor-commands';
import type { FileTabGitVersion } from '../../hooks/useFileTabGitActions';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';
import { FileTabEditorSurface } from '../file-tab-editor-surface/FileTabEditorSurface';
import { useFileTabPlaces } from './hooks/useFileTabPlaces';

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

/** The title button of a text that has a formatter. */
const FORMAT_ITEMS: readonly FileTabTitleItem[] = [
	{
		actionId: CODE_EDITOR_ACTION_IDS.formatDocument,
		icon: 'list-tree',
		id: FORMAT_DOCUMENT_COMMAND,
		input: undefined,
		label: codeEditorMessages.formatDocument,
	},
];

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
 * The active tab's text editor or diff editor, with what VS Code gives an editor around its text. An
 * ask for the keys reaches the editor once it shows, or the placeholder that says why it does not, and
 * the Workspace's history and the info row follow the editor while it shows.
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
	// Behind a placeholder the editor still holds the text it showed last, which is not this tab's.
	const shows = !refused && !loading;
	useFileOverlayHostPublishTextEditor({
		main: shows ? main : null,
		side,
		whole: shows ? handle : null,
	});
	const takeKeys = useMemoizedFn(() => {
		if (giveKeys?.() === true) return;
		if (refused) rootReference.current?.focus({ preventScroll: true });
		else main?.focus();
	});
	useFileOverlayHostOfferContentFocus(tabId, handle === null || loading ? null : takeKeys);
	useFileTabPlaces(main, tabId, shows);
	const longLines = useSyncExternalStore(
		handle?.subscribeStatus ?? subscribeToNothing,
		() => handle?.status()?.longLines ?? null,
	);
	useFileTabTitleButtons(
		longLines === null || original !== undefined ? NO_ITEMS : LONG_LINES_ITEMS[longLines],
		1,
	);
	const formats = useSyncExternalStore(
		handle?.subscribeStatus ?? subscribeToNothing,
		() => handle?.supports(FORMAT_DOCUMENT_COMMAND) === true,
	);
	useFileTabTitleButtons(formats && original === undefined ? FORMAT_ITEMS : NO_ITEMS, 2);
	return (
		<FileTabEditorSurface
			commands={handle}
			diffVersion={diffVersion}
			main={shows ? main : null}
			ref={rootReference}
			takesKeys={refused}
			yields={yields}
		>
			{children}
		</FileTabEditorSurface>
	);
}
