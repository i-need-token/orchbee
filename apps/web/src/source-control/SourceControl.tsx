import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ContextMenu, ContextMenuTrigger, ViewProgress } from '@orchbee/ui/components';
import * as React from 'react';
import type { Ref } from 'react';

import type { FileRecordStorage, FileWorkspaceSession } from '../file-session';
import type { UserSettingsControl } from '../user-settings';
import { ViewSectionHeader, ViewSectionSash } from '../view-section';
import { VirtualTree, type VirtualTreeOpenEvent, type VirtualTreeRow } from '../virtual-tree';
import type { ScmGitCommands } from './actions/scmGitActions';
import { ScmChangesMenu } from './components/scm-changes-menu/ScmChangesMenu';
import { ScmContextMenuContent } from './components/scm-context-menu-content/ScmContextMenuContent';
import { ScmRepositoryRow } from './components/scm-repository-row/ScmRepositoryRow';
import { ScmWelcome } from './components/scm-welcome/ScmWelcome';
import {
	SCM_BUTTON_ROW_HEIGHT,
	SCM_INPUT_ROW_PADDING,
	SCM_ROW_HEIGHT,
	SCM_VISIBLE_REPOSITORIES,
} from './constants/scm-rows';
import { useGitClientFocus } from './hooks/useGitClientFocus';
import { useScmChangeRowRenderer } from './hooks/useScmChangeRowRenderer';
import { useScmControlRenderer } from './hooks/useScmControlRenderer';
import { useScmGitActions } from './hooks/useScmGitActions';
import { useScmMenuGroups } from './hooks/useScmMenuGroups';
import { useScmRowActions } from './hooks/useScmRowActions';
import { useScmSections } from './hooks/useScmSections';
import { useScmTreeMenu } from './hooks/useScmTreeMenu';
import { useSourceControlActions } from './hooks/useSourceControlActions';
import { useSourceControlFocus } from './hooks/useSourceControlFocus';
import { useSourceControlModel } from './hooks/useSourceControlModel';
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
import type { SourceControlFocus } from './types/source-control-focus';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlQuickInput,
} from './types/source-control-ports';
import type { SourceControlMenuGroup } from './types/source-control-menu';
import { scmGitMenuGroups } from './utils/scmGitMenuGroups';
import styles from './SourceControl.module.css';

interface SourceControlProps {
	readonly actionRuntime: ActionRuntime;
	/** The scope Source Control's own Actions nest in while it shows. */
	readonly actionScope: ActionScope;
	/** The sessions whose Git asks this window, which operations keep while they run. */
	readonly gitSessions: SourceControlGitSessions;
	/** Where Git failures and VS Code's other Git messages are told. */
	readonly notifications: SourceControlNotifications;
	/** Which platform's keys and clicks the trees answer to. */
	readonly platform: KeyboardShortcutPlatform;
	/** The window's modal dialog, where staging asks about merge conflicts. */
	readonly questions: SourceControlQuestions;
	/** Where VS Code's Git pickers ask, such as which parent repository to open. */
	readonly quickInput: SourceControlQuickInput;
	/** Receives what moves focus into Source Control. */
	readonly ref?: Ref<SourceControlFocus> | undefined;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	/** The user's settings, the Git ones read and answered into; without them those keep defaults. */
	readonly settings?: UserSettingsControl | undefined;
	/** Where the view mode, sort and sections are saved between runs; without it they are not. */
	readonly storage?: FileRecordStorage | undefined;
}

/** The rows a section's header and the Changes list keep at least, so neither closes by a drag. */
const SECTIONS_CHROME = 3 * SCM_ROW_HEIGHT;

/** VS Code's SCM input and action button rows, which hold their own controls. */
function isControlRow({ element }: VirtualTreeRow<string, ScmTreeItem>): boolean {
	return element.kind === 'input' || element.kind === 'button';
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
): (repository: string) => React.ReactNode {
	return React.useMemo(() => {
		const repositories = state?.repositories ?? [];
		const names = scmRepositoryNames(
			repositories.map(({ summary }) => summary.repository),
			state?.rules?.separator ?? '/',
			state?.root?.state === 'present' ? state.root.path : null,
		);
		return (repository: string): React.ReactNode => {
			const summary = repositories.find(
				(entry) => entry.summary.repository === repository,
			)?.summary;
			if (summary === undefined || state === null) return null;
			const name = names.get(repository);
			const { committing, syncing } = scmActivity(summary.busy, state.activity.get(repository));
			let activity: ScmRepositoryActivity = 'none';
			if (committing) activity = 'commit';
			else if (syncing) activity = 'sync';
			return (
				<ScmRepositoryRow
					checkout={scmCheckoutItem(summary, activity)}
					description={name?.description ?? null}
					name={name?.name ?? repository}
					path={repository}
					sync={scmSyncItem(summary, state.remotes.get(repository) ?? [], activity)}
					onSync={(action) => gitCommands.run(repository, { kind: action }, 'button')}
				/>
			);
		};
	}, [gitCommands, state]);
}

/**
 * The File Bar's Source Control: VS Code's Git view over the active Workspace. Its Repositories
 * section lists every repository with its branch and sync state, even a single one; its Changes
 * section lists each repository's groups of changed files, as a list or a tree. While no repository
 * shows, VS Code's welcome says why.
 */
export function SourceControl({
	actionRuntime,
	actionScope,
	gitSessions,
	notifications,
	platform,
	questions,
	quickInput,
	ref,
	session,
	settings,
	storage,
}: SourceControlProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = React.useRef<HTMLDivElement>(null);
	const repositoriesTree = React.useRef<HTMLDivElement>(null);
	const changesTree = React.useRef<HTMLDivElement>(null);
	const dragOrigin = React.useRef(0);
	const { model, state } = useSourceControlModel({ session, settings, storage });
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
		model,
		notifications,
		questions,
		runtime: actionRuntime,
		scope,
		session,
	});
	const gitCommands = useScmGitActions({
		gitSessions,
		model,
		notifications,
		quickInput,
		runtime: actionRuntime,
		scope,
		session,
	});
	const menus = useScmMenuGroups({ commands, model, rowCommands });
	const repositoriesMenu = useScmTreeMenu();
	const changesMenu = useScmTreeMenu();
	const { drag, dragging, sections, toggleChanges, toggleRepositories } = useScmSections(storage);
	const renderRepository = useRepositoryRenderer(state, gitCommands);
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
	const renderChangeRow = useScmChangeRowRenderer({
		model,
		renderControl: controls.render,
		renderRepository,
		rowCommands,
		state,
	});
	// VS Code's `...` of the Changes title: View & Sort, then Git's rows.
	const titleMenu = useMemoizedFn((): readonly SourceControlMenuGroup[] => {
		if (state === null) return [];
		const viewAndSort = {
			groups: commands.viewAndSort(),
			id: 'view-and-sort',
			label: intl.formatMessage(sourceControlMessages.viewAndSort),
		};
		const repositories = state.repositories.map(({ summary }) => summary);
		return [
			{ kind: 'rows', rows: [viewAndSort] },
			...scmGitMenuGroups({ gitCommands, intl, quickInput, repositories, state }),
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
		return state.repositories.some(({ summary }) =>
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
	const focusTracking = useSourceControlFocus({
		changesTree,
		focusInput,
		reference: ref,
		repositoriesTree,
		rootReference,
		treeShown: state !== null && welcome.length === 0,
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
	const busy =
		state.activity.size > 0 ||
		state.repositories.some((repository) => repository.summary.busy !== null || repository.loading);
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
	const repositoriesTitle = intl.formatMessage(sourceControlMessages.repositories);
	const changesTitle = intl.formatMessage(sourceControlMessages.changes);
	const fitted = Math.min(state.repositories.length, SCM_VISIBLE_REPOSITORIES) * SCM_ROW_HEIGHT;
	const repositoriesHeight = dragging ?? sections.repositoriesSize ?? fitted;
	const bothExpanded = !sections.repositoriesCollapsed && !sections.changesCollapsed;
	return (
		<div className={styles['root']} data-slot='source-control' ref={rootReference} tabIndex={-1}>
			{busy ? <ViewProgress label={intl.formatMessage(sourceControlMessages.progress)} /> : null}
			<section
				className={styles['section']}
				data-collapsed={sections.repositoriesCollapsed ? '' : undefined}
				data-fill={sections.changesCollapsed ? '' : undefined}
				data-view-section=''
				onFocus={focusTracking.onRepositoriesFocus}
			>
				<ViewSectionHeader
					disclosure={{ collapsed: sections.repositoriesCollapsed, onToggle: toggleRepositories }}
					label={intl.formatMessage(sourceControlMessages.section, { name: repositoriesTitle })}
					title={repositoriesTitle}
				/>
				{sections.repositoriesCollapsed ? null : (
					<ContextMenu>
						<ContextMenuTrigger
							className={styles['body']}
							style={{ '--ob-comp-source-control-repositories-height': `${repositoriesHeight}px` }}
							onContextMenu={repositoriesMenu.onTriggerContextMenu}
						>
							<VirtualTree
								label={intl.formatMessage(sourceControlMessages.repositories)}
								maxStickyRows={0}
								model={model.repositories}
								platform={platform}
								renderRow={renderRepositoryRow}
								rowHeight={SCM_ROW_HEIGHT}
								treeReference={repositoriesTree}
								onContextMenu={({ row }) => repositoriesMenu.show(menus.repositories(row))}
							/>
						</ContextMenuTrigger>
						{repositoriesMenu.groups.length === 0 ? null : (
							<ScmContextMenuContent
								finalFocus={repositoriesTree}
								groups={repositoriesMenu.groups}
							/>
						)}
					</ContextMenu>
				)}
			</section>
			{bothExpanded ? (
				<ViewSectionSash
					onDrag={(offset) => {
						const available = (rootReference.current?.clientHeight ?? 0) - SECTIONS_CHROME;
						drag.move(Math.max(SCM_ROW_HEIGHT, Math.min(dragOrigin.current + offset, available)));
					}}
					onDragEnd={drag.end}
					onDragStart={() => {
						dragOrigin.current = repositoriesHeight;
						drag.start();
					}}
				/>
			) : null}
			<section
				className={styles['section']}
				data-collapsed={sections.changesCollapsed ? '' : undefined}
				data-fill={sections.changesCollapsed ? undefined : ''}
				data-view-section=''
				onFocus={focusTracking.onChangesFocus}
			>
				<ViewSectionHeader
					disclosure={{ collapsed: sections.changesCollapsed, onToggle: toggleChanges }}
					label={intl.formatMessage(sourceControlMessages.section, { name: changesTitle })}
					title={changesTitle}
				>
					<ScmChangesMenu groups={titleMenu} />
				</ViewSectionHeader>
				{sections.changesCollapsed ? null : (
					<ContextMenu>
						<ContextMenuTrigger
							className={styles['body']}
							onContextMenu={changesMenu.onTriggerContextMenu}
						>
							<VirtualTree
								isControlRow={isControlRow}
								label={intl.formatMessage(sourceControlMessages.tree)}
								model={model.changes}
								platform={platform}
								renderRow={renderChangeRow}
								rowHeight={changeRowHeight}
								treeReference={changesTree}
								onContextMenu={({ row }) => changesMenu.show(menus.changes(row))}
								onOpen={openChange}
							/>
						</ContextMenuTrigger>
						{changesMenu.groups.length === 0 ? null : (
							<ScmContextMenuContent finalFocus={changesTree} groups={changesMenu.groups} />
						)}
					</ContextMenu>
				)}
			</section>
		</div>
	);
}
