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
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { fileSaveTargetOf, type WorkbenchFileSaveTarget } from './fileSaveTargetOf';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';

interface UseWorkbenchQuitQuestionOptions {
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** Desktop's quit; absent outside Desktop. */
	readonly quit: DesktopQuitGuard | undefined;
	readonly saves: WorkbenchFileSaves;
	readonly subscribeTabs: WorkbenchFileOverlayView['subscribeTabs'];
	readonly unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'];
}

/** A file the question names, and where its edits are saved. */
interface QuitFile {
	readonly id: string;
	readonly name: string;
	readonly target: WorkbenchFileSaveTarget;
}

const CLOSED: Pick<FileSaveQuestionProps, 'files' | 'open'> = { files: [], open: false };

/**
 * Answers Desktop's question about a quit, and about a close of the window that would end the page,
 * as VS Code asks before it quits with hot exit off: while any Workspace's tabs hold unsaved edits,
 * Desktop asks, and one question names every such file, each once. Save All saves them all, and the
 * quit goes ahead only once every one is saved; a failure says why on its card, as a save does. Don't
 * Save lets the quit go ahead without the edits, and Cancel keeps Desktop running. What leaves the
 * Session the window shows asks the same. Returns what the question shows.
 */
export function useWorkbenchQuitQuestion({
	contentsOf,
	quit,
	saves,
	subscribeTabs,
	unsavedTabs,
}: UseWorkbenchQuitQuestionOptions): FileSaveQuestionProps {
	const [shown, setShown] = React.useState(CLOSED);
	const decide = React.useRef<((decision: FileSaveDecision) => void) | null>(null);
	const onDecide = useMemoizedFn((decision: FileSaveDecision) => {
		const resolve = decide.current;
		if (resolve === null) return;
		decide.current = null;
		setShown((question) => ({ ...question, open: false }));
		resolve(decision);
	});
	React.useEffect(() => {
		if (quit === undefined) return undefined;
		const unsavedFiles = (): readonly QuitFile[] => {
			const files = new Map<string, QuitFile>();
			for (const { store, tab, workspaceId } of unsavedTabs()) {
				const contents = contentsOf(workspaceId, store);
				const target = contents === null ? null : fileSaveTargetOf(contents, tab, workspaceId);
				if (target === null) continue;
				const id = `${workspaceId}:${target.resource.key}`;
				if (files.has(id)) continue;
				files.set(id, { id, name: splitFileTabPath(target.resource.path).name, target });
			}
			return [...files.values()];
		};
		const ask = async (): Promise<boolean> => {
			const files = unsavedFiles();
			if (files.length === 0) return true;
			const decision = await new Promise<FileSaveDecision>((resolve) => {
				decide.current = resolve;
				setShown({ files: files.map(({ id, name }) => ({ id, name })), open: true });
			});
			if (decision === 'cancel') return false;
			if (decision === 'discard') {
				// What was let go stays unsaved until the page goes, which then leaves none of it behind.
				for (const { target } of files) target.document.letGo();
				return true;
			}
			const saved = await Promise.all(files.map(({ target }) => saves.save(target, {})));
			return saved.every(Boolean);
		};
		const report = (): void => quit.setUnsaved(unsavedTabs().length > 0);
		report();
		const unsubscribe = subscribeTabs(report);
		let asking: Promise<boolean> | null = null;
		const withdraw = quit.answer(() => {
			asking ??= ask().finally(() => {
				asking = null;
			});
			return asking;
		});
		return () => {
			unsubscribe();
			withdraw();
			quit.setUnsaved(false);
			// Nobody answered a question still open, so it keeps Desktop running and the edits with it.
			decide.current?.('cancel');
			decide.current = null;
		};
	}, [contentsOf, quit, saves, subscribeTabs, unsavedTabs]);
	return React.useMemo(() => ({ ...shown, onDecide }), [onDecide, shown]);
}
