import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef } from 'react';

import type { FileResource } from '../../../../../../../../../../../file-session';
import {
	isMarkdownPath,
	markdownLinkRange,
	markdownLinkTarget,
} from '../../../../../../../../../../../markdown-preview';
import { FILE_OVERLAY_ACTION_IDS } from '../../../../../../../../../../file-overlay-actions';
import type { FileTabMarkdownPreviewInput } from '../../../../../../../../../../file-tab-inputs';
import type { FileTabContents } from '../../../../../../../../../../workspace-stores';
import {
	useFileOverlayHostDispatch,
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../../contexts/file-overlay-host-store';

interface FileTabMarkdownLinksOptions {
	readonly contents: FileTabContents;
	/** Whether the keys are in the preview. */
	readonly hasFocus: () => boolean;
	/** The preview in a tab of its own; null where it takes its text's place in the file's tab. */
	readonly preview: FileTabMarkdownPreviewInput | null;
	/** The previewed file; null for a new file. */
	readonly resource: FileResource | null;
	/** Scrolls the preview to a place of its document, empty for its start. */
	readonly scrollTo: (fragment: string) => void;
	readonly tabId: string;
}

interface FileTabMarkdownLinks {
	readonly openImage: (path: string) => void;
	readonly openLink: (href: string) => void;
}

/**
 * Follows the links of the document a tab previews as VS Code's preview does: an address opens
 * outside, a place of the document scrolls to it, another Markdown file shows as a preview in the
 * preview's place, any other file opens in a tab, at the lines its link names, and a folder shows in
 * the Explorer. A person's press opens a file outside the Workspace's root too, and only the latest
 * one still looking for its file counts.
 */
export function useFileTabMarkdownLinks({
	contents,
	hasFocus,
	preview,
	resource,
	scrollTo,
	tabId,
}: FileTabMarkdownLinksOptions): FileTabMarkdownLinks {
	const { actionRuntime, actionScope, markdownLinks, reportActionOutcome } =
		useFileOverlayHostEditor();
	const dispatch = useFileOverlayHostDispatch();
	const focusRequest = useFileOverlayHostFocusRequest();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const looking = useRef<AbortController | null>(null);
	useEffect(() => () => looking.current?.abort(), []);
	const look = (): AbortSignal => {
		looking.current?.abort();
		const controller = new AbortController();
		looking.current = controller;
		return controller.signal;
	};
	// A link names a file among the tab's own files, of its Workspace or of its terminal.
	const openFile = (input: Readonly<Record<string, unknown>>): void => {
		const invocation = { scope: actionScope, source: 'pointer' } as const;
		reportActionOutcome(invocation.source, () =>
			actionRuntime.execute(
				FILE_OVERLAY_ACTION_IDS.openFile,
				{ focus: true, from: tabId, preview: true, workspaceId, ...input },
				invocation,
			),
		);
	};
	const followPath = async (path: string, fragment: string): Promise<void> => {
		const signal = look();
		const target = await markdownLinks.follow(resource, path, signal, contents.terminalOf(tabId));
		if (signal.aborted || target === null) return;
		if (target.kind === 'directory') {
			markdownLinks.revealFolder(target.resource);
			return;
		}
		const { resource: file } = target;
		const grant = target.kind === 'outside-scope' ? ('quick-open' as const) : undefined;
		if (!isMarkdownPath(file.path) || target.kind === 'missing') {
			const selection = markdownLinkRange(fragment) ?? undefined;
			openFile({ grant, resource: file, selection });
		} else if (file.key === resource?.key) {
			if (fragment !== '') scrollTo(fragment);
		} else if (preview === null) {
			const asMarkdownPreview = { fragment: fragment === '' ? null : fragment };
			openFile({ asMarkdownPreview, grant, resource: file });
		} else {
			const input = { ...preview, resource: file };
			const machine = contents.machineOf(tabId);
			contents.store.openings.note(input, machine, { grant, markdownPreview: { fragment } });
			// The keys a link of this document holds go with it.
			const keepKeys = hasFocus();
			dispatch({ id: tabId, input, type: 'markdown-preview-changed' });
			if (keepKeys) focusRequest.ask();
		}
	};
	const openImage = useMemoizedFn((path: string) => {
		const signal = look();
		void markdownLinks.locate(resource, path, signal, contents.terminalOf(tabId)).then((file) => {
			if (file !== null && !signal.aborted) openFile({ resource: file });
		});
	});
	const openLink = useMemoizedFn((href: string) => {
		const target = markdownLinkTarget(href);
		switch (target.kind) {
			case 'address':
				markdownLinks.openAddress(target.address);
				return;
			case 'path':
				void followPath(target.path, target.fragment);
				return;
			case 'place':
				scrollTo(target.fragment);
		}
	});
	return { openImage, openLink };
}
