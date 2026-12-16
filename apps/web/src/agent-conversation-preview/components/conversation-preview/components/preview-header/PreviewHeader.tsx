import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useRef, type ChangeEvent, type ReactNode } from 'react';

import type { TranscriptLibrary } from '../../../../TranscriptLibrary';
import styles from './PreviewHeader.module.css';

interface PreviewHeaderProps {
	readonly library: TranscriptLibrary;
}

/** The page's title, what picks records on this computer, and the way back to the workbench. */
export function PreviewHeader({ library }: PreviewHeaderProps): ReactNode {
	const intl = useOrchbeeIntl();
	const folderInput = useRef<HTMLInputElement | null>(null);
	const filesInput = useRef<HTMLInputElement>(null);
	const folderReference = useMemoizedFn((element: HTMLInputElement | null) => {
		folderInput.current = element;
		// A folder input takes the attribute only from script, where React does not name it.
		if (element !== null) element.webkitdirectory = true;
	});
	const take = (event: ChangeEvent<HTMLInputElement>): void => {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (files.length > 0) library.pick(files);
	};
	const messages = agentConversationPreviewMessages;
	return (
		<header className={styles['root']}>
			<h1 className={styles['title']}>{intl.formatMessage(messages.title)}</h1>
			<Button
				size='sm'
				type='button'
				variant='outline'
				onClick={() => folderInput.current?.click()}
			>
				{intl.formatMessage(messages.chooseFolder)}
			</Button>
			<Button size='sm' type='button' variant='outline' onClick={() => filesInput.current?.click()}>
				{intl.formatMessage(messages.chooseFiles)}
			</Button>
			<input
				ref={folderReference}
				className={styles['input']}
				multiple
				type='file'
				onChange={take}
			/>
			<input
				ref={filesInput}
				accept='.jsonl,.pbtxt,.zst'
				className={styles['input']}
				multiple
				type='file'
				onChange={take}
			/>
			<a className={styles['back']} href='/'>
				{intl.formatMessage(messages.backToWorkbench)}
			</a>
		</header>
	);
}
