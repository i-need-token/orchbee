import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ViewProgress } from '@orchbee/ui/components';
import * as React from 'react';

import { FILE_OVERLAY_ACTION_IDS } from '../../../file-overlay';
import type { FileRecordStorage } from '../../../file-session';
import type { ViewSectionViews } from '../../../view-section';
import type { VirtualTreeSurface } from '../../../virtual-tree';
import type { ScmOpenTabInput } from '../../actions/openScmTab';
import type { ScmGitCommands } from '../../actions/scmGitActions';
import { useScmPathDecorations } from '../../hooks/useScmPathDecorations';
import { useScmTreeMenu } from '../../hooks/useScmTreeMenu';
import type { SourceControlModel, SourceControlState } from '../../model/SourceControlModel';
import type {
	SourceControlNotifications,
	SourceControlQuickInput,
} from '../../types/source-control-ports';
import { ScmSection } from '../scm-section/ScmSection';
import { ScmGraphTools } from './components/scm-graph-tools/ScmGraphTools';
import { ScmGraphTree } from './components/scm-graph-tree/ScmGraphTree';
import { useScmGraphCommands } from './hooks/useScmGraphCommands';
import { useScmGraphModel } from './hooks/useScmGraphModel';
import styles from './ScmGraphSection.module.css';

interface ScmGraphSectionProps {
	/** Source Control's scope, which the Graph's own nests in. */
	readonly actionScope: ActionScope;
	/** The repository last used, whose graph shows unless the person chose another. */
	readonly activeRepository: string | null;
	readonly collapsed: boolean;
	readonly gitCommands: ScmGitCommands;
	/** The tree's height in CSS pixels; null to take the room the other sections leave. */
	readonly height: number | null;
	readonly model: SourceControlModel;
	readonly notifications: SourceControlNotifications;
	readonly onFocus: () => void;
	readonly onToggle: () => void;
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	readonly platform: KeyboardShortcutPlatform;
	readonly quickInput: SourceControlQuickInput;
	readonly runtime: ActionRuntime;
	/** Whether the view around the section shows. */
	readonly shown: boolean;
	readonly state: SourceControlState;
	readonly storage: FileRecordStorage | undefined;
	/** The surface the list stands on, which its sticky rows paint. */
	readonly surface: VirtualTreeSurface;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
	/** Source Control's sections, which the header's menu shows and hides. */
	readonly views: ViewSectionViews;
}

/**
 * VS Code's Graph: the history of one repository from the references it shows, drawn with the lanes
 * of its branches, what the branch and its remote one have of their own, and each commit's changes.
 */
export function ScmGraphSection({
	actionScope,
	activeRepository,
	collapsed,
	gitCommands,
	height,
	model: sourceControl,
	notifications,
	onFocus,
	onToggle,
	openExternal,
	platform,
	quickInput,
	runtime,
	shown,
	state: sourceControlState,
	storage,
	surface,
	treeReference,
	views,
}: ScmGraphSectionProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const scope = React.useMemo(
		() => runtime.createScope('source-control-graph', actionScope),
		[actionScope, runtime],
	);
	const { model, state } = useScmGraphModel({
		activeRepository,
		notifications,
		shown: shown && !collapsed,
		sourceControl,
		storage,
	});
	const commands = useScmGraphCommands({
		model,
		notifications,
		openExternal,
		quickInput,
		runtime,
		scope,
		sourceControl,
	});
	const decorations = useScmPathDecorations(state?.mode === 'tree' ? sourceControl.session : null);
	const menu = useScmTreeMenu(treeReference);
	const openTab = useMemoizedFn((input: ScmOpenTabInput) => {
		// The tree turned a click or a key into the open, so the section runs the Action itself.
		runtime.execute(FILE_OVERLAY_ACTION_IDS.openFile, input, { scope, source: 'programmatic' });
	});
	const title = intl.formatMessage(sourceControlMessages.graph);
	const { rules } = sourceControlState;
	const opensPages = openExternal !== undefined;
	return (
		<ScmSection
			badge={
				state?.outdated === true
					? {
							hint: intl.formatMessage(sourceControlMessages.graphOutdatedHint),
							label: intl.formatMessage(sourceControlMessages.graphOutdated),
						}
					: undefined
			}
			collapsed={collapsed}
			height={height}
			menu={menu}
			title={title}
			tools={
				state === null ? null : (
					<ScmGraphTools
						commands={commands}
						gitCommands={gitCommands}
						sourceControl={sourceControlState}
						state={state}
					/>
				)
			}
			toolsStay
			views={views}
			onFocus={onFocus}
			onToggle={onToggle}
		>
			{state?.busy === true ? <ViewProgress label={title} /> : null}
			{state?.empty === true ? (
				<p className={styles['empty']}>{intl.formatMessage(sourceControlMessages.graphEmpty)}</p>
			) : null}
			{model === null || state?.empty !== false || rules === null ? null : (
				<ScmGraphTree
					actionScope={scope}
					commands={commands}
					decorations={decorations}
					git={sourceControl.session.git}
					gitCommands={gitCommands.graph}
					gitHub={opensPages ? state.gitHub : null}
					menu={menu}
					mode={state.mode}
					model={model}
					openTab={openTab}
					opensPages={opensPages}
					platform={platform}
					rules={rules}
					surface={surface}
					treeReference={treeReference}
					workspaceId={sourceControl.session.workspaceId}
				/>
			)}
		</ScmSection>
	);
}
