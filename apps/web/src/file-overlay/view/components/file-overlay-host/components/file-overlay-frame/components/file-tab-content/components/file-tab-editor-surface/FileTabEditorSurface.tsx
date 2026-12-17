import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutChord } from '@orchbee/keyboard-shortcuts';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import type { ReactNode, RefObject } from 'react';

import type { CodeEditorCommands } from '../../../../../../../../../../code-editor';
import { codeEditorKeyChords } from '../../../../../../../../../../code-editor-keys';
import { useWorkbenchKeyboardScope } from '../../../../../../../../../../workbench-keyboard-scopes';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostPlatform,
	useFileOverlayHostPublishEditorKeys,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabFind } from '../../hooks/useFileTabFind';
import { useFileTabFormat } from '../../hooks/useFileTabFormat';
import { useFileTabUndo } from '../../hooks/useFileTabUndo';
import type { FileTabGitVersion } from '../../hooks/useFileTabGitActions';
import { useFileTabWordWrap } from '../../hooks/useFileTabWordWrap';
import { FileTabEditorMenu } from './components/file-tab-editor-menu/FileTabEditorMenu';
import { useFileTabEditorActions } from './hooks/useFileTabEditorActions';
import { useFileTabEditorMenu } from './hooks/useFileTabEditorMenu';
import styles from './FileTabEditorSurface.module.css';

interface FileTabEditorSurfaceProps {
	/** The editor's view, which fills the surface. */
	readonly children: ReactNode;
	/** What the editor's commands act on: a text editor, a diff, or a list of diffs. */
	readonly commands: CodeEditorCommands | null;
	/**
	 * The version on the right of a Git diff whose ranges VS Code's menu acts on, while that side is
	 * the current one; absent outside such a diff.
	 */
	readonly diffVersion?: (() => FileTabGitVersion | null) | undefined;
	/** Whether more than editors stand in the view, such as the headers of a list of diffs. */
	readonly mixed?: boolean | undefined;
	/**
	 * The editor that Find opens in and Undo acts on while the commands' editor has no keys; null while
	 * no text shows.
	 */
	readonly main: CodeEditorCommands | null;
	readonly ref: RefObject<HTMLDivElement | null>;
	/** Whether the surface takes the keys as a whole, as a placeholder in place of the editor does. */
	readonly takesKeys?: boolean | undefined;
	/** The keys the editor keeps from wider scopes; by default every key it binds. */
	readonly yields?: readonly KeyboardShortcutChord[] | undefined;
}

/**
 * What VS Code gives an editor around its text, whether it shows one text, a diff or a list of diffs:
 * the keys Monaco binds, which no wider scope takes while focus is in the editor, the editor's
 * commands as Actions that its `Mod+K` keys and Action search run, Find and word wrap among them, and
 * VS Code's editor menu in place of Monaco's.
 */
export function FileTabEditorSurface({
	children,
	commands,
	diffVersion,
	mixed = false,
	main,
	ref,
	takesKeys = false,
	yields,
}: FileTabEditorSurfaceProps): ReactNode {
	const platform = useFileOverlayHostPlatform();
	const host = useFileOverlayHostEditor();
	const { holdsKeys, scope: actionScope } = useFileTabEditorActions(commands, host);
	// A new search editor searches for the text selected here only while the editor holds the keys.
	useFileOverlayHostPublishEditorKeys(holdsKeys);
	useFileTabWordWrap(commands);
	const hasTextFocus = useMemoizedFn(() => commands?.hasTextFocus() === true);
	// Action search gives the keys back only after it ran an Action, so what had them before decides.
	const target = (): CodeEditorCommands | null => (holdsKeys() ? commands : main);
	const run = (id: string): void => {
		const editor = target();
		editor?.focus();
		editor?.run(id);
	};
	useFileTabFind(main === null ? null : { run, writable: () => target()?.writable() === true });
	useFileTabFormat(
		main === null ? null : { run, supports: (id) => target()?.supports(id) === true },
	);
	useFileTabUndo(main === null ? null : target);
	const contains = useMemoizedFn((node: Node) => commands?.contains(node) === true);
	useWorkbenchKeyboardScope(ref, {
		actionScope,
		contains: mixed ? contains : undefined,
		hasTextFocus,
		kind: 'code-editor',
		yields: yields ?? codeEditorKeyChords(platform, navigator.userAgent),
	});
	const menu = useFileTabEditorMenu({ commands, diffVersion, host, platform, rootReference: ref });
	return (
		<ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
			<ContextMenuTrigger
				className={styles['root']}
				ref={ref}
				// The placeholder takes the keys as a whole, as VS Code's does.
				tabIndex={takesKeys ? -1 : undefined}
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
