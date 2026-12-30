import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { LineCount } from '../../changed-files';
import type { VirtualTreeRow, VirtualTreeRowState } from '../../virtual-tree';
import type { ScmRowCommands } from '../actions/scmRowActions';
import { ScmChangeRow } from '../components/scm-change-row/ScmChangeRow';
import { ScmFolderRow } from '../components/scm-folder-row/ScmFolderRow';
import { ScmRowActions, type ScmRowAction } from '../components/scm-row-actions/ScmRowActions';
import { SCM_GROUP_MESSAGES } from '../constants/scm-group-messages';
import { SCM_INCOMING_MARKS } from '../constants/scm-incoming-marks';
import { scmItemMenuTarget, scmRowMenus, type ScmRowCommand } from '../model/scm-menus';
import { scmFileHighlights } from '../model/scm-navigation-text';
import { SCM_STATUS_FACTS } from '../model/scm-resource';
import { scmChangesRowTarget } from '../model/scm-row-target';
import type { ScmTreeItem } from '../model/scm-tree';
import type { SourceControlModel, SourceControlState } from '../model/SourceControlModel';
import { scmRelativeFolder } from '../utils/scmRelativeFolder';
import { selectedTreeElements } from '../utils/selectedTreeElements';
import type { ScmControlItem } from './useScmControlRenderer';
import { useScmIncomingPaths } from './useScmIncomingPaths';
import { useScmPathDecorations } from './useScmPathDecorations';

interface UseScmChangeRowRendererOptions {
	readonly model: SourceControlModel | null;
	/** Draws a repository's commit input or action button. */
	readonly renderControl: (item: ScmControlItem) => React.ReactNode;
	/** Draws a repository's row, which the Changes tree shows above its input and groups. */
	readonly renderRepository: (repository: string) => React.ReactNode;
	readonly rowCommands: ScmRowCommands;
	readonly state: SourceControlState | null;
}

type ScmChangeRowRenderer = (
	row: VirtualTreeRow<string, ScmTreeItem>,
	state: Pick<
		VirtualTreeRowState,
		'focused' | 'highlightedLabel' | 'highlights' | 'hovered' | 'selected'
	>,
) => React.ReactNode;

/**
 * Draws a Changes row from plain values: a group, a folder or a file, with the inline buttons VS
 * Code's Git gives it while it is hovered or focused, a repository's commit input and action button,
 * or its row. A button acts on the row, or on every selected row when the row is selected.
 */
export function useScmChangeRowRenderer({
	model,
	renderControl,
	renderRepository,
	rowCommands,
	state,
}: UseScmChangeRowRendererOptions): ScmChangeRowRenderer {
	const intl = useOrchbeeIntl();
	const incomingPaths = useScmIncomingPaths(model?.session.git ?? null);
	const mode = state?.view.mode ?? 'list';
	const decorations = useScmPathDecorations(mode === 'tree' ? (model?.session ?? null) : null);
	return React.useMemo(() => {
		const separator = state?.rules?.separator ?? '/';
		const repositories = state?.repositories.map(({ summary }) => summary) ?? [];
		const buttonsOf = (
			{ changes }: SourceControlModel,
			key: string,
			item: ScmTreeItem,
		): React.ReactNode => {
			const menuTarget = scmItemMenuTarget(item, mode, repositories);
			if (menuTarget === null) return null;
			const actions = scmRowMenus(menuTarget, false).inline.flatMap((command): ScmRowAction[] => {
				const title = rowCommands.title(command);
				return title === null ? [] : [{ command, label: intl.formatMessage(title) }];
			});
			if (actions.length === 0) return null;
			const run = (command: ScmRowCommand): void => {
				const target = scmChangesRowTarget(item, changes.selection.has(key), () =>
					selectedTreeElements(changes),
				);
				if (target !== null) rowCommands.run(command, target, 'button');
			};
			return <ScmRowActions actions={actions} onRun={run} />;
		};
		return (row, { focused, highlightedLabel, highlights, hovered, selected }) => {
			const item = row.element;
			if (item.kind === 'repository') return renderRepository(item.repository);
			if (item.kind === 'input' || item.kind === 'button') return renderControl(item);
			if (model === null || item.kind === 'workspace') return null;
			const buttons = hovered || focused ? buttonsOf(model, row.key, item) : null;
			switch (item.kind) {
				case 'group':
					return (
						<ScmChangeRow
							actions={buttons}
							count={intl.formatNumber(item.resources.length)}
							description=''
							highlights={{ description: [], name: highlights }}
							icon={null}
							label={intl.formatMessage(SCM_GROUP_MESSAGES[item.group])}
							mark={null}
							path={null}
							struckThrough={false}
						/>
					);
				case 'folder':
					return (
						<ScmFolderRow
							actions={buttons}
							decorations={decorations}
							highlights={highlights}
							label={item.names.join(separator)}
							path={item.path}
						/>
					);
				case 'resource': {
					const { group, path, status } = item.resource;
					const lines =
						group === 'merge'
							? undefined
							: state?.lineCounts.get(item.repository)?.[group].get(path);
					const folder = mode === 'list' ? scmRelativeFolder(path, item.repository, separator) : '';
					const { color, letter, struckThrough } = SCM_STATUS_FACTS[status];
					const changed = { color, letters: letter, text: model.statusText(status) };
					const incoming = incomingPaths.get(path);
					const upstream = incoming === undefined ? null : SCM_INCOMING_MARKS[incoming];
					const mark =
						upstream === null
							? changed
							: {
									color,
									letters: `${upstream.letter}, ${letter}`,
									text: `${intl.formatMessage(upstream.tooltip)} • ${changed.text}`,
								};
					return (
						<ScmChangeRow
							actions={buttons}
							count={null}
							description={folder}
							highlights={scmFileHighlights({ highlightedLabel, highlights }, item.name, folder)}
							icon={{ name: item.name, path }}
							label={item.name}
							mark={mark}
							path={path}
							struckThrough={struckThrough}
						>
							{lines === undefined ? null : <LineCount lines={lines} selected={selected} />}
						</ScmChangeRow>
					);
				}
			}
		};
	}, [
		decorations,
		incomingPaths,
		intl,
		mode,
		model,
		renderControl,
		renderRepository,
		rowCommands,
		state,
	]);
}
