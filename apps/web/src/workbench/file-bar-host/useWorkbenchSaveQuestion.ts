import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	splitFileTabPath,
	type FileOverlayStore,
	type FileSaveDecision,
	type FileSaveQuestionProps,
	type FileTabContents,
} from '../../file-overlay';
import type { DesktopQuitGuard } from '../../file-session';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { fileSaveTargetOf, type WorkbenchFileSaveTarget } from './fileSaveTargetOf';
import { serialAsks } from './serialAsks';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';

interface UseWorkbenchSaveQuestionOptions {
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** Desktop's quit; absent outside Desktop. */
	readonly quit: DesktopQuitGuard | undefined;
	readonly saves: WorkbenchFileSaves;
	readonly subscribeTabs: WorkbenchFileOverlayView['subscribeTabs'];
	readonly unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'];
}

interface WorkbenchSaveQuestionView {
	/** Asks about the Workspaces' unsaved files, and answers whether the Workspaces may close. */
	readonly leaveWorkspaces: WorkbenchLeaveWorkspaces;
	/** What the question shows. */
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
 * Don't Save lets it go ahead without the edits, and Cancel stops it. Desktop asks about every
 * Workspace's files before a quit, a close of the window that would end the page, and what leaves the
 * Session the window shows; closing a Workspace asks about its own.
 */
export function useWorkbenchSaveQuestion({
	contentsOf,
	quit,
	saves,
	subscribeTabs,
	unsavedTabs,
}: UseWorkbenchSaveQuestionOptions): WorkbenchSaveQuestionView {
	const [shown, setShown] = React.useState(CLOSED);
	const decide = React.useRef<((decision: FileSaveDecision) => void) | null>(null);
	const gone = React.useRef(false);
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
		const files = new Map<string, UnsavedFile>();
		for (const { store, tab, workspaceId } of unsavedTabs()) {
			if (workspaceIds?.has(workspaceId) === false) continue;
			const contents = contentsOf(workspaceId, store);
			const target = contents === null ? null : fileSaveTargetOf(contents, tab, workspaceId);
			if (target === null) continue;
			const id = `${workspaceId}:${target.resource.key}`;
			if (files.has(id)) continue;
			files.set(id, { id, name: splitFileTabPath(target.resource.path).name, target });
		}
		return [...files.values()];
	};
	const ask = useMemoizedFn(async (workspaceIds: ReadonlySet<string> | null): Promise<boolean> => {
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
			decide.current?.('cancel');
			decide.current = null;
		};
	}, []);
	React.useEffect(() => {
		if (quit === undefined) return undefined;
		const report = (): void => quit.setUnsaved(unsavedTabs().length > 0);
		report();
		const unsubscribe = subscribeTabs(report);
		let asking: Promise<boolean> | null = null;
		const withdraw = quit.answer(() => {
			asking ??= inTurn(() => ask(null)).finally(() => {
				asking = null;
			});
			return asking;
		});
		return () => {
			unsubscribe();
			withdraw();
			quit.setUnsaved(false);
		};
	}, [ask, inTurn, quit, subscribeTabs, unsavedTabs]);
	const leaveWorkspaces = useMemoizedFn((workspaceIds: readonly string[]) =>
		inTurn(() => ask(new Set(workspaceIds))),
	);
	const question = React.useMemo(() => ({ ...shown, onDecide }), [onDecide, shown]);
	return { leaveWorkspaces, question };
}
