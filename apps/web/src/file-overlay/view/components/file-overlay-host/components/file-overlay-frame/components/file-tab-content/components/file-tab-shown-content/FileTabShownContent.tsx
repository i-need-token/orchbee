import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type {
	CodeEditorOverlayDocuments,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { fileTabName } from '../../../../../../../../../fileTabName';
import { fileViewKind } from '../../../../../../../../../file-previews';
import { isFileTabChangeList, splitFileTabPath } from '../../../../../../../../../model';
import type { FileTabContents, FileTabShown } from '../../../../../../../../../workspace-stores';
import { useFileOverlayHostStore } from '../../../../../../contexts/file-overlay-host-store';
import { FileTabChange } from '../file-tab-change/FileTabChange';
import { FileTabGit } from '../file-tab-git/FileTabGit';
import { FileTabGitOutput } from '../file-tab-git-output/FileTabGitOutput';
import { FileTabHtml } from '../file-tab-html/FileTabHtml';
import { FileTabImage } from '../file-tab-image/FileTabImage';
import { FileTabMarkdown } from '../file-tab-markdown/FileTabMarkdown';
import { FileTabMarkdownPreview } from '../file-tab-markdown-preview/FileTabMarkdownPreview';
import { FileTabMultiDiff } from '../file-tab-multi-diff/FileTabMultiDiff';
import { FileTabPagePlace } from '../file-tab-page-place/FileTabPagePlace';
import { FileTabSearchEditor } from '../file-tab-search-editor/FileTabSearchEditor';
import { FileTabSvg } from '../file-tab-svg/FileTabSvg';
import { FileTabTextEditor } from '../file-tab-text-editor/FileTabTextEditor';

interface FileTabShownContentProps {
	readonly contents: FileTabContents;
	/** The documents of the tab's files; null until they are attached. */
	readonly documents: CodeEditorOverlayDocuments | null;
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
	/** The documents of what the tab's terminal alone serves, as versions in Git; null until attached. */
	readonly scope: CodeEditorOverlayDocuments | null;
	/** The tab's file and document; null for a tab that shows none. */
	readonly shown: FileTabShown | null;
	/** The tab a view shows; the active tab when absent. */
	readonly shownTab: string | undefined;
}

/**
 * A tab's content: its file in the text editor or the image preview, each keeping one editor while it
 * shows and moving it from file to file, a commit's message among them, or as the page it makes, Git's
 * output, the Markdown preview of a file or in its text's place, a search editor, or the change or list
 * of changes Source Control or the Timeline opened in it.
 */
export function FileTabShownContent({
	contents,
	documents,
	runtime,
	scope,
	shown,
	shownTab,
}: FileTabShownContentProps): ReactNode {
	const intl = useOrchbeeIntl();
	const active = useFileOverlayHostStore(
		(state) => state.tabs.tabs.find((tab) => tab.id === (shownTab ?? state.tabs.activeId)) ?? null,
	);
	const input = active?.input ?? null;
	if (active === null || input === null) return null;
	if (input.kind === 'change') {
		return documents === null || scope === null ? null : (
			<FileTabChange
				change={input}
				documents={documents}
				runtime={runtime}
				scope={scope}
				tabId={active.id}
				terminal={active.terminal}
			/>
		);
	}
	if (isFileTabChangeList(input)) {
		return documents === null || scope === null ? null : (
			<FileTabMultiDiff
				documents={documents}
				multiDiff={input}
				runtime={runtime}
				scope={scope}
				tabId={active.id}
			/>
		);
	}
	if (shown === null) return null;
	const { hold, tabId } = shown;
	const { name } = splitFileTabPath(shown.path);
	if (input.kind === 'git-output') {
		return hold.kind === 'text' && documents !== null ? (
			<FileTabGitOutput
				document={hold.document}
				documents={documents}
				name={fileTabName(active, name, intl)}
				runtime={runtime}
				tabId={tabId}
			/>
		) : null;
	}
	const searchEditor = contents.searchEditor(tabId);
	if (searchEditor !== null) {
		return hold.kind === 'text' ? (
			<FileTabSearchEditor
				document={hold.document}
				editor={searchEditor}
				key={tabId}
				name={fileTabName(active, name, intl)}
				runtime={runtime}
				tabId={tabId}
				viewStateKey={hold.viewStateKey}
				viewStates={hold.viewStates}
			/>
		) : null;
	}
	const resource = input.kind === 'file' ? input.resource : null;
	const git =
		resource === null ? null : <FileTabGit quickDiff={null} resource={resource} tabId={tabId} />;
	if (hold.kind === 'media' || shown.preview === 'html-preview') {
		return (
			<>
				{git}
				<FileTabPagePlace contents={contents} tabId={tabId} />
			</>
		);
	}
	if (hold.kind === 'text') {
		if (shown.preview === 'markdown-preview') {
			if (scope === null) return null;
			return (
				<>
					{git}
					<FileTabMarkdownPreview
						contents={contents}
						hold={hold}
						input={input}
						name={name}
						runtime={runtime}
						scope={scope}
						tabId={tabId}
					/>
				</>
			);
		}
		const view = resource === null ? null : fileViewKind(resource.path);
		return (
			<>
				{input.kind === 'file' || input.kind === 'untitled' ? (
					<FileTabMarkdown
						contents={contents}
						document={hold.document}
						resource={resource}
						tabId={tabId}
					/>
				) : null}
				{view === 'html' ? <FileTabHtml contents={contents} tabId={tabId} /> : null}
				{view === 'svg' ? (
					<FileTabSvg
						contents={contents}
						document={hold.document}
						key={tabId}
						name={name}
						tabId={tabId}
					/>
				) : null}
				<FileTabTextEditor
					commitMessage={input.kind === 'commit-message'}
					document={hold.document}
					emptyHint={input.kind === 'untitled'}
					name={name}
					resource={resource}
					runtime={runtime}
					scope={scope}
					tabId={tabId}
					viewStateKey={hold.viewStateKey}
					viewStates={hold.viewStates}
				/>
			</>
		);
	}
	return (
		<>
			{git}
			<FileTabImage
				document={hold.document}
				name={name}
				onOpenAsText={() => contents.showView(tabId, 'code')}
				onShowCode={() => contents.switchView(tabId, 'code')}
				resource={resource}
				runtime={runtime}
				tabId={tabId}
				viewStateKey={hold.viewStateKey}
				viewStates={hold.viewStates}
			/>
		</>
	);
}
