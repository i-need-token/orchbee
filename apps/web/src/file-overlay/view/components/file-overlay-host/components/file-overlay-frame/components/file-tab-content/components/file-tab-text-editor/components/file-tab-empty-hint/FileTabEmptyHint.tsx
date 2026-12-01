import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import {
	codeEditorDisplay,
	type CodeEditorTextHandle,
} from '../../../../../../../../../../../../code-editor';
import { FILE_OVERLAY_ACTION_IDS } from '../../../../../../../../../../../file-overlay-actions';
import { useFileOverlayHostEditor } from '../../../../../../../../contexts/file-overlay-host-store';
import styles from './FileTabEmptyHint.module.css';

interface FileTabEmptyHintProps {
	/** The editor that shows the new file. */
	readonly handle: CodeEditorTextHandle;
}

/**
 * VS Code's hint in a new file that is empty plain text: Change Language Mode, and a choice on this
 * device not to see the hint again. Typing dismisses it.
 */
export function FileTabEmptyHint({ handle }: FileTabEmptyHintProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, shortcutLabelForAction } = useFileOverlayHostEditor();
	const { emptyHint } = useSyncExternalStore(
		codeEditorDisplay.subscribe,
		codeEditorDisplay.getOptions,
	);
	const [node] = useState(() => globalThis.document.createElement('div'));
	useLayoutEffect(
		() => (emptyHint ? handle.showInEmptyText(node) : undefined),
		[emptyHint, handle, node],
	);
	if (!emptyHint) return null;
	const actionId = FILE_OVERLAY_ACTION_IDS.changeLanguageMode;
	const keys = shortcutLabelForAction(actionId);
	const link = (onPress: () => void) => (chunks: readonly ReactNode[]) => (
		<button className={styles['link']} tabIndex={-1} type='button' onClick={onPress}>
			{chunks}
		</button>
	);
	return createPortal(
		<p className={styles['root']} data-slot='file-tab-empty-hint'>
			{intl.formatMessage(fileOverlayMessages.emptyHint, {
				dismiss: link(() => {
					codeEditorDisplay.change({ emptyHint: false });
					handle.focus();
				}),
				hasKeys: keys !== undefined,
				keys: keys ?? '',
				language: link(() => {
					handle.focus();
					actionRuntime.execute(actionId, undefined, { scope: actionScope, source: 'button' });
				}),
			})}
		</p>,
		node,
	);
}
