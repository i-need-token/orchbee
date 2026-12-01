import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	fileTabSaveName,
	type FileOverlayStore,
	type FileSaveDecision,
	type FileSaveQuestionProps,
	type FileTabContents,
} from '../../file-overlay';
import type { DesktopQuitGuard } from '../../file-session';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { fileSaveTargetOf, type WorkbenchFileSaveTarget } from './file-save-targets';
import { serialAsks } from './serialAsks';
import type { WorkbenchFileOperations } from './WorkbenchFileOperations';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';

interface UseWorkbenchSaveQuestionOptions {
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** The file operations that run. */
	readonly operations: Pick<WorkbenchFileOperations, 'running' | 'subscribeRunning'>;
	/** Asks about a file operation that runs. */
	readonly questions: Pick<WorkbenchQuestions, 'ask'>;
	/** Desktop's quit; absent outside Desktop. */
	readonly quit: DesktopQuitGuard | undefined;
	readonly saves: WorkbenchFileSaves;
	readonly subscribeTabs: WorkbenchFileOverlayView['subscribeTabs'];
	readonly unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'];
}

interface WorkbenchSaveQuestionView {
	/**
	 * Asks about the Workspaces' running file operations and unsaved files, and answers whether the
	 * Workspaces may close.
	 */
	readonly leaveWorkspaces: WorkbenchLeaveWorkspaces;
	/** What the question about unsaved files shows. */
	readonly question: FileSaveQuestionProps;
}

/** A file the question names, and where its edits are saved. */
interface UnsavedFile {
	readonly id: string;
	readonly name: string;
	readonly target: WorkbenchFileSaveTarget;
}

const CLOSED: Pick<FileSaveQuestionProps, 'files' | 'open'> = { files: [], open: false };

/**
 * Asks about unsaved files before what would lose them, as VS Code asks before it closes a window or
 * quits with hot exit off: one question names every such file, each once. Save All saves them all, and
 * what asked goes ahead only once every one is saved; a failure says why on its card, as a save does.
 * Don't Save lets it go ahead without the edits, and Cancel stops it. Each file operation that runs is
 * asked about before them, as VS Code asks while a bulk edit runs. Desktop asks about every Workspace's
 * before a quit, a close of the window that would end the page, and what leaves the Session the window
 * shows; closing a Workspace asks about its own.
 */
export function useWorkbenchSaveQuestion({
	contentsOf,
	operations,
	questions,
	quit,
	saves,
	subscribeTabs,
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
	/** Every Workspace's unsaved files, or those of the Workspaces named. */
	const unsavedFiles = (workspaceIds: ReadonlySet<string> | null): readonly UnsavedFile[] => {
		// A file's own tab and the diffs of it ask about the one text they share once.
		const files = new Map<WorkbenchFileSaveTarget['document'], UnsavedFile>();
		for (const { store, tab, workspaceId } of unsavedTabs()) {
			if (workspaceIds?.has(workspaceId) === false) continue;
			const contents = contentsOf(workspaceId, store);
			const target = contents === null ? null : fileSaveTargetOf(contents, tab, workspaceId);
			if (target === null || files.has(target.document)) continue;
			const id = `${workspaceId}:${tab.id}`;
			files.set(target.document, { id, name: fileTabSaveName(tab.input, intl), target });
		}
		return [...files.values()];
	};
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
	const ask = useMemoizedFn(async (workspaceIds: ReadonlySet<string> | null): Promise<boolean> => {
		// First, as the files let go by their question would stay let go after a Cancel here.
		if (!(await askAboutOperations(workspaceIds))) return false;
		const files = unsavedFiles(workspaceIds);
		if (files.length === 0) return true;
		if (gone.current) return false;
		const decision = await new Promise<FileSaveDecision>((resolve) => {
			decide.current = resolve;
			setShown({ files: files.map(({ id, name }) => ({ id, name })), open: true });
		});
		if (decision === 'cancel') return false;
		if (decision === 'discard') {
			// What was let go stays unsaved until its page or Workspace goes, which then leaves none of it.
			for (const { target } of files) target.document.letGo();
			return true;
		}
		const saved = await Promise.all(files.map(({ target }) => saves.save(target, {})));
		return saved.every(Boolean);
	});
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
		const unsubscribe = subscribeTabs(report);
		const unsubscribeRunning = operations.subscribeRunning(report);
		let asking: Promise<boolean> | null = null;
		const withdraw = quit.answer(() => {
			asking ??= inTurn(() => ask(null)).finally(() => {
				asking = null;
			});
			return asking;
		});
		return () => {
			unsubscribe();
			unsubscribeRunning();
			withdraw();
			quit.setUnsaved(false);
		};
	}, [ask, inTurn, operations, quit, subscribeTabs, unsavedTabs]);
	const leaveWorkspaces = useMemoizedFn((workspaceIds: readonly string[]) =>
		inTurn(() => ask(new Set(workspaceIds))),
	);
	const question = React.useMemo(() => ({ ...shown, onDecide }), [onDecide, shown]);
	return { leaveWorkspaces, question };
}
