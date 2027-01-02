import { useMemoizedFn } from '@orchbee/foundation/react';
import { workbenchMessages as messages, type MessageDescriptor } from '@orchbee/i18n';
import { useRef, useState } from 'react';

import { deriveProjectNameFromPath, type ProjectWorkspaceState } from '../../project-workspace';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAuthorityChange,
	WorkbenchAuthorityClosure,
	WorkbenchAuthorityCreation,
} from '../types/workbench-authority';
import type {
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeFiles,
	WorkbenchWorktreeFinding,
} from '../types/workbench-worktrees';

type Request =
	| WorkbenchAuthorityChange
	| WorkbenchAuthorityClosure
	| WorkbenchAuthorityCreation
	| WorkbenchWorktreeCommand
	| { readonly type: 'workspace-directory'; readonly projectId: string }
	| { readonly type: 'terminal-start'; readonly terminalContextId: string };

type Target =
	| {
			readonly kind: 'create';
			readonly projectId: string | null;
			readonly projectName?: string;
			readonly path?: string;
	  }
	| {
			readonly kind: 'alongside';
			readonly sourceWorkspaceId: string;
			readonly path?: string | undefined;
	  }
	| { readonly kind: 'close'; readonly workspaceId: string }
	| { readonly kind: 'close-project'; readonly projectId: string }
	| { readonly kind: 'workspace'; readonly workspaceId: string }
	| { readonly kind: 'project'; readonly projectId: string }
	| { readonly kind: 'terminal'; readonly terminalContextId: string };

interface Activity {
	readonly target: Target;
	readonly name: string;
	readonly label: MessageDescriptor;
}

export interface WorkbenchProgress extends Activity {
	readonly id: number;
	/** Immutable navigation at dispatch, before an optimistic close or early publication. */
	readonly before: ProjectWorkspaceState;
	/** The files of a Worktree written or deleted so far, while its command does either. */
	readonly files: WorkbenchWorktreeFiles | null;
	/** The folder that a Project made for it is named after, once the command found it. */
	readonly projectFolder: string | null;
	/** The repository whose Worktree that is, where the command has several. */
	readonly repository: string | null;
}

function activity(request: Request, before: ProjectWorkspaceState): Activity | null {
	if ('kind' in request) {
		// What no Workspace has shows in no row.
		if (request.kind === 'delete') return null;
		if (request.kind === 'remove' || request.kind === 'resume') {
			return request.workspaceId === undefined
				? null
				: {
						target: { kind: 'close', workspaceId: request.workspaceId },
						name: '',
						label: messages.worktreeRemoving,
					};
		}
		return {
			target: { kind: 'alongside', sourceWorkspaceId: request.workspaceId, path: request.path },
			name: request.kind === 'create' ? request.branch : deriveProjectNameFromPath(request.path),
			label:
				request.kind === 'create' && request.onDisk !== true
					? messages.worktreeCreating
					: messages.worktreeOpening,
		};
	}
	switch (request.type) {
		case 'project-created':
			return {
				target: {
					kind: 'create',
					projectId: null,
					projectName: request.projectName,
					path: request.path,
				},
				name: deriveProjectNameFromPath(request.path),
				label: messages.workspaceCreating,
			};
		case 'workspace-created':
		case 'workspace-created-at-path':
		case 'workspace-created-beside': {
			let path: string | undefined;
			let name: string | undefined;
			if (request.type === 'workspace-created-at-path') ({ name, path } = request);
			if (request.type === 'workspace-created') {
				path = before.workspaces.find((row) => row.directory?.id === request.directoryId)?.directory
					?.path;
			}
			return {
				target: {
					kind: 'create',
					projectId: request.projectId,
					...(path === undefined ? {} : { path }),
				},
				name: name ?? (path === undefined ? '' : deriveProjectNameFromPath(path)),
				label: messages.workspaceCreating,
			};
		}
		case 'workspace-close':
		case 'workspace-close-if-idle':
			return {
				target: { kind: 'close', workspaceId: request.workspaceId },
				name: '',
				label: messages.workspaceClosing,
			};
		case 'project-workspaces-close':
			return {
				target: { kind: 'close-project', projectId: request.projectId },
				name: '',
				label: messages.workspaceClosing,
			};
		case 'workspace-directory':
			return {
				target: { kind: 'project', projectId: request.projectId },
				name: '',
				label: messages.workspaceCreating,
			};
		case 'project-dissolved':
		case 'project-renamed':
			return {
				target: { kind: 'project', projectId: request.projectId },
				name: '',
				label: messages.projectUpdating,
			};
		case 'workspace-project-created':
		case 'workspace-project-set':
		case 'workspace-updated':
			return {
				target: { kind: 'workspace', workspaceId: request.workspaceId },
				name: '',
				label: messages.workspaceUpdating,
			};
		case 'machine-set':
			return {
				target:
					request.level.kind === 'workspace'
						? { kind: 'workspace', workspaceId: request.level.workspaceId }
						: { kind: 'terminal', terminalContextId: request.level.terminalContextId },
				name: '',
				label: messages.workspaceUpdating,
			};
		case 'terminal-start':
			return {
				target: { kind: 'terminal', terminalContextId: request.terminalContextId },
				name: '',
				label: messages.terminalStarting,
			};
		default:
			// Tab closes, direct manipulation and layout changes already respond locally.
			return null;
	}
}

/** Track the actual request, outside any picker or confirmation. Each completion retires only itself. */
export function useWorkbenchProgress(runtime: WorkbenchProjectWorkspaceRuntime): {
	readonly progress: readonly WorkbenchProgress[];
	readonly track: <Result>(
		request: Request,
		run: (onFinding: (finding: WorkbenchWorktreeFinding) => void) => Promise<Result>,
	) => Promise<Result>;
} {
	const [progress, setProgress] = useState<readonly WorkbenchProgress[]>([]);
	const sequence = useRef(0);
	const track = useMemoizedFn(
		async <Result>(
			request: Request,
			run: (onFinding: (finding: WorkbenchWorktreeFinding) => void) => Promise<Result>,
		): Promise<Result> => {
			const before = runtime.getSnapshot();
			const item = activity(request, before);
			if (item === null) return run(() => undefined);
			const id = ++sequence.current;
			setProgress((rows) => [
				...rows,
				{ ...item, before, files: null, id, projectFolder: null, repository: null },
			]);
			try {
				return await run((finding) => {
					setProgress((rows) => rows.map((row) => (row.id === id ? { ...row, ...finding } : row)));
				});
			} finally {
				setProgress((rows) => rows.filter((row) => row.id !== id));
			}
		},
	);
	return { progress, track };
}
