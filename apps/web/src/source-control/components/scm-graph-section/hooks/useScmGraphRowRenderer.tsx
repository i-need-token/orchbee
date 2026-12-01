import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { GitCommitChange } from '../../../../file-session';
import {
	VirtualTreeRowAction,
	type VirtualTreeRow,
	type VirtualTreeRowState,
} from '../../../../virtual-tree';
import { SCM_GRAPH_ACTION_IDS } from '../../../actions/scm-graph-action-ids';
import { SCM_STATUS_MESSAGES } from '../../../constants/scm-status-messages';
import { scmGraphSubject } from '../../../graph/scm-graph-row-text';
import type { ScmGraphEntry, ScmGraphItem } from '../../../graph/scm-graph-tree';
import { SCM_STATUS_FACTS, type ScmResourceStatus } from '../../../model/scm-resource';
import type { ScmViewMode } from '../../../model/scm-view-state';
import type { ScmPathDecorations } from '../../../model/ScmPathDecorations';
import { scmRelativeFolder } from '../../../utils/scmRelativeFolder';
import { ScmChangeRow } from '../../scm-change-row/ScmChangeRow';
import { ScmFolderRow } from '../../scm-folder-row/ScmFolderRow';
import { ScmGraphEntryRow } from '../components/scm-graph-entry-row/ScmGraphEntryRow';
import { ScmGraphLead } from '../components/scm-graph-lead/ScmGraphLead';
import { ScmGraphMoreRow } from '../components/scm-graph-more-row/ScmGraphMoreRow';
import type { ScmGraphCommands } from './useScmGraphCommands';

/** The status each kind of change shows as, as VS Code's Git decorates a commit's files. */
const STATUSES = {
	added: 'index-added',
	deleted: 'deleted',
	modified: 'index-modified',
	renamed: 'index-renamed',
} as const satisfies Record<GitCommitChange['type'], ScmResourceStatus>;

type ScmGraphChange = Extract<ScmGraphItem, { readonly kind: 'change' }>;

interface UseScmGraphRowRendererOptions {
	readonly commands: ScmGraphCommands;
	/** The session's Git decorations, for the folders; null while there are none to draw. */
	readonly decorations: ScmPathDecorations | null;
	/** Loads the next commits. */
	readonly loadMore: () => void;
	readonly mode: ScmViewMode;
	/** Opens a changed file as its entry leaves it. */
	readonly openVersion: (item: ScmGraphChange) => void;
	/** The Worker's separator. */
	readonly separator: '/' | '\\';
}

type ScmGraphRowRenderer = (
	row: VirtualTreeRow<string, ScmGraphItem>,
	state: Pick<VirtualTreeRowState, 'focused' | 'highlightedLabel' | 'highlights' | 'hovered'>,
) => React.ReactNode;

/** Draws a row of the graph: a commit or a node, a file or folder below one, or what loads more. */
export function useScmGraphRowRenderer({
	commands,
	decorations,
	loadMore,
	mode,
	openVersion,
	separator,
}: UseScmGraphRowRendererOptions): ScmGraphRowRenderer {
	const intl = useOrchbeeIntl();
	return React.useMemo(() => {
		const openChanges = intl.formatMessage(sourceControlMessages.timelineOpenChanges);
		const openFile = intl.formatMessage(sourceControlMessages.openFile);
		const subjectOf = ({ commit, row }: ScmGraphEntry): string => {
			if (commit !== null) return scmGraphSubject(commit);
			return intl.formatMessage(
				row.kind === 'incoming'
					? sourceControlMessages.graphIncoming
					: sourceControlMessages.graphOutgoing,
			);
		};
		return ({ collapsed, element }, { focused, highlightedLabel, highlights, hovered }) => {
			const showsButton = hovered || focused;
			switch (element.kind) {
				case 'graph':
					return null;
				case 'entry': {
					const { entry } = element;
					return (
						<ScmGraphEntryRow
							author={entry.commit?.authorName ?? entry.names?.to ?? ''}
							entry={entry}
							lead={<ScmGraphLead expanded={!collapsed} item={element} />}
							match={{ highlightedLabel, highlights }}
							openChanges={openChanges}
							showsButton={showsButton}
							subject={subjectOf(entry)}
							onOpenChanges={() =>
								commands.runOn(SCM_GRAPH_ACTION_IDS.openChanges, entry, 'button')
							}
						/>
					);
				}
				case 'folder':
					return (
						<ScmFolderRow
							actions={null}
							decorations={decorations}
							highlights={highlights}
							label={element.names.join(separator)}
							path={element.path}
						/>
					);
				case 'change': {
					const { change, entry, name } = element;
					const { path, type } = change;
					const status = STATUSES[type];
					return (
						<ScmChangeRow
							// A deleted file has no version to open.
							actions={
								type === 'deleted' || !showsButton ? null : (
									<VirtualTreeRowAction
										icon='go-to-file'
										label={openFile}
										onRun={() => openVersion(element)}
									/>
								)
							}
							count={null}
							description={
								mode === 'list' ? scmRelativeFolder(path, entry.repository, separator) : ''
							}
							highlights={{ description: [], name: highlights }}
							icon={{ name, path }}
							label={name}
							mark={{
								color: SCM_STATUS_FACTS[status].color,
								letters: SCM_STATUS_FACTS[status].letter,
								text: intl.formatMessage(SCM_STATUS_MESSAGES[status]),
							}}
							path={path}
							struckThrough={false}
						/>
					);
				}
				case 'more':
					return <ScmGraphMoreRow item={element} onLoad={loadMore} />;
			}
		};
	}, [commands, decorations, intl, loadMore, mode, openVersion, separator]);
}
