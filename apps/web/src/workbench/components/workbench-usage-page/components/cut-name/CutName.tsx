import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { isTextCutShort } from '../../../../utils/isTextCutShort';
import styles from './CutName.module.css';

interface CutNameProps {
	readonly text: string;
}

/** A name that ends in an ellipsis where its row has no room for it, and shows whole in a tooltip. */
export function CutName({ text }: CutNameProps): React.ReactNode {
	const [open, setOpen] = React.useState(false);
	const reference = React.useRef<HTMLSpanElement>(null);
	return (
		<Tooltip
			open={open}
			onOpenChange={(next) => setOpen(next && isTextCutShort(reference.current))}
		>
			<TooltipTrigger render={<span className={styles['root']} ref={reference} />}>
				{text}
			</TooltipTrigger>
			<TooltipContent align='start' side='bottom'>
				{text}
			</TooltipContent>
		</Tooltip>
	);
}
