import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	formatKeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { ContextMenuContent, ContextMenuItem, ContextMenuShortcut } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './ScmInputMenu.module.css';

/** The menu's rows, by Monaco's identity for each command, with the key that runs it too. */
const ROWS = [
	{ code: 'KeyX', edits: true, id: 'editor.action.clipboardCutAction', label: 'cut' },
	{ code: 'KeyC', edits: false, id: 'editor.action.clipboardCopyAction', label: 'copy' },
	{ code: 'KeyV', edits: true, id: 'editor.action.clipboardPasteAction', label: 'paste' },
] as const;

interface ScmInputMenuProps {
	/** Gives the input the keys. */
	readonly focus: () => void;
	readonly platform: KeyboardShortcutPlatform;
	/** Whether the message cannot change, as while it commits. */
	readonly readOnly: boolean;
	/** Runs an editor command in the input. */
	readonly run: (id: string) => void;
}

/** The commit input's menu: Cut, Copy and Paste, as in the text editors. */
export function ScmInputMenu({ focus, platform, readOnly, run }: ScmInputMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ContextMenuContent
			className={styles['menu']}
			finalFocus={() => {
				const { activeElement, body } = document;
				// A press outside has placed the keys already; Base UI would take them back.
				const placed =
					activeElement !== null &&
					activeElement !== body &&
					activeElement.closest('[role="menu"]') === null;
				if (!placed) focus();
				return false;
			}}
		>
			{ROWS.map(({ code, edits, id, label }) => (
				<ContextMenuItem
					key={id}
					disabled={edits && readOnly}
					onClick={() => {
						focus();
						run(id);
					}}
				>
					{intl.formatMessage(codeEditorMessages[label])}
					<ContextMenuShortcut>
						{formatKeyboardShortcutChord({ code, modifiers: ['mod'] }, platform)}
					</ContextMenuShortcut>
				</ContextMenuItem>
			))}
		</ContextMenuContent>
	);
}
