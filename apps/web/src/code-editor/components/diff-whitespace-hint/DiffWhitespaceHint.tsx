import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { DiffDifferences } from '../../followDiffDifferences';
import { keepKeys } from '../../keepKeys';
import type { editor } from '../../monaco-entry';
import { showInEditorCorner } from '../../showInEditorCorner';

interface DiffWhitespaceHintProps {
	readonly differences: DiffDifferences;
	readonly instance: editor.IStandaloneDiffEditor;
	/** Counts the space as well, for every diff. */
	readonly onShow: () => void;
	readonly runtime: { readonly editor: Pick<typeof editor, 'OverlayWidgetPositionPreference'> };
}

/**
 * VS Code's Show Whitespace Differences over a diff that shows no change where only the space it
 * leaves out changed.
 */
export function DiffWhitespaceHint({
	differences,
	instance,
	onShow,
	runtime,
}: DiffWhitespaceHintProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [corner] = useState(() => document.createElement('div'));
	const offered = useSyncExternalStore(
		differences.subscribe,
		() => differences.read() === 'whitespace',
	);
	useLayoutEffect(() => {
		if (!offered) return undefined;
		return showInEditorCorner(
			instance.getModifiedEditor(),
			runtime.editor,
			'orchbee.whitespace-hint',
			corner,
		);
	}, [corner, instance, offered, runtime]);
	if (!offered) return null;
	return createPortal(
		<Button
			size='xs'
			onClick={() => {
				// The button goes, and the keys it has would go with it.
				if (corner.contains(document.activeElement)) instance.getModifiedEditor().focus();
				onShow();
			}}
			onMouseDown={keepKeys}
		>
			{intl.formatMessage(codeEditorMessages.showWhitespaceDifferences)}
		</Button>,
		corner,
	);
}
