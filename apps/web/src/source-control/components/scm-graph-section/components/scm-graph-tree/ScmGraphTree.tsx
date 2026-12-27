import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import type { FilePathRules, GitPort } from '../../../../../file-session';
import {
	VirtualTree,
	type VirtualTreeOpenEvent,
	type VirtualTreeRow,
	type VirtualTreeRowLabel,
	type VirtualTreeRowLead,
	type VirtualTreeSurface,
} from '../../../../../virtual-tree';
import type { ScmOpenTabInput } from '../../../../actions/openScmTab';
import { SCM_ROW_HEIGHT } from '../../../../constants/scm-rows';
import { scmGraphChangeTab, scmGraphVersionTab } from '../../../../graph/scm-graph-openings';
import { scmGraphNavigationLabel } from '../../../../graph/scm-graph-row-text';
import type { ScmGraphItem } from '../../../../graph/scm-graph-tree';
import type { ScmGraphModel } from '../../../../graph/ScmGraphModel';
import type { ScmPathDecorations } from '../../../../model/ScmPathDecorations';
import type { ScmViewMode } from '../../../../model/scm-view-state';
import type { ScmTreeMenu } from '../../../../hooks/useScmTreeMenu';
import type { SourceControlMenuGroup } from '../../../../types/source-control-menu';
import type { ScmGraphCommands } from '../../hooks/useScmGraphCommands';
import { useScmGraphRowRenderer } from '../../hooks/useScmGraphRowRenderer';
import { scmGraphMenuGroups } from '../../utils/scmGraphMenuGroups';
import { ScmGraphDetails } from '../scm-graph-details/ScmGraphDetails';
import { ScmGraphLead } from '../scm-graph-lead/ScmGraphLead';

interface ScmGraphTreeProps {
	/** Where the list's keys run Actions. */
	readonly actionScope: ActionScope;
	readonly commands: ScmGraphCommands;
	/** The session's Git decorations, for the folders; null while there are none to draw. */
	readonly decorations: ScmPathDecorations | null;
	readonly git: GitPort;
	readonly gitCommands: Parameters<typeof scmGraphMenuGroups>[0]['gitCommands'];
	/** The repository's page on GitHub, where pages open; null without one. */
	readonly gitHub: string | null;
	readonly menu: ScmTreeMenu;
	readonly mode: ScmViewMode;
	readonly model: ScmGraphModel;
	/** Opens a tab in the overlay. */
	readonly openTab: (input: ScmOpenTabInput) => void;
	/** Whether pages open. */
	readonly opensPages: boolean;
	readonly platform: KeyboardShortcutPlatform;
	readonly rules: FilePathRules;
	/** The surface the list stands on, which its sticky rows paint. */
	readonly surface: VirtualTreeSurface;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
	readonly workspaceId: string;
}

type ScmGraphChange = Extract<ScmGraphItem, { readonly kind: 'change' }>;

/**
 * What a row starts with: the lanes beside it, then the levels of a changed file below them. An entry
 * draws its own lanes.
 */
function renderLead({
	collapsed,
	collapsible,
	depth,
	element,
}: VirtualTreeRow<string, ScmGraphItem>): VirtualTreeRowLead | null {
	switch (element.kind) {
		case 'graph':
			return null;
		case 'entry':
			return { content: null, depth: 0, twistie: false };
		case 'change':
		case 'folder':
		case 'more': {
			const below = element.kind !== 'more';
			return {
				content: <ScmGraphLead expanded={!collapsed} item={element} />,
				depth: below ? depth - 2 : 0,
				twistie: below && collapsible,
			};
		}
	}
}

/** What the find and typing match of a row, as VS Code's graph. */
function navigationLabel({ element }: VirtualTreeRow<string, ScmGraphItem>): VirtualTreeRowLabel {
	switch (element.kind) {
		case 'change':
			return element.name;
		case 'entry': {
			const { commit, names } = element.entry;
			return scmGraphNavigationLabel(commit?.message ?? '', commit?.authorName ?? names?.to ?? '');
		}
		case 'folder':
			return element.names.join('/');
		case 'graph':
		case 'more':
			return '';
	}
}

/**
 * The graph's list: VS Code's tree of commits with their lanes, whose changed files open as a diff.
 * A click previews and leaves the keys in the list.
 */
export function ScmGraphTree({
	actionScope,
	commands,
	decorations,
	git,
	gitCommands,
	gitHub,
	menu,
	mode,
	model,
	openTab,
	opensPages,
	platform,
	rules,
	surface,
	treeReference,
	workspaceId,
}: ScmGraphTreeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const loadMore = useMemoizedFn(() => {
		void model.loadMore();
	});
	const openVersion = useMemoizedFn((item: ScmGraphChange) => {
		const change = scmGraphVersionTab(intl, item, rules);
		if (change !== null) openTab({ change, focus: true, preview: true, workspaceId });
	});
	const renderRow = useScmGraphRowRenderer({
		commands,
		decorations,
		loadMore,
		mode,
		openVersion,
		separator: rules.separator,
	});
	const open = useMemoizedFn(
		({ pinned, preserveFocus, row }: VirtualTreeOpenEvent<string, ScmGraphItem>) => {
			const { element } = row;
			const change = element.kind === 'change' ? scmGraphChangeTab(intl, element, rules) : null;
			if (change === null) return;
			openTab({
				change,
				focus: !preserveFocus,
				preview: !pinned,
				workspaceId,
			});
		},
	);
	const menuOf = useMemoizedFn(
		(row: VirtualTreeRow<string, ScmGraphItem> | null): readonly SourceControlMenuGroup[] => {
			const element = row?.element;
			if (element?.kind === 'entry') {
				return scmGraphMenuGroups({ commands, entry: element.entry, gitCommands, gitHub, intl });
			}
			// A deleted file has no version to open.
			if (element?.kind !== 'change' || element.change.type === 'deleted') return [];
			return [
				{
					kind: 'rows',
					rows: [
						{
							checked: false,
							disabled: false,
							id: 'open-file',
							label: intl.formatMessage(sourceControlMessages.openFile),
							onSelect: () => openVersion(element),
						},
					],
				},
			];
		},
	);
	const hoverCard = useMemoizedFn(
		({ element }: VirtualTreeRow<string, ScmGraphItem>): React.ReactNode =>
			element.kind === 'entry' && element.entry.commit !== null ? (
				<ScmGraphDetails
					commands={commands}
					commit={element.entry.commit}
					entry={element.entry}
					git={git}
					gitHub={gitHub}
					opensPages={opensPages}
				/>
			) : null,
	);
	return (
		<VirtualTree
			hoverCard={hoverCard}
			keyboardNavigationLabel={navigationLabel}
			keyboardScope={{ actionScope, widget: 'source-control-graph' }}
			label={intl.formatMessage(sourceControlMessages.graphTree)}
			model={model.tree}
			multipleSelection={false}
			platform={platform}
			renderLead={renderLead}
			renderRow={renderRow}
			rowHeight={SCM_ROW_HEIGHT}
			surface={surface}
			treeReference={treeReference}
			onContextMenu={({ row }) => menu.show(menuOf(row))}
			onOpen={open}
		/>
	);
}
