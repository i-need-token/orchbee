import { Tooltip, TooltipContent } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { ShownTitle } from '../../hooks/useTitleTooltip';

interface TitleTooltipProps {
	/** The title the tooltip names whole; null while it is closed. */
	readonly shown: ShownTitle | null;
	readonly onClose: () => void;
}

/**
 * The list's one tooltip, which names a title whole under it while its line cuts it short. It keeps
 * the title it named while it closes.
 */
export function TitleTooltip({ onClose, shown }: TitleTooltipProps): ReactNode {
	const [named, setNamed] = useState(shown);
	if (shown !== null && shown !== named) setNamed(shown);
	if (named === null) return null;
	return (
		<Tooltip
			open={shown !== null}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<TooltipContent align='start' anchor={named.title} side='bottom'>
				{named.text}
			</TooltipContent>
		</Tooltip>
	);
}
