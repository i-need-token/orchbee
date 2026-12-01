import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { VirtualTreeRow } from '../../virtual-tree';
import type { ScmRowCommands } from '../actions/scmRowActions';
import {
	scmItemMenuTarget,
	scmRowMenus,
	type ScmMenuTarget,
	type ScmRowCommand,
} from '../model/scm-menus';
import {
	scmChangesRowTarget,
	scmRepositoriesRowTarget,
	type ScmRowTarget,
} from '../model/scm-row-target';
import type { ScmTreeItem } from '../model/scm-tree';
import type { SourceControlModel } from '../model/SourceControlModel';
import type { SourceControlMenuGroup } from '../types/source-control-menu';
import { selectedTreeElements } from '../utils/selectedTreeElements';
import type { SourceControlCommands } from './useSourceControlActions';

interface UseScmMenuGroupsOptions {
	readonly commands: SourceControlCommands;
	/** Git's menu for one repository, which its row offers before the commands of the row itself. */
	readonly gitMenu: (repository: string) => readonly SourceControlMenuGroup[];
	readonly model: SourceControlModel | null;
	/** Whether this computer's file manager can show the Workspace's files. */
	readonly revealsInOS: boolean;
	readonly rowCommands: ScmRowCommands;
}

/** The context menus of the view's two trees, each for the row a request is for. */
interface ScmMenuGroups {
	/** A Changes row's menu, or View & Sort's choices on the empty space below the rows. */
	readonly changes: (
		row: VirtualTreeRow<string, ScmTreeItem> | null,
	) => readonly SourceControlMenuGroup[];
	/** A Repositories row's menu; the empty space offers none, as in VS Code. */
	readonly repositories: (
		row: VirtualTreeRow<string, string> | null,
	) => readonly SourceControlMenuGroup[];
}

/** Orchbee's own group of a file's row, after VS Code's. */
const FILE_ROW_COMMANDS: readonly ScmRowCommand[] = ['insert-paths'];

/**
 * Builds the menus when they open, as VS Code does: each row's Actions resolved for what the row
 * stands for, every selected row when it is selected, with the rows that hide left out. A file's row
 * ends with Insert Path into Terminal.
 */
export function useScmMenuGroups({
	commands,
	gitMenu,
	model,
	revealsInOS,
	rowCommands,
}: UseScmMenuGroupsOptions): ScmMenuGroups {
	const intl = useOrchbeeIntl();
	return React.useMemo(() => {
		const rowGroups = (
			menuTarget: ScmMenuTarget,
			target: ScmRowTarget,
		): readonly SourceControlMenuGroup[] => {
			const { context } = scmRowMenus(menuTarget, revealsInOS);
			const groups = menuTarget.kind === 'resource' ? [...context, FILE_ROW_COMMANDS] : context;
			return groups.flatMap((group) => {
				const rows = group.flatMap((command) => {
					const resolved = rowCommands.resolve(command, target, 'context-menu');
					if (resolved === null) return [];
					return [
						{
							checked: false,
							disabled: resolved.disabled,
							id: command,
							label: intl.formatMessage(resolved.title, resolved.title.values),
							onSelect: () => {
								rowCommands.run(command, target, 'context-menu');
							},
						},
					];
				});
				return rows.length === 0 ? [] : [{ kind: 'rows', rows }];
			});
		};
		return {
			changes: (row) => {
				if (model === null) return [];
				if (row === null) return commands.viewAndSort();
				const { repositories, view } = model.state;
				const menuTarget = scmItemMenuTarget(
					row.element,
					view.mode,
					repositories.map(({ summary }) => summary),
				);
				const target = scmChangesRowTarget(row.element, model.changes.selection.has(row.key), () =>
					selectedTreeElements(model.changes),
				);
				if (menuTarget === null || target === null) return [];
				const rows = rowGroups(menuTarget, target);
				return row.element.kind === 'repository'
					? [...gitMenu(row.element.repository), ...rows]
					: rows;
			},
			repositories: (row) => {
				if (model === null || row === null) return [];
				const target = scmRepositoriesRowTarget(
					row.element,
					model.repositories.selection.has(row.key),
					() => selectedTreeElements(model.repositories),
				);
				const { repositories, view } = model.state;
				const item = { kind: 'repository', repository: row.element } as const;
				const menuTarget = scmItemMenuTarget(
					item,
					view.mode,
					repositories.map(({ summary }) => summary),
				);
				if (menuTarget === null) return [];
				return [...gitMenu(row.element), ...rowGroups(menuTarget, target)];
			},
		};
	}, [commands, gitMenu, intl, model, revealsInOS, rowCommands]);
}
