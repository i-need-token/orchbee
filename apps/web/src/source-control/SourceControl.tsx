import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ViewProgress, type ProductIconName } from '@orchbee/ui/components';
import * as React from 'react';
import type { Ref } from 'react';

import type { FileChangeSide } from '../file-overlay';
import type {
	DesktopLocalFileHost,
	FileRecordStorage,
	FileResource,
	FileWorkspaceSession,
	GitRepositorySummary,
} from '../file-session';
import type { UserSettingsControl } from '../user-settings';
import { ViewSectionSash, ViewSectionTool } from '../view-section';
import { VirtualTree, type VirtualTreeOpenEvent, type VirtualTreeRow } from '../virtual-tree';
import type { ScmGitCommands } from './actions/scmGitActions';
import { ScmChangesMenu } from './components/scm-changes-menu/ScmChangesMenu';
import { ScmGraphSection } from './components/scm-graph-section/ScmGraphSection';
import { ScmRepositoryRow } from './components/scm-repository-row/ScmRepositoryRow';
import { ScmSection } from './components/scm-section/ScmSection';
import { ScmWelcome } from './components/scm-welcome/ScmWelcome';
import {
	SCM_BUTTON_ROW_HEIGHT,
	SCM_INPUT_ROW_PADDING,
	SCM_ROW_HEIGHT,
	SCM_VISIBLE_REPOSITORIES,
} from './constants/scm-rows';
import { useGitClientFocus } from './hooks/useGitClientFocus';
import { useScmActiveChange } from './hooks/useScmActiveChange';
import { useScmActiveRepository } from './hooks/useScmActiveRepository';
import { useScmChangeDrag } from './hooks/useScmChangeDrag';
import { useScmChangeNavigationLabel } from './hooks/useScmChangeNavigationLabel';
import { useScmChangeRowRenderer } from './hooks/useScmChangeRowRenderer';
import { useScmControlRenderer } from './hooks/useScmControlRenderer';
import { useScmGitActions } from './hooks/useScmGitActions';
import { useScmMenuGroups } from './hooks/useScmMenuGroups';
import { useScmRowActions } from './hooks/useScmRowActions';
import { useScmSashes } from './hooks/useScmSashes';
import { useScmSections } from './hooks/useScmSections';
import { useScmTreeMenu } from './hooks/useScmTreeMenu';
import { useSourceControlActions } from './hooks/useSourceControlActions';
import { useSourceControlFocus } from './hooks/useSourceControlFocus';
import { useSourceControlModel } from './hooks/useSourceControlModel';
import { useTreeRowCount } from './hooks/useTreeRowCount';
import type { ScmGitCommand } from './model/scm-git-command';
import { scmRepositoryKind } from './model/scm-repository-parents';
import { scmActivity } from './model/scmActivity';
import {
	scmCheckoutItem,
	scmRepositoryNames,
	scmSyncItem,
	type ScmRepositoryActivity,
} from './model/scm-repository-row';
import type { ScmTreeItem } from './model/scm-tree';
import type { SourceControlState } from './model/SourceControlModel';
import { scmWelcomeItems } from './model/scmWelcomeItems';
import { showsScmProgress } from './model/showsScmProgress';
import type { SourceControlFocus } from './types/source-control-focus';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlTerminals,
	SourceControlTextFiles,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from './types/source-control-ports';
import type { SourceControlMenuGroup } from './types/source-control-menu';
import { scmGitMenuGroups } from './utils/scmGitMenuGroups';
import styles from './SourceControl.module.css';

interface SourceControlProps {
	readonly actionRuntime: ActionRuntime;
	/** The scope Source Control's own Actions nest in while it shows. */
	readonly actionScope: ActionScope;
	/**
	 * What the overlay's active tab shows, whose change the Changes tree selects and whose file's
	 * repository the Graph shows; null where it shows no file.
	 */
	readonly activeSide: FileChangeSide | null;
	/** The sessions whose Git asks this window, which operations keep while they run. */
	readonly gitSessions: SourceControlGitSessions;
	/** This computer's file manager, where a file's row reveals it; null where it cannot. */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** Where Git failures and VS Code's other Git messages are told. */
	readonly notifications: SourceControlNotifications;
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** Which platform's keys and clicks the trees answer to. */
	readonly platform: KeyboardShortcutPlatform;
	/** The window's modal dialog, where staging asks about merge conflicts. */
	readonly questions: SourceControlQuestions;
	/** Where VS Code's Git pickers ask, such as which parent repository to open. */
	readonly quickInput: SourceControlQuickInput;
	/** Receives what moves focus into Source Control. */
	readonly ref?: Ref<SourceControlFocus> | undefined;
	/** Shows the Explorer with a file selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	/** The user's settings, the Git ones read and answered into; without them those keep defaults. */
	readonly settings?: UserSettingsControl | undefined;
	/** Whether the view shows now, rather than waiting behind another. */
	readonly shown: boolean;
	/** Where the view mode, sort and sections are saved between runs; without it they are not. */
	readonly storage?: FileRecordStorage | undefined;
	/** Where a repository's Open in Integrated Terminal opens a Tab, and a file's row types its path. */
	readonly terminals: SourceControlTerminals;
	/** Where Add to .gitignore writes. */
	readonly textFiles: SourceControlTextFiles;
	/** The files whose text is not on disk, which a stash and a commit ask about. */
	readonly unsavedFiles: SourceControlUnsavedFiles;
	/** Orchbee's worktree flows; null where the Workspace's machine has none. */
	readonly worktrees: SourceControlWorktrees | null;
}

/** What the Changes title's buttons run while one repository shows, as VS Code's. */
const COMMIT: ScmGitCommand = { kind: 'commit' };
const REFRESH: ScmGitCommand = { kind: 'refresh' };

/** VS Code's SCM input and action button rows hold their own controls. */
function controlKey({ element, key }: VirtualTreeRow<string, ScmTreeItem>): string | null {
	return element.kind === 'input' || element.kind === 'button' ? key : null;
}

/** A changed file gives its twistie's room to its icon. */
function startsWithFileIcon({ element }: VirtualTreeRow<string, ScmTreeItem>): boolean {
	return element.kind === 'resource';
}

/** VS Code's Changes row heights: the input's content and padding, the button's, and 22 otherwise. */
function changeRowHeight({ element }: VirtualTreeRow<string, ScmTreeItem>): number {
	switch (element.kind) {
		case 'input':
			return element.height + SCM_INPUT_ROW_PADDING;
		case 'button':
			return SCM_BUTTON_ROW_HEIGHT;
		default:
			return SCM_ROW_HEIGHT;
	}
}

/** Draws a repository row from the state of the moment the tree draws it. */
function useRepositoryRenderer(
	state: SourceControlState | null,
	gitCommands: ScmGitCommands,
	/** Whether the machine checks out, so that the row's branch can be pressed. */
	checksOut: boolean,
): (repository: string) => React.ReactNode {
	return React.useMemo(() => {
		const summaries = (state?.repositories ?? []).map(({ summary }) => summary);
		const names = scmRepositoryNames(
			summaries.map(({ repository }) => repository),
			state?.rules?.separator ?? '/',
			state?.root?.state === 'present' ? state.root.path : null,
		);
		const iconOf = (summary: GitRepositorySummary): ProductIconName => {
			const rules = state?.rules ?? null;
			const kind = rules === null ? 'repository' : scmRepositoryKind(summary, summaries, rules);
			if (kind === 'submodule') return 'archive';
			if (kind === 'worktree') return 'worktree';
			const selected =
				summaries.length > 1 && state?.visible.some((visible) => visible.summary === summary);
			return selected === true ? 'repo-selected' : 'repo';
		};
		return (repository: string): React.ReactNode => {
			const summary = summaries.find((each) => each.repository === repository);
			if (summary === undefined || state === null) return null;
			const name = names.get(repository);
			const { checkingOut, committing, syncing } = scmActivity(
				summary.busy,
				state.activity.get(repository),
			);
			let activity: ScmRepositoryActivity = 'none';
			if (checkingOut !== null) activity = 'checkout';
			else if (committing) activity = 'commit';
			else if (syncing) activity = 'sync';
			const onCheckout = (): void => {
				gitCommands.run(repository, { kind: 'checkout' }, 'button');
			};
			return (
				<ScmRepositoryRow
					checkout={scmCheckoutItem(summary, activity, checkingOut)}
					description={name?.description ?? null}
					icon={iconOf(summary)}
					name={name?.name ?? repository}
					path={repository}
					sync={scmSyncItem(summary, state.remotes.get(repository) ?? [], activity)}
					onCheckout={checksOut ? onCheckout : null}
					onSync={(action) => gitCommands.run(repository, { kind: action }, 'button')}
				/>
			);
		};
	}, [checksOut, gitCommands, state]);
}

/**
 * The File Bar's Source Control: VS Code's Git view over the active Workspace. Its Repositories
 * section lists every repository with its branch and sync state, even a single one, with submodules
 * and linked worktrees below the repository they belong to; its Changes section lists each
 * repository's groups of changed files, as a list or a tree; and its Graph draws the history of one
 * repository. While no repository shows, VS Code's welcome says why.
 */
export function SourceControl({
	actionRuntime,
	actionScope,
	activeSide,
	gitSessions,
	localFileHost,
	notifications,
	openExternal,
	platform,
	questions,
	quickInput,
	ref,
	revealInExplorer,
	session,
	settings,
	shown,
	storage,
	terminals,
	textFiles,
	unsavedFiles,
	worktrees,
}: SourceControlProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = React.useRef<HTMLDivElement>(null);
	const repositoriesTree = React.useRef<HTMLDivElement>(null);
	const changesTree = React.useRef<HTMLDivElement>(null);
	const graphTree = React.useRef<HTMLDivElement>(null);
	const { model, state } = useSourceControlModel({ session, settings, storage });
	const repositoryRows = useTreeRowCount(model?.repositories ?? null);
	useGitClientFocus(session?.git ?? null);
	const scope = React.useMemo(
		() => actionRuntime.createScope('source-control', actionScope),
		[actionRuntime, actionScope],
	);
	const commands = useSourceControlActions({
		gitSessions,
		model,
		notifications,
		quickInput,
		runtime: actionRuntime,
		scope,
		session,
	});
	const rowCommands = useScmRowActions({
		gitSessions,
		localFileHost,
		model,
		notifications,
		questions,
		revealInExplorer,
		runtime: actionRuntime,
		scope,
		session,
		terminals,
		textFiles,
	});
	const gitCommands = useScmGitActions({
		gitSessions,
		model,
		notifications,
		questions,
		quickInput,
		rowCommands,
		runtime: actionRuntime,
		scope,
		session,
		storage,
		unsavedFiles,
		worktrees,
	});
	const gitMenu = useMemoizedFn((repository: string): readonly SourceControlMenuGroup[] => {
		if (state === null) return [];
		const repositories = state.repositories.flatMap(({ summary }) =>
			summary.repository === repository ? [summary] : [],
		);
		return [
			...scmGitMenuGroups({ gitCommands, intl, quickInput, repositories, rowCommands, state }),
			commands.gitOutput(),
		];
	});
	const menus = useScmMenuGroups({
		commands,
		gitMenu,
		model,
		revealsInOS: localFileHost !== null,
		rowCommands,
	});
	const repositoriesMenu = useScmTreeMenu(repositoriesTree);
	const changesMenu = useScmTreeMenu(changesTree);
	const { resize, sections, toggle } = useScmSections(storage);
	const sashes = useScmSashes({ changesTree, graphTree, repositoriesTree, resize, sections });
	const activeRepository = useScmActiveRepository({
		activeFile: activeSide?.kind === 'file' ? activeSide.resource : null,
		model,
		state,
	});
	const renderRepository = useRepositoryRenderer(
		state,
		gitCommands,
		session?.capabilities.has('files-history') === true,
	);
	const controls = useScmControlRenderer({
		actionScope: scope,
		gitCommands,
		model,
		platform,
		state,
	});
	const renderRepositoryRow = React.useMemo(
		() =>
			(row: VirtualTreeRow<string, string>): React.ReactNode =>
				renderRepository(row.element),
		[renderRepository],
	);
	const changeDrag = useScmChangeDrag(model, state);
	const changeNavigationLabel = useScmChangeNavigationLabel(state);
	const renderChangeRow = useScmChangeRowRenderer({
		model,
		renderControl: controls.render,
		renderRepository,
		rowCommands,
		state,
	});
	// VS Code's `...` of the Changes title: View & Sort, then Git's rows, which end with its output.
	const titleMenu = useMemoizedFn((): readonly SourceControlMenuGroup[] => {
		if (state === null) return [];
		const viewAndSort = {
			groups: commands.viewAndSort(),
			id: 'view-and-sort',
			label: intl.formatMessage(sourceControlMessages.viewAndSort),
		};
		const repositories = state.visible.map(({ summary }) => summary);
		return [
			{ kind: 'rows', rows: [viewAndSort] },
			...scmGitMenuGroups({ gitCommands, intl, quickInput, repositories, rowCommands, state }),
			commands.gitOutput(),
		];
	});
	// VS Code's `open` of a change runs the change's command with the tree's pinned and preserveFocus,
	// which opens its diff, or the version or file it shows; a middle click opens its group's
	// multi-diff instead. Of an SCM input or action button row it moves focus into its control,
	// leaving no row focused and the input's row unselected.
	const openChange = useMemoizedFn(
		({ middleClick, pinned, preserveFocus, row }: VirtualTreeOpenEvent<string, ScmTreeItem>) => {
			const { element, key } = row;
			if (model === null) return;
			if (element.kind === 'resource') {
				const { group, path } = element.resource;
				const change = { group, path, repository: element.repository };
				if (middleClick) rowCommands.openGroup(change, 'pointer');
				else rowCommands.open(change, { focus: !preserveFocus, preview: !pinned }, 'pointer');
				return;
			}
			if (element.kind !== 'input' && element.kind !== 'button') return;
			controls.focus(element);
			model.changes.setFocus(null);
			const { selection } = model.changes;
			if (element.kind === 'input' && selection.size === 1 && selection.has(key)) {
				model.changes.setSelection([]);
			}
		},
	);
	// VS Code's view takes focus in the first drawn commit input while the Changes tree focuses no row.
	const focusInput = useMemoizedFn((): boolean => {
		if (model === null || state === null || sections.changesCollapsed) return false;
		if (model.changes.focus !== null) return false;
		return state.visible.some(({ summary }) =>
			controls.focus({ kind: 'input', repository: summary.repository }),
		);
	});
	const welcome =
		state === null
			? []
			: scmWelcomeItems({
					closed: state.closed,
					displayed: state.repositories.length,
					root: state.root,
					summary: state.workspace.summary,
				});
	useScmActiveChange({
		activeSide,
		model,
		shown: shown && welcome.length === 0 && !sections.changesCollapsed,
		state,
	});
	const focusTracking = useSourceControlFocus({
		focusInput,
		reference: ref,
		rootReference,
		treeShown: state !== null && welcome.length === 0,
		trees: { changes: changesTree, graph: graphTree, repositories: repositoriesTree },
	});
	if (model === null || state === null) {
		return (
			<div
				className={styles['root']}
				data-slot='source-control'
				ref={rootReference}
				tabIndex={-1}
			/>
		);
	}
	const busy = state.activity.size > 0 || state.repositories.some(showsScmProgress);
	if (welcome.length > 0) {
		return (
			<div className={styles['root']} data-slot='source-control' ref={rootReference} tabIndex={-1}>
				{busy ? <ViewProgress label={intl.formatMessage(sourceControlMessages.progress)} /> : null}
				<ScmWelcome
					items={welcome}
					os={state.rules?.os ?? null}
					onInitialize={commands.initializeRepository}
					onManageUnsafe={commands.manageUnsafeRepositories}
					onOpenParent={commands.openParentRepositories}
					onReopenClosed={commands.reopenClosedRepositories}
				/>
			</div>
		);
	}
	const { changesCollapsed, graphCollapsed, graphSize, repositoriesCollapsed } = sections;
	const graphOffered = model.session.capabilities.has('files-history');
	const graphExpanded = graphOffered && !graphCollapsed;
	const listsExpanded = !changesCollapsed || graphExpanded;
	const fitted = Math.min(repositoryRows, SCM_VISIBLE_REPOSITORIES) * SCM_ROW_HEIGHT;
	const [onlyRepository] = state.visible.length === 1 ? state.visible : [];
	const singleRepository = onlyRepository?.summary.repository ?? null;
	return (
		<div className={styles['root']} data-slot='source-control' ref={rootReference} tabIndex={-1}>
			{busy ? <ViewProgress label={intl.formatMessage(sourceControlMessages.progress)} /> : null}
			<ScmSection
				collapsed={repositoriesCollapsed}
				height={listsExpanded ? (sections.repositoriesSize ?? fitted) : null}
				menu={repositoriesMenu}
				title={intl.formatMessage(sourceControlMessages.repositories)}
				tools={
					<>
						{state.closed === 0 ? null : (
							<ViewSectionTool
								icon='repo'
								label={intl.formatMessage(sourceControlMessages.closedRepositoriesTitle)}
								onPress={commands.reopenClosedRepositories}
							/>
						)}
						{state.repositories.length > 1 ? (
							<ScmChangesMenu groups={commands.sortAndSelectRepositories} />
						) : null}
					</>
				}
				onFocus={focusTracking.onRepositoriesFocus}
				onToggle={() => toggle('repositories')}
			>
				<VirtualTree
					expandsOnTwistieOnly
					keyboardScope={{ actionScope: scope, widget: 'source-control-repositories' }}
					label={intl.formatMessage(sourceControlMessages.repositories)}
					model={model.repositories}
					multipleSelection={state.selectionMode === 'multiple'}
					platform={platform}
					renderRow={renderRepositoryRow}
					rowHeight={SCM_ROW_HEIGHT}
					treeReference={repositoriesTree}
					onContextMenu={({ row }) => repositoriesMenu.show(menus.repositories(row))}
				/>
			</ScmSection>
			{!repositoriesCollapsed && listsExpanded ? (
				<ViewSectionSash
					onDrag={sashes.onRepositoriesDrag}
					onDragEnd={sashes.onDragEnd}
					onDragStart={sashes.onDragStart}
				/>
			) : null}
			<ScmSection
				collapsed={changesCollapsed}
				height={null}
				menu={changesMenu}
				title={intl.formatMessage(sourceControlMessages.changes)}
				tools={
					<>
						{singleRepository === null ? null : (
							<>
								<ViewSectionTool
									disabled={gitCommands.availability(singleRepository, COMMIT) !== 'enabled'}
									icon='check'
									label={intl.formatMessage(gitCommands.title(COMMIT))}
									onPress={() => gitCommands.run(singleRepository, COMMIT, 'button')}
								/>
								<ViewSectionTool
									icon='refresh'
									label={intl.formatMessage(gitCommands.title(REFRESH))}
									onPress={() => gitCommands.run(singleRepository, REFRESH, 'button')}
								/>
							</>
						)}
						<ScmChangesMenu groups={titleMenu} />
					</>
				}
				onFocus={focusTracking.onChangesFocus}
				onToggle={() => toggle('changes')}
			>
				<VirtualTree
					alignIconWithTwistie={startsWithFileIcon}
					controlKey={controlKey}
					dragAndDrop={changeDrag}
					keyboardNavigationLabel={changeNavigationLabel}
					keyboardScope={{ actionScope: scope, widget: 'source-control-changes' }}
					label={intl.formatMessage(sourceControlMessages.tree)}
					model={model.changes}
					platform={platform}
					renderRow={renderChangeRow}
					rowHeight={changeRowHeight}
					treeReference={changesTree}
					onContextMenu={({ row }) => changesMenu.show(menus.changes(row))}
					onOpen={openChange}
				/>
			</ScmSection>
			{!changesCollapsed && graphExpanded ? (
				<ViewSectionSash
					onDrag={sashes.onGraphDrag}
					onDragEnd={sashes.onDragEnd}
					onDragStart={sashes.onDragStart}
				/>
			) : null}
			{graphOffered ? (
				<ScmGraphSection
					actionScope={scope}
					activeRepository={activeRepository}
					collapsed={graphCollapsed}
					gitCommands={gitCommands}
					height={changesCollapsed ? null : graphSize}
					model={model}
					notifications={notifications}
					openExternal={openExternal}
					platform={platform}
					quickInput={quickInput}
					runtime={actionRuntime}
					shown={shown}
					state={state}
					storage={storage}
					treeReference={graphTree}
					onFocus={focusTracking.onGraphFocus}
					onToggle={() => toggle('graph')}
				/>
			) : null}
		</div>
	);
}
