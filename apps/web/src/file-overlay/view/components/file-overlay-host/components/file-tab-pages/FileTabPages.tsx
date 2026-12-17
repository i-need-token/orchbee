import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { loadCodeEditor } from '../../../../../../code-editor';
import { LastingElementsRest } from '../../../../../../lasting-elements';
import type { FileTabContents } from '../../../../../workspace-stores';
import { useFileOverlayHostPageStands } from '../../contexts/file-overlay-host-store';
import { useFileTabDocuments } from '../file-overlay-frame/components/file-tab-content/hooks/useFileTabDocuments';
import { FileTabPage } from './components/file-tab-page/FileTabPage';

/**
 * Says that the frame of a page has the keys now, as any other element that takes them does: a press in
 * it gives it the keys with no more word to this document than that the window lost them.
 */
function tellFrameFocus(): void {
	const frame = document.activeElement;
	if (frame instanceof HTMLIFrameElement && frame.closest('[data-slot="file-tab-page"]') !== null) {
		frame.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
	}
}

interface FileTabPagesProps {
	readonly contents: FileTabContents;
}

/**
 * The pages that tabs show of HTML files, PDF files and videos. Each view shows its tab's page in the
 * place it has for it, whichever view and Panel that is, and the others stay out of sight as the
 * person left them.
 */
export function FileTabPages({ contents }: FileTabPagesProps): ReactNode {
	const { load } = useFileTabDocuments(contents);
	const stands = useFileOverlayHostPageStands();
	return (
		<>
			<LastingElementsRest elements={stands} />
			{load.kind === 'ready' ? (
				<KeptFileTabPages contents={contents} runtime={load.runtime} />
			) : null}
		</>
	);
}

function KeptFileTabPages({
	contents,
	runtime,
}: {
	readonly contents: FileTabContents;
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
}): ReactNode {
	const stands = useFileOverlayHostPageStands();
	const pages = useSyncExternalStore(contents.subscribe, contents.getPages, contents.getPages);
	useEffect(() => stands.retain(new Set(pages.map(({ id }) => id))), [pages, stands]);
	useEffect(() => {
		window.addEventListener('blur', tellFrameFocus);
		return () => window.removeEventListener('blur', tellFrameFocus);
	}, []);
	return pages.map((page) =>
		createPortal(
			<FileTabPage contents={contents} page={page} runtime={runtime} />,
			stands.elementOf(page.id),
			String(page.id),
		),
	);
}
