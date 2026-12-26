import { Button } from '@orchbee/ui/components';
import { SymbolIcon } from '@orchbee/ui/symbol-icon';
import { useRef, useState, type ReactNode } from 'react';

import { NavigationIcon, type NavigationIconPicture } from '../../../navigation-icon';
import { readIconImage } from '../../utils/readIconImage';
import styles from './NavigationIconImage.module.css';

interface NavigationIconImageProps {
	readonly chooseLabel: string;
	/** Says that a file could not be shown as an image. */
	readonly failedLabel: string;
	readonly picture: NavigationIconPicture | undefined;
	readonly onChoose: (picture: NavigationIconPicture) => void;
}

/**
 * A person's own picture as the icon: the picture it shows now, and a button that opens the system's
 * file dialog for another. A file dropped on the page is taken the same way. The picture is kept
 * small, whatever the file's size, and one the browser cannot draw is said so.
 */
export function NavigationIconImage({
	chooseLabel,
	failedLabel,
	picture,
	onChoose,
}: NavigationIconImageProps): ReactNode {
	const input = useRef<HTMLInputElement>(null);
	const [failed, setFailed] = useState(false);
	const [over, setOver] = useState(false);
	const take = (file: File | undefined): void => {
		if (file === undefined) return;
		void readIconImage(file).then((source) => {
			setFailed(source === null);
			if (source !== null) onChoose({ kind: 'image', source });
		});
	};
	return (
		<div
			className={styles['root']}
			data-over={over || undefined}
			onDragLeave={() => setOver(false)}
			onDragOver={(event) => {
				event.preventDefault();
				setOver(true);
			}}
			onDrop={(event) => {
				event.preventDefault();
				setOver(false);
				take(event.dataTransfer.files[0]);
			}}
		>
			{picture?.kind === 'image' ? (
				<NavigationIcon size='preview' view={{ kind: 'image', source: picture.source }} />
			) : (
				<span aria-hidden='true' className={styles['empty']}>
					<span className={styles['emptyPicture']}>
						<SymbolIcon name='image' />
					</span>
				</span>
			)}
			<Button size='xs' variant='outline' onClick={() => input.current?.click()}>
				{chooseLabel}
			</Button>
			<input
				ref={input}
				accept='image/*'
				hidden
				type='file'
				onChange={(event) => {
					take(event.currentTarget.files?.[0]);
					// The same file may be chosen again after another.
					event.currentTarget.value = '';
				}}
			/>
			{failed ? (
				<p className={styles['failed']} role='alert'>
					{failedLabel}
				</p>
			) : null}
		</div>
	);
}
