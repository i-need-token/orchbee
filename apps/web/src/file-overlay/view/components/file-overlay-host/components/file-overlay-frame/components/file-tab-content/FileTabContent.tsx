import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { splitFileTabPath } from '../../../../../../../model';
import {
	useFileOverlayHostContents,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { FileTabChange } from './components/file-tab-change/FileTabChange';
import { FileTabGit } from './components/file-tab-git/FileTabGit';
import { FileTabImage } from './components/file-tab-image/FileTabImage';
import { FileTabMultiDiff } from './components/file-tab-multi-diff/FileTabMultiDiff';
import { FileTabTextEditor } from './components/file-tab-text-editor/FileTabTextEditor';
import { useFileTabDocuments } from './hooks/useFileTabDocuments';
import styles from './FileTabContent.module.css';

/**
 * The active tab's content: its file in the text editor or the image preview, each keeping one
 * editor while it shows and moving it from file to file, a commit's message among them, or the
 * change or group of changes Source Control opened in it. Nothing shows while the code editor loads,
 * and a chunk that failed to load says so, as VS Code says an editor failed to open, with Try Again.
 */
export function FileTabContent(): ReactNode {
	const intl = useOrchbeeIntl();
	const contents = useFileOverlayHostContents();
	const active = useFileOverlayHostStore(
		(state) => state.tabs.tabs.find((tab) => tab.id === state.tabs.activeId) ?? null,
	);
	const input = active?.input ?? null;
	const { documents, load, retry, shown } = useFileTabDocuments(contents);
	if (load.kind === 'failed') {
		return (
			<div className={styles['failure']} data-slot='file-tab-content-failure'>
				<p className={styles['message']}>{intl.formatMessage(codeEditorMessages.failed)}</p>
				<Button onClick={retry}>{intl.formatMessage(codeEditorMessages.retry)}</Button>
			</div>
		);
	}
	if (load.kind !== 'ready' || contents === null) return null;
	const { runtime } = load;
	if (active === null || input === null) return null;
	if (input.kind === 'change' || input.kind === 'multi-diff') {
		if (documents === null) return null;
		return input.kind === 'change' ? (
			<FileTabChange change={input} documents={documents} runtime={runtime} tabId={active.id} />
		) : (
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
	const resource = input.kind === 'file' ? input.resource : null;
	if (hold.kind === 'text') {
		return (
			<FileTabTextEditor
				commitMessage={input.kind === 'commit-message'}
				document={hold.document}
				documents={documents}
				name={name}
				resource={resource}
				runtime={runtime}
				tabId={tabId}
				viewStateKey={hold.viewStateKey}
				viewStates={hold.viewStates}
			/>
		);
	}
	return (
		<>
			{resource === null ? null : <FileTabGit quickDiff={null} resource={resource} tabId={tabId} />}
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
