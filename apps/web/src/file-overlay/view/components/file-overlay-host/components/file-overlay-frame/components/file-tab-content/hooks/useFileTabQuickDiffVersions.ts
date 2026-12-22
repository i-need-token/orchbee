import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

import type { CodeEditorOverlayDocuments } from '../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../file-session';
import type { FileOverlayFileGit } from '../../../../../../../file-overlay-contract';

type VersionHold = ReturnType<CodeEditorOverlayDocuments['openVersion']>;
type VersionDocument = VersionHold['document'];

/** The versions of a file that Quick Diff compares its text with; null without the version. */
interface FileTabQuickDiffVersions {
	/** The index's. */
	readonly primary: VersionDocument | null;
	/** The last commit's. */
	readonly secondary: VersionDocument | null;
}

/** A file's versions or facts, by the file's key, so that another file's never stand for it. */
interface ByFile<Value> {
	readonly key: string;
	readonly value: Value;
}

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * Holds the versions of a file that VS Code's Quick Diff compares its text with, while its tab shows,
 * read in the encoding its text has. Null for a file without them, as outside a repository, and for a
 * null `git`, `document` or `resource`.
 */
export function useFileTabQuickDiffVersions(
	git: FileOverlayFileGit | null,
	documents: CodeEditorOverlayDocuments | null,
	document: VersionDocument | null,
	resource: FileResource | null,
): FileTabQuickDiffVersions | null {
	const compared = () => (resource === null ? null : (git?.quickDiff(resource) ?? null));
	const subscribe = git?.subscribe ?? subscribeToNothing;
	const repository = useSyncExternalStore(subscribe, () => compared()?.repository ?? null);
	const index = useSyncExternalStore(subscribe, () => compared()?.index === true);
	const head = useSyncExternalStore(subscribe, () => compared()?.head === true);
	const encoding = useSyncExternalStore(document?.subscribe ?? subscribeToNothing, () => {
		const state = document?.getState();
		return state?.kind === 'text' ? state.content.encoding : null;
	});
	const [link, setLink] = useState<ByFile<boolean> | null>(null);
	useEffect(() => {
		if (git === null || repository === null || resource === null) return undefined;
		const controller = new AbortController();
		void git.isLink(resource, controller.signal).then((value) => {
			if (!controller.signal.aborted) setLink({ key: resource.key, value });
		});
		return () => controller.abort();
	}, [git, repository, resource]);
	const known = link !== null && link.key === resource?.key;
	const compares = known && !link.value;
	const [held, setHeld] = useState<ByFile<FileTabQuickDiffVersions> | null>(null);
	useLayoutEffect(() => {
		if (!compares || documents === null || encoding === null) return undefined;
		if (repository === null || resource === null) return undefined;
		const hold = (ref: 'HEAD' | 'index'): VersionHold =>
			documents.openVersion({ encoding, ref, repository, resource });
		const primary = index ? hold('index') : null;
		const secondary = head ? hold('HEAD') : null;
		setHeld({
			key: resource.key,
			value: { primary: primary?.document ?? null, secondary: secondary?.document ?? null },
		});
		return () => {
			setHeld(null);
			// After the next holds, so that a version they share is not read again.
			queueMicrotask(() => {
				primary?.release();
				secondary?.release();
			});
		};
	}, [compares, documents, encoding, head, index, repository, resource]);
	return held !== null && held.key === resource?.key ? held.value : null;
}
