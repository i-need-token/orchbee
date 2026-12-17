import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileExplorerMessages,
	fileOverlayMessages,
	useOrchbeeIntl,
	webPageMessages,
} from '@orchbee/i18n';
import * as React from 'react';

import type { FileSaveDecision, FileSaveQuestionProps } from '../../file-overlay';
import type { DesktopLeaveQuestion, DesktopQuitGuard, FileResource } from '../../file-session';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchUnsavedFile } from './listUnsavedFiles';
import { serialAsks } from './serialAsks';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchFileOperations } from './WorkbenchFileOperations';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';

interface UseWorkbenchSaveQuestionOptions {
	/** How the question names the web pages that ask before they are left. */
	readonly nameWebPages: (contentIds: readonly string[]) => string;
	/** The file operations that run. */
	readonly operations: Pick<WorkbenchFileOperations, 'running' | 'subscribeRunning'>;
	/** Asks about a file operation that runs. */
	readonly questions: Pick<WorkbenchQuestions, 'ask'>;
	/** Desktop's quit; absent outside Desktop. */
	readonly quit: DesktopQuitGuard | undefined;
	readonly saves: WorkbenchFileSaves;
	readonly subscribeTabs: WorkbenchFileOverlayView['subscribeTabs'];
	/** The window's unsaved files. */
	readonly unsavedFiles: () => readonly WorkbenchUnsavedFile[];
	readonly unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'];
}

interface WorkbenchSaveQuestionView {
	/**
	 * Asks about the unsaved text of a file of the Workspace on a machine, named as its tabs name it,
	 * before an editor that shows none of it takes its place, saves the text or lets it go, and answers
	 * whether none is left; true at once without any.
	 */
	readonly leaveText: (
		workspaceId: string,
		machine: string | undefined,
		resource: FileResource,
	) => Promise<boolean>;
	/**
	 * Asks whether to leave the web pages `contentIds` that ask before they are left, which a close or
	 * a move would unload, and answers whether the person leaves them.
	 */
	readonly leavePages: (contentIds: readonly string[], signal: AbortSignal) => Promise<boolean>;
	/**
	 * Asks about the Workspaces' running file operations and unsaved files, and answers whether the
	 * Workspaces may close.
	 */
	readonly leaveWorkspaces: WorkbenchLeaveWorkspaces;
	/** What the question about unsaved files shows. */
	readonly question: FileSaveQuestionProps;
}

const CLOSED: Omit<FileSaveQuestionProps, 'onDecide'> = { files: [], open: false };
/** A question about unsaved work alone, as before a Workspace closes. */
const WORK: DesktopLeaveQuestion = { pages: [], work: true };

/**
 * Asks about unsaved files before what would lose them, as VS Code asks before it closes a window or
 * quits with hot exit off: one question names every such file, each once. Save All saves them all, and
 * what asked goes ahead only once every one is saved; a failure says why on its card, as a save does.
 * Don't Save lets it go ahead without the edits, and Cancel stops it. Each file operation that runs is
 * asked about before them, as VS Code asks while a bulk edit runs. Desktop asks about every Workspace's
 * before a quit and a close of the window that would end the page; closing a Workspace asks about its
 * own. Once a save fails because the connection to the machine was lost, the question asks again
 * about the files it left unsaved, as a card that says so may be covered. Desktop's question also
 * names the web pages that ask before they are left, as Chrome asks before it quits: beside the files,
 * whose every answer but Cancel leaves them, or, with no file unsaved, in a question of their own,
 * which is also Chrome's question before a close or a move unloads such a page.
 */
export function useWorkbenchSaveQuestion({
	nameWebPages,
	operations,
	questions,
	quit,
	saves,
	subscribeTabs,
	unsavedFiles,
	unsavedTabs,
}: UseWorkbenchSaveQuestionOptions): WorkbenchSaveQuestionView {
	const intl = useOrchbeeIntl();
	const [shown, setShown] = React.useState(CLOSED);
	const decide = React.useRef<((decision: FileSaveDecision) => void) | null>(null);
	const gone = React.useRef(false);
	/** Cancels the question about an operation that shows. */
	const cancelAsked = React.useRef<(() => void) | null>(null);
	const [inTurn] = React.useState(serialAsks);
	const onDecide = useMemoizedFn((decision: FileSaveDecision) => {
		const resolve = decide.current;
		if (resolve === null) return;
		decide.current = null;
		setShown((question) => ({ ...question, open: false }));
		resolve(decision);
	});
	/** What the person decides about the question's files. */
	const decisionAbout = (
		question: Omit<FileSaveQuestionProps, 'finalFocus' | 'onDecide' | 'open'>,
	): Promise<FileSaveDecision> =>
		new Promise<FileSaveDecision>((resolve) => {
			decide.current = resolve;
			setShown({ ...question, open: true });
		});
	/** VS Code's question about each operation that runs, and whether every one may end. */
	const askAboutOperations = async (workspaceIds: ReadonlySet<string> | null): Promise<boolean> => {
		for (const operation of operations.running(workspaceIds)) {
			// One that ended while another was asked about is not lost.
			if (!operations.running(workspaceIds).includes(operation)) continue;
			if (gone.current) return false;
			const asked = new AbortController();
			cancelAsked.current = () => asked.abort();
			const answer = await questions.ask(
				{
					answers: [intl.formatMessage(fileExplorerMessages.leaveConfirm)],
					cancel: intl.formatMessage(fileExplorerMessages.questionCancel),
					detail: intl.formatMessage(fileExplorerMessages.leaveInProgress, {
						label: operation.label,
					}),
					message: intl.formatMessage(fileExplorerMessages.leaveQuestion),
				},
				asked.signal,
			);
			cancelAsked.current = null;
			if (answer === null) return false;
		}
		return true;
	};
	/** What the question says of the web pages that ask before they are left; null without any. */
	const pagesLine = (pages: readonly string[]): string | null =>
		pages.length === 0
			? null
			: intl.formatMessage(webPageMessages.leaveDescription, {
					count: pages.length,
					pages: nameWebPages(pages),
				});
	/** Chrome's question about the pages that ask before they are left, where no file is unsaved. */
	const askAboutPages = async (
		count: number,
		line: string,
		signal?: AbortSignal,
	): Promise<boolean> => {
		if (gone.current || signal?.aborted === true) return false;
		const asked = new AbortController();
		const withdraw = (): void => asked.abort();
		cancelAsked.current = withdraw;
		signal?.addEventListener('abort', withdraw, { once: true });
		const answer = await questions.ask(
			{
				answers: [intl.formatMessage(webPageMessages.leaveConfirm)],
				cancel: intl.formatMessage(fileExplorerMessages.questionCancel),
				detail: line,
				message: intl.formatMessage(webPageMessages.leaveTitle, { count }),
			},
			asked.signal,
		);
		signal?.removeEventListener('abort', withdraw);
		cancelAsked.current = null;
		return answer !== null;
	};
	/** VS Code's question about files, which also says what `pages` says of the pages that ask. */
	const askAboutFiles = async (
		unsaved: readonly WorkbenchUnsavedFile[],
		pages: string | null,
	): Promise<boolean> => {
		const leaving = pages === null ? [] : [pages];
		let files = unsaved;
		let notes: readonly string[] = leaving;
		while (files.length > 0) {
			if (gone.current) return false;
			const decision = await decisionAbout({
				files: files.map(({ id, name }) => ({ id, name })),
				notes,
			});
			if (decision === 'cancel') return false;
			if (decision === 'discard') {
				// What was let go stays unsaved until its page or Workspace goes, which then leaves none of it.
				for (const { target } of files) target.document.letGo();
				return true;
			}
			const saved = await Promise.all(files.map(({ target }) => saves.save(target, {})));
			const failed = files.filter((_file, index) => saved[index] !== true);
			if (failed.length === 0) return true;
			if (!failed.every(({ target }) => saves.isUnreachable(target))) return false;
			files = failed;
			notes = [intl.formatMessage(fileOverlayMessages.saveQuestionUnreachable), ...leaving];
		}
		return true;
	};
	const ask = useMemoizedFn(
		async (
			workspaceIds: ReadonlySet<string> | null,
			{ pages, work }: DesktopLeaveQuestion = WORK,
		): Promise<boolean> => {
			// First, as the files let go by their question would stay let go after a Cancel here.
			if (work && !(await askAboutOperations(workspaceIds))) return false;
			const files = work
				? unsavedFiles().filter(({ target }) => workspaceIds?.has(target.workspaceId) !== false)
				: [];
			const line = pagesLine(pages);
			if (files.length > 0) return askAboutFiles(files, line);
			return line === null || askAboutPages(pages.length, line);
		},
	);
	React.useEffect(() => {
		gone.current = false;
		return () => {
			gone.current = true;
			// Nobody answered a question still open, so what asked stops and the edits stay.
			cancelAsked.current?.();
			decide.current?.('cancel');
			decide.current = null;
		};
	}, []);
	React.useEffect(() => {
		if (quit === undefined) return undefined;
		const report = (): void =>
			quit.setUnsaved(unsavedTabs().length > 0 || operations.running(null).length > 0);
		report();
		const unsubscribes = [subscribeTabs(report), operations.subscribeRunning(report)];
		let asking: Promise<boolean> | null = null;
		const withdraw = quit.answer((question) => {
			asking ??= inTurn(() => ask(null, question)).finally(() => {
				asking = null;
			});
			return asking;
		});
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe();
			withdraw();
			quit.setUnsaved(false);
		};
	}, [ask, inTurn, operations, quit, subscribeTabs, unsavedTabs]);
	const leaveWorkspaces = useMemoizedFn((workspaceIds: readonly string[]) =>
		inTurn(() => ask(new Set(workspaceIds))),
	);
	const leavePages = useMemoizedFn((contentIds: readonly string[], signal: AbortSignal) =>
		inTurn(async () => {
			const line = pagesLine(contentIds);
			return line === null || askAboutPages(contentIds.length, line, signal);
		}),
	);
	const leaveText = useMemoizedFn(
		(workspaceId: string, machine: string | undefined, { key }: FileResource) =>
			inTurn(async () => {
				const file = unsavedFiles().find(
					({ target }) =>
						target.workspaceId === workspaceId &&
						target.machine === machine &&
						target.resource.key === key &&
						target.searchFile === undefined &&
						target.untitled === undefined,
				);
				if (file === undefined) return true;
				if (gone.current) return false;
				const { id, name, target } = file;
				switch (await decisionAbout({ files: [{ id, name }] })) {
					case 'cancel':
						return false;
					case 'discard':
						return saves.revert(target);
					case 'save':
						return saves.save(target, {});
				}
			}),
	);
	const question = React.useMemo(() => ({ ...shown, onDecide }), [onDecide, shown]);
	return { leavePages, leaveText, leaveWorkspaces, question };
}
