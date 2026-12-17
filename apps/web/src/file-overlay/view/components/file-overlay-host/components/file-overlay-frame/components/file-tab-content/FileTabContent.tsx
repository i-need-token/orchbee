import type { ReactNode } from 'react';

import {
	useFileOverlayHostContents,
	useFileOverlayHostWorkspaceId,
} from '../../../../contexts/file-overlay-host-store';
import { FileTabContentFailure } from './components/file-tab-content-failure/FileTabContentFailure';
import { FileTabPages } from './components/file-tab-pages/FileTabPages';
import { FileTabShownContent } from './components/file-tab-shown-content/FileTabShownContent';
import { useFileTabDocuments } from './hooks/useFileTabDocuments';

/**
 * The active tab's content. Nothing shows while the code editor loads, and a chunk that failed to load
 * says so, as VS Code says an editor failed to open, with Try Again.
 */
export function FileTabContent(): ReactNode {
	const contents = useFileOverlayHostContents();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const { documents, load, retry, shown } = useFileTabDocuments(contents);
	if (load.kind === 'failed') return <FileTabContentFailure onRetry={retry} />;
	if (load.kind !== 'ready' || contents === null) return null;
	const { runtime } = load;
	return (
		<>
			<FileTabPages contents={contents} key={workspaceId} runtime={runtime} />
			<FileTabShownContent
				contents={contents}
				documents={documents}
				runtime={runtime}
				shown={shown}
			/>
		</>
	);
}
