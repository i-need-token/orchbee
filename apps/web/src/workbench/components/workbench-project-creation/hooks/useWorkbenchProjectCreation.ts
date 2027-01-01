import {
	defineAction,
	type ActionExecution,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	WORKBENCH_ACTION_IDS,
	workbenchProjectNewInput,
	type WorkbenchActionCatalog,
	type WorkbenchProjectNewInput,
} from '../../../actions/workbench-action-ids';
import {
	readWorkbenchDirectoryRefusal,
	type WorkbenchDirectoryRefusal,
} from '../../../model/readWorkbenchDirectoryRefusal';
import type {
	WorkbenchProjectCreationReceipt,
	WorkbenchProjectFolderAcquisition,
	WorkbenchProjectFolderAcquisitionFailureCode,
} from '../../../types/workbench-project-folder-acquisition';
import { useNewProjectFolder, type NewProjectFolderView } from './useNewProjectFolder';
import { useProjectFolderAcquisition } from './useProjectFolderAcquisition';

interface UseWorkbenchProjectCreationOptions {
	/** Absent where the host offers no folder picker, so a person enters the folder's path. */
	readonly acquisition: WorkbenchProjectFolderAcquisition | undefined;
	readonly activateCreatedProject: (
		receipt: WorkbenchProjectCreationReceipt,
	) => ActionExecution<void>;
	/**
	 * Opens the Project for the New Folder dialog. The dialog shows a failure in its own recovery,
	 * so the outcome is not reported again.
	 */
	readonly createNewFolderProject: (
		path: string,
	) => ActionExecution<WorkbenchProjectCreationReceipt>;
	/** `machine` names the other machine whose folder `path` is; absent for this computer. */
	readonly createWorkspaceAtDirectory: (
		projectId: string,
		path: string,
		machine?: string,
	) => ActionExecution<unknown>;
	readonly createProject: (path: string) => ActionExecution<WorkbenchProjectCreationReceipt>;
	readonly isCreatedProjectActive: (receipt: WorkbenchProjectCreationReceipt) => boolean;
	/** The path form now says why its folder was refused, so the status line need not. */
	readonly onDirectoryRefusalShown: () => void;
	readonly scope: ActionScope;
	/** The Workbench's own, as the Sidebar's menu starts New Project through it. */
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/**
 * The other machine a new Workspace opens on beside the focused one: its folders take the place of
 * this computer's, so its folder is typed, and `~` names its home.
 */
interface WorkbenchOtherMachineFolder {
	readonly machine: string;
	/** The folder the field starts with, where a new Workspace beside the focused one opens. */
	readonly directory: string;
	/** That machine's home, null where it did not say. */
	readonly home: string | null;
	/** What the field's help says: whose folders it names and what `~` is. */
	readonly help: string;
}

interface WorkbenchProjectPathForm {
	/** The help in place of this computer's, for a folder on another machine. */
	readonly help?: string | undefined;
	readonly title?: string | undefined;
	readonly close: () => void;
	readonly path: string;
	/** Why the Server refused the folder, while the field still holds the refused text. */
	readonly refusal: WorkbenchDirectoryRefusal | null;
	readonly setPath: (path: string) => void;
	readonly submit: (path: string) => void;
}

/** Shared Folder acquisition for new Projects and Workspaces in an existing Project. */
export interface WorkbenchProjectCreationView {
	/** `otherMachine` opens the folder field for that machine in place of this computer's picker. */
	readonly requestWorkspaceDirectory: (
		projectId: string,
		title: string,
		otherMachine?: WorkbenchOtherMachineFolder,
	) => void;
	readonly dismissFailure: () => void;
	readonly failure: WorkbenchProjectFolderAcquisitionFailureCode | null;
	readonly newFolder: NewProjectFolderView;
	/** The folder path form, open where the host has no folder picker. */
	readonly pathForm: WorkbenchProjectPathForm | null;
}

/** Where a typed folder opens a new Workspace: in a Project, on another machine where one is named. */
interface WorkspaceTarget {
	readonly projectId: string;
	readonly otherMachine?: WorkbenchOtherMachineFolder | undefined;
}

/** A path form submission whose refusal can reopen the form as it was. */
interface PathFormSubmission {
	readonly path: string;
	readonly target: WorkspaceTarget | null;
	readonly title: string | undefined;
}

/**
 * `path` with a leading `~` under `home`, in the form of the system `home` is spelled in: a `/`
 * home takes `~` and `~/…`, any other `~`, `~\…` and `~/…` with backslashes. Anything else, and
 * any `~` without a home, stays as typed.
 */
function underHome(path: string, home: string | null): string {
	if (home === null || !path.startsWith('~')) return path;
	const rest = path.slice(1);
	const posix = home.startsWith('/');
	if (rest !== '' && !(rest.startsWith('/') || (!posix && rest.startsWith('\\')))) return path;
	const separator = posix ? '/' : '\\';
	const parts = rest.split(posix ? '/' : /[/\\]/u).filter((part) => part !== '');
	const base = home.endsWith(separator) ? home.slice(0, -1) : home;
	return parts.length === 0 ? home : [base, ...parts].join(separator);
}

/**
 * Starts a Project from a folder a person selects or creates, through the New Project Action that
 * Search offers. The workflow belongs to the window rather than the sidebar, so it runs while the
 * sidebar is hidden. As in the TUI, a folder typed in the path form that the Server refuses reopens
 * the form with the typed text and the reason under it, unless another creation opened meanwhile.
 */
export function useWorkbenchProjectCreation({
	acquisition,
	activateCreatedProject,
	createNewFolderProject,
	createProject,
	createWorkspaceAtDirectory,
	isCreatedProjectActive,
	onDirectoryRefusalShown,
	scope,
	typedRuntime,
}: UseWorkbenchProjectCreationOptions): WorkbenchProjectCreationView {
	const [pathFormOpen, setPathFormOpen] = React.useState(false);
	const [path, setPath] = React.useState('');
	const [pathTitle, setPathTitle] = React.useState<string>();
	const [refused, setRefused] = React.useState<{
		readonly path: string;
		readonly reason: WorkbenchDirectoryRefusal;
	} | null>(null);
	const workspaceTarget = React.useRef<WorkspaceTarget | null>(null);
	const latestSubmission = React.useRef<PathFormSubmission | null>(null);
	const createFromPath = useMemoizedFn((selectedPath: string): ActionExecution<unknown> => {
		const target = workspaceTarget.current;
		if (target === null) return createProject(selectedPath);
		const other = target.otherMachine;
		return other === undefined
			? createWorkspaceAtDirectory(target.projectId, selectedPath)
			: createWorkspaceAtDirectory(
					target.projectId,
					underHome(selectedPath, other.home),
					other.machine,
				);
	});
	const folderAcquisition = useProjectFolderAcquisition({
		acquisition,
		createProject: createFromPath,
	});
	const newFolder = useNewProjectFolder({
		activateCreatedProject,
		capability: acquisition?.newFolder,
		createProject: createNewFolderProject,
		isCreatedProjectActive,
		selectExisting: folderAcquisition.requestCreateProject,
	});
	const openPathForm = useMemoizedFn((initial?: string) => {
		setPath(initial ?? '');
		setRefused(null);
		setPathFormOpen(true);
	});
	const open = useMemoizedFn(({ folder }: WorkbenchProjectNewInput) => {
		if (pending) return;
		workspaceTarget.current = null;
		setPathTitle(undefined);
		if (folder === 'new') {
			newFolder.open();
		} else if (acquisition === undefined) {
			openPathForm();
		} else {
			folderAcquisition.requestCreateProject();
		}
	});
	const pending = folderAcquisition.selecting || newFolder.busy || pathFormOpen;
	const newFolderAvailable = acquisition?.newFolder !== undefined;

	React.useEffect(() => {
		const busy = { kind: 'disabled' } as const;
		const registration = typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'projects', title: workbenchMessages.actionCategoryProjects },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'project-new',
					mode: 'foreground',
				},
				getDiscoveryAvailability: () => (pending ? busy : { kind: 'enabled' }),
				getAvailability: (_context, input) => {
					// Only a host that cannot make a folder lacks New Project in a new folder.
					if (input.folder === 'new' && !newFolderAvailable) return { kind: 'hidden' };
					return pending ? busy : { kind: 'enabled' };
				},
				handler: {
					execute: (context, input) => {
						context.markCommitted();
						open(input);
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.newProject,
				input: workbenchProjectNewInput,
				title: workbenchMessages.projectNew,
			}),
		);
		return () => registration.dispose();
	}, [newFolderAvailable, open, pending, scope, typedRuntime]);

	const closePathForm = useMemoizedFn(() => setPathFormOpen(false));
	const reopenRefused = useMemoizedFn(
		(submission: PathFormSubmission, reason: WorkbenchDirectoryRefusal) => {
			if (latestSubmission.current !== submission) return;
			latestSubmission.current = null;
			if (pending) return;
			workspaceTarget.current = submission.target;
			setPathTitle(submission.title);
			setPath(submission.path);
			setRefused({ path: submission.path, reason });
			setPathFormOpen(true);
			onDirectoryRefusalShown();
		},
	);
	const submitPath = useMemoizedFn((submitted: string) => {
		const submission: PathFormSubmission = {
			path,
			target: workspaceTarget.current,
			title: pathTitle,
		};
		latestSubmission.current = submission;
		const creation = createFromPath(submitted);
		setPathFormOpen(false);
		void creation.completion.then((result) => {
			const reason = readWorkbenchDirectoryRefusal(result);
			if (reason !== null) reopenRefused(submission, reason);
		});
	});
	return {
		requestWorkspaceDirectory: useMemoizedFn((projectId, title, otherMachine) => {
			if (pending) return;
			workspaceTarget.current = { otherMachine, projectId };
			setPathTitle(title);
			// This computer's folder picker cannot show another machine's folders, so they are typed.
			if (otherMachine !== undefined) openPathForm(otherMachine.directory);
			else if (acquisition === undefined) openPathForm();
			else folderAcquisition.requestCreateProject();
		}),
		dismissFailure: useMemoizedFn(() => {
			folderAcquisition.dismissFailure();
			newFolder.close();
		}),
		failure:
			folderAcquisition.failure ??
			(newFolder.state.kind === 'failed' ? newFolder.state.code : null),
		newFolder,
		pathForm: pathFormOpen
			? {
					close: closePathForm,
					help: workspaceTarget.current?.otherMachine?.help,
					path,
					refusal: refused !== null && refused.path === path ? refused.reason : null,
					setPath,
					submit: submitPath,
					title: pathTitle,
				}
			: null,
	};
}
