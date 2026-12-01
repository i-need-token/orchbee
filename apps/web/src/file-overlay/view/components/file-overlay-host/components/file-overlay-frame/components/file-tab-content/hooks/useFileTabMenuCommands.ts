import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';

import type { FileOverlayMenuCommand } from '../../../../../../../file-overlay-contract';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';

/** A title menu item that a kind of tab's content adds: the Action it runs, and its input. */
export interface FileTabMenuItem {
	readonly actionId: string;
	/** VS Code's command the item stands for, which tells it apart in its menu. */
	readonly id: string;
	readonly input: unknown;
	readonly label: MessageDescriptor;
	readonly values?: Readonly<Record<string, string>> | undefined;
}

/**
 * Reads title menu items as their menu opens: each as its Action says it stands now, left out while
 * the Action is hidden, greyed while it is disabled, and checked or not where the Action says which.
 */
export function useFileTabMenuCommands(): (
	items: readonly FileTabMenuItem[],
) => readonly FileOverlayMenuCommand[] {
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, shortcutLabelForAction } = useFileOverlayHostEditor();
	return useMemoizedFn((items: readonly FileTabMenuItem[]): readonly FileOverlayMenuCommand[] => {
		const invocation = { scope: actionScope, source: 'menu' } as const;
		return items.flatMap(({ actionId, id, input, label, values }): FileOverlayMenuCommand[] => {
			const availability = actionRuntime.resolveAction(actionId, input, invocation)?.availability;
			if (availability === undefined || availability.kind === 'hidden') return [];
			return [
				{
					checked: availability.checked,
					disabled: availability.kind === 'disabled',
					id,
					kind: 'command',
					label: intl.formatMessage(label, values),
					// A failure says so on its own card.
					run: () => {
						actionRuntime.execute(actionId, input, invocation);
					},
					shortcut: shortcutLabelForAction(actionId),
				},
			];
		});
	});
}
