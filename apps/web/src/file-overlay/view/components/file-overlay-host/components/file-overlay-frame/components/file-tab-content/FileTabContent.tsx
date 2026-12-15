import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { fileTabName } from '../../../../../../../fileTabName';
import { isFileTabChangeList, splitFileTabPath } from '../../../../../../../model';
import {
	useFileOverlayHostContents,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { FileTabContentFailure } from './components/file-tab-content-failure/FileTabContentFailure';
import { FileTabChange } from './components/file-tab-change/FileTabChange';
import { FileTabGit } from './components/file-tab-git/FileTabGit';
import { FileTabGitOutput } from './components/file-tab-git-output/FileTabGitOutput';
import { FileTabImage } from './components/file-tab-image/FileTabImage';
import { FileTabMarkdown } from './components/file-tab-markdown/FileTabMarkdown';
import { FileTabMarkdownPreview } from './components/file-tab-markdown-preview/FileTabMarkdownPreview';
import { FileTabMultiDiff } from './components/file-tab-multi-diff/FileTabMultiDiff';
import { FileTabSearchEditor } from './components/file-tab-search-editor/FileTabSearchEditor';
import { FileTabSvg } from './components/file-tab-svg/FileTabSvg';
import { FileTabTextEditor } from './components/file-tab-text-editor/FileTabTextEditor';
import { useFileTabDocuments } from './hooks/useFileTabDocuments';
import { isSvgPath } from './utils/isSvgPath';

/**
 * The active tab's content, or with `shownTab` the content of the tab a Panel shows: its file in the
 * text editor or the image preview, each keeping one
 * editor while it shows and moving it from file to file, a commit's message among them, Git's output,
 * the Markdown preview of a file or in its text's place, a search editor, or the change or list of
 * changes Source Control or the Timeline opened in it. Nothing shows while the code editor loads, and a chunk that
 * failed to load says so, as VS Code says an editor failed to open, with Try Again.
 */
export function FileTabContent({
	shownTab,
}: {
	readonly shownTab?: string | undefined;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const contents = useFileOverlayHostContents();
	const active = useFileOverlayHostStore(
		(state) => state.tabs.tabs.find((tab) => tab.id === (shownTab ?? state.tabs.activeId)) ?? null,
	);
	const input = active?.input ?? null;
	const { documents, load, retry, shown } = useFileTabDocuments(contents, shownTab);
	if (load.kind === 'failed') return <FileTabContentFailure onRetry={retry} />;
	if (load.kind !== 'ready' || contents === null) return null;
	const { runtime } = load;
	if (active === null || input === null) return null;
	if (input.kind === 'change') {
		return documents === null ? null : (
			<FileTabChange
				change={input}
				documents={documents}
				runtime={runtime}
				tabId={active.id}
				terminal={active.terminal}
			/>
		);
	}
	if (isFileTabChangeList(input)) {
		return documents === null ? null : (
			<FileTabMultiDiff
				documents={documents}
				multiDiff={input}
				runtime={runtime}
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
	if (hold.kind === 'text') {
		if (input.kind === 'markdown-preview' || shown.markdownPreview) {
			if (documents === null) return null;
			return (
				<>
					{git}
					<FileTabMarkdownPreview
						contents={contents}
						documents={documents}
						hold={hold}
						input={input}
						name={name}
						runtime={runtime}
						tabId={tabId}
					/>
				</>
			);
		}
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
				{resource !== null && isSvgPath(resource.path) ? (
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
					documents={documents}
					emptyHint={input.kind === 'untitled'}
					name={name}
					resource={resource}
					runtime={runtime}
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
				onOpenAsText={() => contents.openAsText(tabId)}
				runtime={runtime}
				tabId={tabId}
				viewStateKey={hold.viewStateKey}
				viewStates={hold.viewStates}
			/>
		</>
	);
}
