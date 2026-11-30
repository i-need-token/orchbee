import { useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import { useEffect, useMemo, useReducer } from 'react';

import type { FileOverlayTitleButton } from '../../../../../../../file-overlay-contract';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameContentButtons } from '../../../contexts/file-overlay-frame-store';

/** A title button that a kind of tab's content adds: the Action it runs, and the input it runs on. */
export interface FileTabTitleItem {
	readonly actionId: string;
	readonly icon: ProductIconName;
	/** VS Code's command the button stands for, which tells it apart in the row. */
	readonly id: string;
	readonly input: unknown;
	readonly label: MessageDescriptor;
}

/**
 * Shows `items` at the tab row's end, before the Workbench's title actions, while the calling content
 * is mounted, each as VS Code shows an editor's title action: left out while its Action is hidden and
 * greyed while it is disabled, as the Action says each time it changes, with the keys that run it.
 * Pass the same array while the items stay the same. Items of several callers stand by `order`,
 * VS Code's in its `navigation` group.
 */
export function useFileTabTitleButtons(items: readonly FileTabTitleItem[], order = 0): void {
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, shortcutLabelForAction } = useFileOverlayHostEditor();
	const [revision, increment] = useReducer((count: number) => count + 1, 0);
	useEffect(() => {
		const subscription = actionRuntime.subscribe(increment);
		// The Actions may have changed between the render and this subscription.
		increment();
		return () => subscription.dispose();
	}, [actionRuntime]);
	const buttons = useMemo(() => {
		void revision;
		const invocation = { scope: actionScope, source: 'button' } as const;
		return items.flatMap(({ actionId, icon, id, input, label }): FileOverlayTitleButton[] => {
			// Null while the Action is hidden or not registered.
			const resolved = actionRuntime.resolveAction(actionId, input, invocation);
			if (resolved === null) return [];
			return [
				{
					disabled: resolved.availability.kind === 'disabled',
					icon,
					id,
					kind: 'command',
					label: intl.formatMessage(label),
					run: () => {
						actionRuntime.execute(actionId, input, invocation);
					},
					shortcut: shortcutLabelForAction(actionId),
				},
			];
		});
	}, [actionRuntime, actionScope, intl, items, revision, shortcutLabelForAction]);
	useFileOverlayFrameContentButtons(buttons, order);
}
