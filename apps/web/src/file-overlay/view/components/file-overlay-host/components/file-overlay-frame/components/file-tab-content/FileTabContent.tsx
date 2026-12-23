import type { ReactNode } from 'react';

import {
	useFileOverlayHostContents,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { FileTabContentFailure } from './components/file-tab-content-failure/FileTabContentFailure';
import { FileTabGitGraph } from './components/file-tab-git-graph/FileTabGitGraph';
import { FileTabShownContent } from './components/file-tab-shown-content/FileTabShownContent';
import { useFileTabDocuments } from './hooks/useFileTabDocuments';

/**
 * The active tab's content, or with `shownTab` the content of the tab a view shows. Nothing shows while
 * the code editor loads, and a chunk that failed to load says so, as VS Code says an editor failed to
 * open, with Try Again. A repository's graph shows without it, while it loads for the changes that the
 * person opens from there.
 */
export function FileTabContent({
	shownTab,
}: {
	readonly shownTab?: string | undefined;
}): ReactNode {
	const contents = useFileOverlayHostContents();
	const tab = useFileOverlayHostStore((state) =>
		state.tabs.tabs.find(({ id }) => id === (shownTab ?? state.tabs.activeId)),
	);
	const { documents, load, retry, scope, shown } = useFileTabDocuments(contents, shownTab);
	if (tab?.input.kind === 'git-graph') {
		return <FileTabGitGraph key={tab.id} repository={tab.input.repository} tab={tab} />;
	}
	if (load.kind === 'failed') return <FileTabContentFailure onRetry={retry} />;
	if (load.kind !== 'ready' || contents === null) return null;
	return (
		<FileTabShownContent
			contents={contents}
			documents={documents}
			runtime={load.runtime}
			scope={scope}
			shown={shown}
			shownTab={shownTab}
		/>
	);
}
