import type { ClipboardEvent, ReactNode } from 'react';

import styles from './CardPath.module.css';

interface CardPathProps {
	readonly path: string;
}

/** The characters at a path's end that stay in sight however long the path is. */
const KEPT_END = 24;

/** Parts a path before its last folder, or before the last characters of a long one. */
function partPath(path: string): readonly [start: string, end: string] {
	const characters = [...path];
	const folder = [...(/[\\/][^\\/]+[\\/]*$/u.exec(path)?.[0] ?? path)];
	const kept = Math.min(folder.length, KEPT_END);
	return [characters.slice(0, -kept).join(''), characters.slice(-kept).join('')];
}

/**
 * A folder's path on one line. A long one is cut in its middle, so where it starts and the folder it
 * ends in both show. A press selects the whole path, and a copy holds it whole.
 */
export function CardPath({ path }: CardPathProps): ReactNode {
	const [start, end] = partPath(path);
	// The two parts are boxes of their own, which a copy would put on two lines.
	const copyWhole = (event: ClipboardEvent<HTMLElement>): void => {
		const text = event.currentTarget.ownerDocument.getSelection()?.toString() ?? '';
		const copied = text.replaceAll(/[\r\n]/gu, '');
		if (copied === '' || !path.includes(copied)) return;
		event.clipboardData.setData('text/plain', copied);
		event.preventDefault();
	};
	return (
		<div onCopy={copyWhole}>
			<span className={styles['path']} dir='ltr'>
				<span className={styles['start']}>{start}</span>
				<span className={styles['end']}>{end}</span>
			</span>
		</div>
	);
}
