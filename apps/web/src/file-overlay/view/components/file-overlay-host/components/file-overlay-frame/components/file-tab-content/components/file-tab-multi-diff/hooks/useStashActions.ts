import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import type { FileTabStashDiff } from '../../../../../../../../../../file-tab-inputs';
import type { FileOverlayStashCommand } from '../../../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostCommands,
	useFileOverlayHostEditor,
} from '../../../../../../../contexts/file-overlay-host-store';
import {
	useFileTabTitleButtons,
	type FileTabTitleItem,
} from '../../../hooks/useFileTabTitleButtons';

const GIT_CATEGORY = { id: 'git', title: sourceControlMessages.actionCategory };

const ENABLED: ActionAvailability = { kind: 'enabled' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/** VS Code's buttons of a shown stash, the first of its `navigation` group. */
const COMMANDS = {
	apply: {
		actionId: 'file-overlay.stash.apply',
		icon: 'git-stash-apply',
		id: 'git.stashApplyEditor',
		input: undefined,
		label: sourceControlMessages.stashApplyEditor,
	},
	drop: {
		actionId: 'file-overlay.stash.drop',
		icon: 'trash',
		id: 'git.stashDropEditor',
		input: undefined,
		label: sourceControlMessages.stashDropEditor,
	},
} as const satisfies Readonly<Record<FileOverlayStashCommand, FileTabTitleItem>>;

const STASH_COMMANDS: readonly FileOverlayStashCommand[] = ['apply', 'drop'];
const ITEMS: readonly FileTabTitleItem[] = [COMMANDS.apply, COMMANDS.drop];
const NO_ITEMS: readonly FileTabTitleItem[] = [];

/** Their place in VS Code's `navigation` group. */
const TITLE_ORDER = 1;

/**
 * VS Code's Apply Stash and Drop Stash for the shown stash, as Actions in the Workbench's scope and as
 * its title buttons while it shows, as VS Code offers them while a stash is the active editor: each
 * closes the stash's tab with it. Null offers none.
 */
export function useStashActions(stash: FileTabStashDiff | null, tabId: string): void {
	const changes = useFileOverlayHostChanges();
	const commands = useFileOverlayHostCommands();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const execute = useMemoizedFn(
		(
			command: FileOverlayStashCommand,
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> | ActionResult<void> =>
			changes === null || stash === null
				? UNCHANGED
				: changes.changeStash(command, stash, context, () => {
						commands.closeTab(tabId, 'button');
					}),
	);
	const shown = stash !== null;
	useEffect(() => {
		if (!shown) return undefined;
		const registrations = STASH_COMMANDS.map((command) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: GIT_CATEGORY,
					execution: {
						// VS Code runs a repository's operations one after another.
						concurrency: 'serialize',
						concurrencyKey: () => 'git',
						mode: 'foreground',
					},
					getAvailability: () => ENABLED,
					handler: { execute: (context) => execute(command, context) },
					// VS Code parity: git.stashApplyEditor and git.stashDropEditor.
					id: COMMANDS[command].actionId,
					input: noActionInput,
					title: COMMANDS[command].label,
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, execute, shown]);
	useFileTabTitleButtons(shown ? ITEMS : NO_ITEMS, TITLE_ORDER);
}
