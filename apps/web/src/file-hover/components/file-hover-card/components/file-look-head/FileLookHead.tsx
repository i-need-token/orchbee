import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import styles from './FileLookHead.module.css';

interface FileLookHeadProps {
	readonly folder: string;
	readonly name: string;
	readonly path: string;
}

/** Which file it is: its icon, its name and, quieter, its folder, whose end says the most. */
export function FileLookHead({ folder, name, path }: FileLookHeadProps): ReactNode {
	return (
		<span className={styles['head']}>
			<FileIcon name={name} path={path} />
			<span className={styles['words']}>
				<span className={styles['name']}>{name}</span>
				<span className={styles['folder']}>
					<bdi dir='ltr'>{folder}</bdi>
				</span>
			</span>
			<span className={styles['open']}>
				<ProductIcon name='go-to-file' />
			</span>
		</span>
	);
}
