import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileSaveDecision, FileSaveQuestionProps } from '../../file-overlay';
import type {
	DesktopHeldEdits,
	DesktopLeaving,
	DesktopQuitGuard,
	FileResource,
} from '../../file-session';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchUnsavedFile } from './listUnsavedFiles';
import { serialAsks } from './serialAsks';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchEditsElsewhere, WorkbenchFileElsewhere } from './WorkbenchEditsElsewhere';
import type { WorkbenchFileOperations } from './WorkbenchFileOperations';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';

interface UseWorkbenchSaveQuestionOptions {
	/** Where the edits of the machines the window does not show wait; absent outside Desktop. */
	readonly edits: DesktopHeldEdits | undefined;
	/** The files with such edits; null outside Desktop. */
	readonly elsewhere: Pick<WorkbenchEditsElsewhere, 'files' | 'showAgain'> | null;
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
	 * Asks about the unsaved text of a file of the Workspace before an editor that shows none of it takes
	 * its place, saves the text or lets it go, and answers whether none is left; true at once without any.
	 */
	readonly leaveText: (workspaceId: string, resource: FileResource) => Promise<boolean>;
	/**
	 * Asks about the Workspaces' running file operations and unsaved files, and answers whether the
	 * Workspaces may close.
	 */
	readonly leaveWorkspaces: WorkbenchLeaveWorkspaces;
	/** What the question about unsaved files shows. */
	readonly question: FileSaveQuestionProps;
}

const CLOSED: Omit<FileSaveQuestionProps, 'onDecide'> = { files: [], open: false };
const NO_FILES: readonly WorkbenchFileElsewhere[] = [];

/**
 * Asks about unsaved files before what would lose them, as VS Code asks before it closes a window or
 * quits with hot exit off: one question names every such file, each once. Save All saves them all, and
 * what asked goes ahead only once every one is saved; a failure says why on its card, as a save does.
 * Don't Save lets it go ahead without the edits, and Cancel stops it. Each file operation that runs is
 * asked about before them, as VS Code asks while a bulk edit runs. Desktop asks about every Workspace's
 * before a quit, a close of the window that would end the page, and what leaves the Session the window
 * shows; closing a Workspace asks about its own. What leaves more than a machine's Session asks about
 * the edits that wait for the other machines too, which Save All leaves where they are and so keeps the
 * window. Once a save fails because the connection to the machine was lost, the question asks again
 * about the files it left unsaved, as a card that says so may be covered.
 */
export function useWorkbenchSaveQuestion({
	edits,
	elsewhere,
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
	/** What the question says about the files that wait for another machine. */
	const notesOf = (waiting: readonly WorkbenchFileElsewhere[]): readonly string[] => {
		const removed = waiting.filter(({ machine }) => machine.kind === 'removed');
		const notes: string[] = [];
		if (removed.length < waiting.length) {
			notes.push(intl.formatMessage(fileOverlayMessages.saveQuestionElsewhere));
		}
		if (removed.length > 0) {
			notes.push(intl.formatMessage(fileOverlayMessages.saveQuestionRemovedMachine));
		}
		return notes;
	};
	/** A file that waits for another machine, as the question names it. */
	const namedElsewhere = ({ id, machine, name }: WorkbenchFileElsewhere) => ({
		id,
		name:
			machine.kind === 'saved'
				? intl.formatMessage(fileOverlayMessages.saveQuestionFileElsewhere, {
						machine: machine.name,
						name,
					})
				: name,
	});
	/** VS Code's question about files, the `waiting` ones of which cannot be saved here. */
	const askAboutFiles = async (
		unsaved: readonly WorkbenchUnsavedFile[],
		waiting: readonly WorkbenchFileElsewhere[],
	): Promise<boolean> => {
		let files = unsaved;
		let notes = notesOf(waiting);
		while (files.length + waiting.length > 0) {
			if (gone.current) return false;
			const decision = await decisionAbout({
				files: [...files.map(({ id, name }) => ({ id, name })), ...waiting.map(namedElsewhere)],
				notes,
				savable: files.length > 0,
			});
			if (decision === 'cancel') return false;
			if (decision === 'discard') {
				// What was let go stays unsaved until its page or Workspace goes, which then leaves none of it.
				for (const { target } of files) target.document.letGo();
				if (waiting.length > 0) edits?.letGoElsewhere();
				return true;
			}
			const saved = await Promise.all(files.map(({ target }) => saves.save(target, {})));
			const failed = files.filter((_file, index) => saved[index] !== true);
			if (failed.length === 0) {
				if (waiting.length === 0) return true;
				// Their cards say how to bring them back, which the window stays for.
				elsewhere?.showAgain();
				return false;
			}
			if (!failed.every(({ target }) => saves.isUnreachable(target))) return false;
			files = failed;
			notes = [
				intl.formatMessage(fileOverlayMessages.saveQuestionUnreachable),
				...notesOf(waiting),
			];
		}
		return true;
	};
	const ask = useMemoizedFn(
		async (workspaceIds: ReadonlySet<string> | null, leaving: DesktopLeaving): Promise<boolean> => {
			// First, as the files let go by their question would stay let go after a Cancel here.
			if (!(await askAboutOperations(workspaceIds))) return false;
			return askAboutFiles(
				unsavedFiles().filter(({ target }) => workspaceIds?.has(target.workspaceId) !== false),
				leaving === 'window' ? (elsewhere?.files() ?? NO_FILES) : NO_FILES,
			);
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
			quit.setUnsaved(
				unsavedTabs().length > 0 ||
					operations.running(null).length > 0 ||
					(edits?.elsewhere().length ?? 0) > 0,
			);
		report();
		const unsubscribes = [
			subscribeTabs(report),
			operations.subscribeRunning(report),
			edits?.subscribe(report),
		];
		const asking = new Map<DesktopLeaving, Promise<boolean>>();
		const withdraw = quit.answer((leaving) => {
			let answer = asking.get(leaving);
			if (answer === undefined) {
				answer = inTurn(() => ask(null, leaving)).finally(() => asking.delete(leaving));
				asking.set(leaving, answer);
			}
			return answer;
		});
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe?.();
			withdraw();
			quit.setUnsaved(false);
		};
	}, [ask, edits, inTurn, operations, quit, subscribeTabs, unsavedTabs]);
	const leaveWorkspaces = useMemoizedFn((workspaceIds: readonly string[]) =>
		inTurn(() => ask(new Set(workspaceIds), 'machine')),
	);
	const leaveText = useMemoizedFn((workspaceId: string, { key }: FileResource) =>
		inTurn(async () => {
			const file = unsavedFiles().find(
				({ target }) =>
					target.workspaceId === workspaceId &&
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
	return { leaveText, leaveWorkspaces, question };
}
