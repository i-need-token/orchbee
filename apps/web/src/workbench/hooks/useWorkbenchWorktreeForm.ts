import { useMemoizedFn } from '@orchbee/foundation/react';

import {
	readWorkbenchWorktreeRepositories,
	writeWorkbenchWorktreeRepositories,
	type WorkbenchLayoutStorage,
	type WorkbenchWorktreeRepositorySet,
} from '../../workbench-layout-storage';
import { usedTogetherLast } from '../model/workbench-branch-form';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchRepository,
	WorkbenchRepositorySurvey,
} from '../types/workbench-repositories';
import type {
	WorkbenchWorktreeFormAnswer,
	WorkbenchWorktreeFormRequest,
} from '../types/workbench-worktree-form';
import type { WorkbenchWorktrees } from '../types/workbench-worktrees';
import { useWorkbenchDialogRequest } from './useWorkbenchDialogRequest';

/** How long the form waits for Git before it opens without the repositories and fills them in. */
const REPOSITORIES_WAIT_MILLISECONDS = 300;

/** What the form knows of the repositories in reach. */
type FormRepositories =
	| { readonly kind: 'failed'; readonly reason: 'not-repository' | 'unavailable' }
	| { readonly kind: 'found'; readonly survey: WorkbenchRepositorySurvey }
	| { readonly kind: 'reading' };

/** What the New Branch form shows once it opens. */
interface Shown extends Omit<Parameters<WorkbenchWorktreeFormRequest>[0], 'known' | 'read'> {
	/** Repositories out of reach that the person used last with one of these. */
	readonly recalled: readonly WorkbenchRepository[];
	/** The repositories used together before, the latest first. */
	readonly remembered: readonly WorkbenchWorktreeRepositorySet[];
	readonly repositories: FormRepositories;
}

/** What the New Branch form shows while it is open. */
export interface WorkbenchWorktreeFormModel extends Shown {
	readonly finalFocus: () => HTMLElement | null;
	/** Changes with each request, so a new form starts from its own prefill. */
	readonly key: number;
	/** Cancel, Escape, the close button and the backdrop: nothing is created. */
	readonly onCancel: () => void;
	/** `together` are the repositories to start with next time; none where there was no choice. */
	readonly onSubmit: (
		answer: WorkbenchWorktreeFormAnswer,
		together: WorkbenchWorktreeRepositorySet,
	) => void;
	/** The repositories in a folder; null where the Session cannot say. */
	readonly repositoriesIn: (directory: string) => Promise<WorkbenchRepositorySurvey | null>;
}

interface UseWorkbenchWorktreeFormOptions {
	/** The form now says why the Session refused the branch, so the status line need not. */
	readonly onRefusalShown: () => void;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly storage: WorkbenchLayoutStorage | undefined;
	/** Absent where the authority cannot reach Git, whose commands nobody then has. */
	readonly worktrees: WorkbenchWorktrees | undefined;
}

/**
 * The New Branch form, which settles with what it submitted. It opens with the repositories known
 * already, or a moment later with those that Git reports, and fills in what Git reports after that.
 */
export function useWorkbenchWorktreeForm({
	onRefusalShown,
	projectWorkspaceRuntime,
	storage,
	worktrees,
}: UseWorkbenchWorktreeFormOptions): {
	readonly form: WorkbenchWorktreeFormModel | undefined;
	readonly request: WorkbenchWorktreeFormRequest;
} {
	const { dialog, request: openDialog } = useWorkbenchDialogRequest<
		Shown,
		WorkbenchWorktreeFormAnswer
	>(projectWorkspaceRuntime);
	const repositoriesIn = useMemoizedFn(
		async (directory: string) => (await worktrees?.repositoriesIn(directory)) ?? null,
	);
	/** Finds again what was used last with the repositories in reach and is no longer among them. */
	const recall = async (
		{ repositories, together }: WorkbenchRepositorySurvey,
		remembered: readonly WorkbenchWorktreeRepositorySet[],
	): Promise<readonly WorkbenchRepository[]> => {
		const known = new Set(repositories.map(({ commonDirectory }) => commonDirectory));
		const missing = (together ? (usedTogetherLast(repositories, remembered) ?? []) : []).filter(
			({ commonDirectory }) => !known.has(commonDirectory),
		);
		const found = await Promise.all(
			missing.map(async ({ commonDirectory, root }) => {
				const there = await repositoriesIn(root);
				return (there?.repositories ?? []).filter(
					(repository) => repository.commonDirectory === commonDirectory,
				);
			}),
		);
		return found.flat().map((repository) => ({ ...repository, stoodIn: false }));
	};
	const request = useMemoizedFn<
		void,
		Parameters<WorkbenchWorktreeFormRequest>,
		ReturnType<WorkbenchWorktreeFormRequest>
	>(({ known, read, ...prefill }, signal) => {
		if (prefill.refusal !== undefined) onRefusalShown();
		const remembered = readWorkbenchWorktreeRepositories(storage);
		return openDialog(signal, (show) => {
			let recalled: readonly WorkbenchRepository[] = [];
			let repositories: FormRepositories =
				known === null ? { kind: 'reading' } : { kind: 'found', survey: known };
			const update = (): void => show({ ...prefill, recalled, remembered, repositories });
			const late = setTimeout(update, known === null ? REPOSITORIES_WAIT_MILLISECONDS : 0);
			void read
				.catch(() => ({ kind: 'failed', reason: 'unavailable' }) as const)
				.then(async (result) => {
					clearTimeout(late);
					if (result.kind === 'discovered') {
						repositories = { kind: 'found', survey: result.discovery.survey };
					} else if (known === null || result.reason === 'not-repository') {
						repositories = { kind: 'failed', reason: result.reason };
					}
					update();
					if (repositories.kind !== 'found') return;
					recalled = await recall(repositories.survey, remembered);
					if (recalled.length > 0) update();
				});
		});
	});

	return {
		form:
			dialog === null
				? undefined
				: {
						...dialog.content,
						finalFocus: dialog.finalFocus,
						key: dialog.key,
						onCancel: () => dialog.settle(null),
						onSubmit: (answer, together) => {
							if (together.length > 0) writeWorkbenchWorktreeRepositories(storage, together);
							dialog.settle(answer);
						},
						repositoriesIn,
					},
		request,
	};
}
