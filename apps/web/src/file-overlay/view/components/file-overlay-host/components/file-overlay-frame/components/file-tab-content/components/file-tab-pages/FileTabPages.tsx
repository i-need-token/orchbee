import { useSyncExternalStore, type ReactNode } from 'react';

import type { loadCodeEditor } from '../../../../../../../../../../code-editor';
import { useSystemFileDragged } from '../../../../../../../../../../pointer-drag';
import { splitFileTabPath } from '../../../../../../../../../model';
import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import { FileTabHtmlPreview } from '../file-tab-html-preview/FileTabHtmlPreview';
import { FileTabMediaPreview } from '../file-tab-media-preview/FileTabMediaPreview';
import styles from './FileTabPages.module.css';

interface FileTabPagesProps {
	readonly contents: FileTabContents;
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
}

/**
 * The pages that tabs show of HTML files, PDF files and videos. The active tab's is in sight, and the
 * others stay as the person left them.
 */
export function FileTabPages({ contents, runtime }: FileTabPagesProps): ReactNode {
	const { active, kept } = useSyncExternalStore(
		contents.subscribe,
		contents.getPages,
		contents.getPages,
	);
	const dragged = useSystemFileDragged();
	return kept.map((page) => {
		const { id, resource, tabId } = page;
		const shown = tabId === active;
		const { name } = splitFileTabPath(resource.path);
		return (
			<div
				className={styles['page']}
				data-dragged={dragged || undefined}
				data-shown={shown || undefined}
				key={id}
			>
				{page.preview === 'html-preview' ? (
					<FileTabHtmlPreview
						contents={contents}
						name={name}
						page={page}
						runtime={runtime}
						shown={shown}
					/>
				) : (
					<FileTabMediaPreview
						document={page.hold.document}
						name={name}
						preview={page.preview}
						runtime={runtime}
						shown={shown}
						tabId={tabId}
					/>
				)}
			</div>
		);
	});
}
