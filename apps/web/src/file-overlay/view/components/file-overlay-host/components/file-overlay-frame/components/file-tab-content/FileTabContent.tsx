import type { ReactNode } from 'react';

import { useFileOverlayHostContents } from '../../../../contexts/file-overlay-host-store';
import { FileTabContentFailure } from './components/file-tab-content-failure/FileTabContentFailure';
import { FileTabShownContent } from './components/file-tab-shown-content/FileTabShownContent';
import { useFileTabDocuments } from './hooks/useFileTabDocuments';

/**
 * The active tab's content, or with `shownTab` the content of the tab a view shows. Nothing shows while
 * the code editor loads, and a chunk that failed to load says so, as VS Code says an editor failed to
 * open, with Try Again.
 */
export function FileTabContent({
	shownTab,
}: {
	readonly shownTab?: string | undefined;
}): ReactNode {
	const contents = useFileOverlayHostContents();
	const { documents, load, retry, scope, shown } = useFileTabDocuments(contents, shownTab);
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
