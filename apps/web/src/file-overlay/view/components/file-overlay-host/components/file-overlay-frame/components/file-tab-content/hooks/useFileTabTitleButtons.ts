import { useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import { useEffect, useMemo, useReducer } from 'react';

import type {
	FileOverlayMenuEntry,
	FileOverlayTitleButton,
} from '../../../../../../../file-overlay-contract';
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
	/** The dropdown of a split button, VS Code's beside the button itself. */
	readonly menu?:
		| {
				/** Reads its rows as it opens. */
				readonly entries: () => readonly FileOverlayMenuEntry[];
				readonly label: MessageDescriptor;
		  }
		| undefined;
}

/**
 * Shows `items` at the tab row's end, before the Workbench's title actions, while the calling content
 * is mounted, each as VS Code shows an editor's title action: left out while its Action is hidden,
 * greyed while it is disabled, and pressed while it says it is on, as the Action says each time it
 * changes, with the keys that run it.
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
		return items.flatMap(({ actionId, icon, id, input, label, menu }): FileOverlayTitleButton[] => {
			// Null while the Action is hidden or not registered.
			const availability = actionRuntime.resolveAction(actionId, input, invocation)?.availability;
			if (availability === undefined || availability.kind === 'hidden') return [];
			return [
				{
					checked: availability.checked,
					disabled: availability.kind === 'disabled',
					icon,
					id,
					kind: 'command',
					label: intl.formatMessage(label),
					menu:
						menu === undefined
							? undefined
							: { entries: menu.entries, label: intl.formatMessage(menu.label) },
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
