import { useMemoizedFn } from '@orchbee/foundation/react';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { loadCodeEditor } from '../../../../../../../../code-editor';
import { useSystemFileDragged } from '../../../../../../../../pointer-drag';
import { splitFileTabPath } from '../../../../../../../model';
import type { FileTabContents, FileTabPage as Page } from '../../../../../../../workspace-stores';
import { useFileOverlayHostPageStands } from '../../../../contexts/file-overlay-host-store';
import { FileTabHtmlPreview } from '../file-tab-html-preview/FileTabHtmlPreview';
import { FileTabMediaPreview } from '../file-tab-media-preview/FileTabMediaPreview';
import styles from './FileTabPage.module.css';

interface FileTabPageProps {
	readonly contents: FileTabContents;
	readonly page: Page;
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
}

/** A page that a tab shows of its file, which stays as the person left it while it rests. */
export function FileTabPage({ contents, page, runtime }: FileTabPageProps): ReactNode {
	const { id, resource, tabId } = page;
	const stands = useFileOverlayHostPageStands();
	const readShown = useMemoizedFn(() => stands.isShown(id));
	const shown = useSyncExternalStore(stands.subscribe, readShown, readShown);
	const dragged = useSystemFileDragged();
	const { name } = splitFileTabPath(resource.path);
	return (
		<div className={styles['root']} data-dragged={dragged || undefined} data-slot='file-tab-page'>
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
}
