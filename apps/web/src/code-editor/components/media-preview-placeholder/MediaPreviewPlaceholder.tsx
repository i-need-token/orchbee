import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { fileSizeText } from '../../file-size-text';
import type { MediaPreviewDocument, MediaPreviewDocumentState } from '../../MediaPreviewDocument';
import { CodeEditorErrorPlaceholder } from '../code-editor-error-placeholder/CodeEditorErrorPlaceholder';
import { CodeEditorPlaceholder } from '../code-editor-placeholder/CodeEditorPlaceholder';

interface MediaPreviewPlaceholderProps {
	/** The document's own recoveries, which the placeholder's buttons run. */
	readonly document: Pick<MediaPreviewDocument, 'openAnyway' | 'retry'>;
	/** The file's name, which a refusal quotes. */
	readonly name: string;
	readonly state: MediaPreviewDocumentState;
}

/**
 * Why a video or a PDF file does not show, as the text editor's placeholder says it of a text; nothing
 * while the file loads. One that loaded is a video no player here can play.
 */
export function MediaPreviewPlaceholder({
	document,
	name,
	state,
}: MediaPreviewPlaceholderProps): ReactNode {
	const intl = useOrchbeeIntl();
	switch (state.kind) {
		case 'loading':
			return null;
		case 'media':
			return (
				<CodeEditorPlaceholder
					actions={[]}
					message={intl.formatMessage(codeEditorMessages.unplayable)}
				/>
			);
		case 'error':
			return <CodeEditorErrorPlaceholder error={state.error} onRetry={() => document.retry()} />;
		case 'too-large':
			return state.lifted ? (
				<CodeEditorPlaceholder
					actions={[]}
					message={intl.formatMessage(codeEditorMessages.unreadable, { name })}
				/>
			) : (
				<CodeEditorPlaceholder
					actions={[
						{
							label: intl.formatMessage(codeEditorMessages.openAnyway),
							run: () => document.openAnyway(),
						},
					]}
					message={
						state.size === null
							? intl.formatMessage(codeEditorMessages.mediaTooLarge)
							: intl.formatMessage(codeEditorMessages.mediaTooLargeSize, {
									size: fileSizeText(intl, state.size),
								})
					}
				/>
			);
	}
}
