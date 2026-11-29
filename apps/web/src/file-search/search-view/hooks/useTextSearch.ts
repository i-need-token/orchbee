import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileWorkspaceSession } from '../../../file-session';
import type { TextSearchInput } from '../../model';
import { FileTextSearch, type FileSearchOpenText, type TextSearchState } from '../../text-search';

/** Workspaces whose boxes the view remembers while it shows, least recently shown going. */
const REMEMBERED_WORKSPACES = 50;

/** The boxes as VS Code's Search view first opens: all empty, the exclude settings in use. */
const EMPTY_INPUT: TextSearchInput = {
	caseSensitive: false,
	excludes: '',
	includes: '',
	pattern: '',
	regex: false,
	useExcludeSettings: true,
	wholeWord: false,
};

function subscribeToNothing(): () => void {
	return () => undefined;
}

interface TextSearchOptions {
	/** The text a Workspace's open tabs hold, unsaved edits included. */
	readonly openTexts: (workspaceId: string) => readonly FileSearchOpenText[];
	/** The active Workspace's file session; null while there is none to search. */
	readonly session: FileWorkspaceSession | null;
	readonly shown: boolean;
}

interface TextSearchView {
	/**
	 * The boxes as they stand: the search's, or before it is built the ones the Workspace's last
	 * search left, so the view opens with them at once.
	 */
	readonly input: TextSearchInput;
	/** The search over the session; null without one and before the first one is built. */
	readonly search: FileTextSearch | null;
	readonly state: TextSearchState | null;
}

/**
 * The text search over the session it is given. Another session builds another search, and the one
 * it replaces is disposed, which ends what it runs; what each Workspace's boxes held stays for its
 * next one while the view shows, and searches again as it opens with them.
 */
export function useTextSearch({ openTexts, session, shown }: TextSearchOptions): TextSearchView {
	const [memories] = React.useState(() => new Map<string, TextSearchInput>());
	const [search, setSearch] = React.useState<FileTextSearch | null>(null);
	const readOpenTexts = useMemoizedFn((workspaceId: string) => openTexts(workspaceId));
	const isShown = useMemoizedFn(() => shown);
	React.useEffect(() => {
		if (session === null) return undefined;
		const { workspaceId } = session;
		const input = memories.get(workspaceId) ?? EMPTY_INPUT;
		memories.delete(workspaceId);
		memories.set(workspaceId, input);
		for (const remembered of memories.keys()) {
			if (memories.size <= REMEMBERED_WORKSPACES) break;
			memories.delete(remembered);
		}
		const built = new FileTextSearch({
			input,
			openTexts: () => readOpenTexts(workspaceId),
			session,
			shown: isShown(),
		});
		const remember = built.subscribe(() => {
			memories.set(workspaceId, built.state.input);
		});
		setSearch(built);
		return () => {
			remember();
			setSearch(null);
			built.dispose();
		};
	}, [isShown, memories, readOpenTexts, session]);
	React.useEffect(() => {
		search?.setShown(shown);
	}, [search, shown]);
	const state = React.useSyncExternalStore(
		search === null ? subscribeToNothing : search.subscribe,
		() => search?.state ?? null,
	);
	const input =
		state?.input ??
		(session === null ? EMPTY_INPUT : (memories.get(session.workspaceId) ?? EMPTY_INPUT));
	return { input, search, state };
}
