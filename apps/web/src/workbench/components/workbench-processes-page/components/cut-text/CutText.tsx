import * as React from 'react';

import { isTextCutShort } from '../../../../utils/isTextCutShort';
import styles from './CutText.module.css';

interface CutTextProps {
	readonly text: string;
}

/** A text that ends in an ellipsis where its row has no room for it, and shows whole under the pointer. */
export function CutText({ text }: CutTextProps): React.ReactNode {
	const [cut, setCut] = React.useState(false);
	return (
		<span
			className={styles['root']}
			data-tree-hover={cut ? text : undefined}
			onPointerEnter={(event) => setCut(isTextCutShort(event.currentTarget))}
		>
			{text}
		</span>
	);
}
