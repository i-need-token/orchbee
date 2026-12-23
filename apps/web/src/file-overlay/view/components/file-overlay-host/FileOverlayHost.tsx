import { useMemo, useState, type ReactNode } from 'react';

import { projectFileOverlayRow } from '../../../workspace-stores';
import type { FileOverlayHostProps } from '../../file-overlay-contract';
import { FileOverlayCloseDialog } from './components/file-overlay-close-dialog/FileOverlayCloseDialog';
import { FileOverlayFrame } from './components/file-overlay-frame/FileOverlayFrame';
import { FileOverlayPanelViews } from './components/file-overlay-panel-views/FileOverlayPanelViews';
import { FileOverlayWindowViews } from './components/file-overlay-window-views/FileOverlayWindowViews';
import { FileTabPages } from './components/file-tab-pages/FileTabPages';
import {
	createFileOverlayTextEditorSlot,
	FileOverlayHostRow,
	FileOverlayHostStoreProvider,
	FileOverlayHostView,
	useFileOverlayRowActs,
	useFileOverlayRowShownTab,
} from './contexts/file-overlay-host-store';
import { useFileOverlayFocusRequest } from './hooks/useFileOverlayFocusRequest';

/**
 * The shown Workspace's overlay: its floating frame while it is not closed, and the save question
 * while a close waits on it. Where Panels show the Workspace's files, it draws each such Panel's view
 * instead, whether or not it is closed itself, and its own tabs into the Workspace's floating window.
 */
export function FileOverlayHost({
	breadcrumbs,
	changeDiffView,
	changes,
	commands,
	contents,
	diffView,
	dispatch,
	editor,
	focusTerminal,
	frameDrop,
	gitDecorations,
	layout,
	listFolderImages,
	platform,
	ref,
	renderBlame,
	renderGitGraph,
	replacePreviews,
	returnFocus,
	shortcutLabels,
	store,
	workspaceId,
}: FileOverlayHostProps): ReactNode {
	const [textEditor] = useState(createFileOverlayTextEditorSlot);
	const rowStore = useMemo(() => projectFileOverlayRow(store), [store]);
	const rowTabId = useFileOverlayRowShownTab(rowStore);
	const rowActs = useFileOverlayRowActs(store);
	const requests = useFileOverlayFocusRequest(
		ref,
		textEditor.searchSeed,
		textEditor.heldSearchSeed,
	);
	return (
		<FileOverlayHostStoreProvider
			breadcrumbs={breadcrumbs}
			breadcrumbsRequest={requests.breadcrumbs}
			changeDiffView={changeDiffView}
			changes={changes}
			commands={commands}
			contents={contents}
			diffView={diffView}
			dispatch={dispatch}
			editor={editor}
			focusRequest={requests.focus}
			focusTerminal={focusTerminal}
			gitDecorations={gitDecorations}
			listFolderImages={listFolderImages}
			platform={platform}
			renderBlame={renderBlame}
			renderGitGraph={renderGitGraph}
			replacePreviews={replacePreviews}
			returnFocus={returnFocus}
			shortcutLabels={shortcutLabels}
			store={store}
			textEditor={textEditor}
			workspaceId={workspaceId}
		>
			{layout.kind === 'frame' ? (
				<FileOverlayFrame drop={frameDrop} layout={layout} />
			) : (
				<>
					{/* While a Panel's tab is the active one, the asks for the keys wait for that Panel's view. */}
					<FileOverlayHostRow store={rowStore}>
						<FileOverlayHostView active={rowActs} row>
							<FileOverlayWindowViews drop={frameDrop} front={layout.front} slots={layout.slots} />
						</FileOverlayHostView>
					</FileOverlayHostRow>
					<FileOverlayPanelViews rowTabId={rowTabId} views={layout.panelViews} />
				</>
			)}
			{contents === null ? null : <FileTabPages contents={contents} key={workspaceId} />}
			<FileOverlayCloseDialog />
		</FileOverlayHostStoreProvider>
	);
}
