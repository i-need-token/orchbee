import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type {
	FileOverlayOpenFile,
	FileOverlayStore,
	FileTabContents,
	FileTabTextDocument,
} from '../../file-overlay';
import { fileRequestId, type FileResult, type FileSessionRegistry } from '../../file-session';
import type { SourceControlTextFiles } from '../../source-control';
import type { WorkbenchView } from '../hooks/useWorkbench';
import type { useWorkbenchFileSaves } from './useWorkbenchFileSaves';

interface UseWorkbenchTextFilesOptions {
	readonly actionScope: WorkbenchView['actionScope'];
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	readonly saveText: ReturnType<typeof useWorkbenchFileSaves>['saveText'];
	readonly sessions: FileSessionRegistry | null;
	/** The machine a Workspace's tabs of the files on a machine name: none for the Workspace's own. */
	readonly tabMachine: (workspaceId: string, machine: string) => string | undefined;
	readonly tabsOf: (workspaceId: string) => { readonly store: FileOverlayStore };
}

type TextState = Extract<ReturnType<FileTabTextDocument['getState']>, { readonly kind: 'text' }>;
type TextModel = TextState['model'];

interface ShownText {
	readonly document: FileTabTextDocument;
	readonly model: TextModel;
}

/**
 * The text a tab of a file on a machine edits, once it loads; null where the tab holds none it can
 * save, or closes first.
 */
function shownText(
	contents: FileTabContents,
	key: string,
	machine: string | undefined,
	signal: AbortSignal,
): Promise<ShownText | null> {
	const { state } = contents.store;
	return new Promise((resolve) => {
		let document: FileTabTextDocument | null = null;
		let unfollow: (() => void) | undefined;
		const stops: (() => void)[] = [];
		const settle = (text: ShownText | null): void => {
			unfollow?.();
			for (const stop of stops) stop();
			signal.removeEventListener('abort', look);
			resolve(text);
		};
		function look(): void {
			const { tabs } = state.getState().tabs;
			const open = tabs.some(
				(tab) =>
					tab.input.kind === 'file' && tab.input.resource.key === key && tab.machine === machine,
			);
			if (signal.aborted || !open) {
				settle(null);
				return;
			}
			const held = contents.fileDocument(key, machine);
			if (held !== document) {
				unfollow?.();
				document = held;
				unfollow = held?.subscribe(look);
			}
			const shown = held?.getState();
			if (held === null || shown === undefined || shown.kind === 'loading') return;
			settle(
				shown.kind === 'text' && held.writable ? { document: held, model: shown.model } : null,
			);
		}
		stops.push(contents.subscribe(look), state.subscribe(look));
		signal.addEventListener('abort', look);
		look();
	});
}

/** Adds lines after a model's text as VS Code's Git adds them, as one step of its undo. */
function appendLines(model: TextModel, lines: readonly string[]): void {
	const last = model.getLineCount();
	const column = model.getLineMaxColumn(last);
	const start = model.getLineContent(last).trim() === '' ? '' : '\n';
	const range = {
		endColumn: column,
		endLineNumber: last,
		startColumn: column,
		startLineNumber: last,
	};
	model.pushStackElement();
	model.pushEditOperations(null, [{ range, text: `${start}${lines.join('\n')}\n` }], () => null);
	model.pushStackElement();
}

/**
 * The files Source Control writes as VS Code's Git writes them, in an editor: the file opens in its
 * tab, and what the tab held unsaved is saved with the lines added to it.
 */
export function useWorkbenchTextFiles({
	actionScope,
	contentsOf,
	openFile,
	saveText,
	sessions,
	tabMachine,
	tabsOf,
}: UseWorkbenchTextFilesOptions): SourceControlTextFiles {
	const append = useMemoizedFn(
		async (
			...[{ signal, source }, { lines, resource, rules, terminal, workspaceId }]: Parameters<
				SourceControlTextFiles['appendLines']
			>
		): Promise<FileResult<boolean>> => {
			if (sessions === null) return { kind: 'ok', value: false };
			const hold = sessions.hold(workspaceId, terminal);
			try {
				const lineBreak = rules.os === 'windows' ? '\r\n' : '\n';
				const created = await hold.session.content.write(
					{
						bom: false,
						encoding: 'utf8',
						path: resource.path,
						precondition: 'create',
						requestId: fileRequestId(),
						text: lines.map((line) => `${line}${lineBreak}`).join(''),
					},
					signal,
				);
				if (created.kind === 'error' && created.error.code !== 'exists') return created;
				const opened = await openFile(
					{ editor: 'text-editor', focus: true, preview: false, resource, terminal, workspaceId },
					{ scope: actionScope, source },
				).completion;
				if (created.kind === 'ok') return { kind: 'ok', value: true };
				const contents = contentsOf(workspaceId, tabsOf(workspaceId).store);
				if (opened.kind === 'failed' || opened.kind === 'blocked' || contents === null) {
					return { kind: 'ok', value: false };
				}
				const machine = tabMachine(workspaceId, hold.session.machine);
				const text = await shownText(contents, resource.key, machine, signal);
				if (text === null) return { kind: 'ok', value: false };
				appendLines(text.model, lines);
				// A save that fails says why on a card of its own.
				const { document } = text;
				const saved = await saveText({
					document,
					machine,
					resource,
					terminal: terminal ?? undefined,
					workspaceId,
				});
				return { kind: 'ok', value: saved.kind === 'ok' };
			} finally {
				hold.release();
			}
		},
	);
	return React.useMemo(() => ({ appendLines: append }), [append]);
}
