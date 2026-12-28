import { useEffect, useState } from 'react';

import type { AgentConversationViewPorts } from '../../../../../../../../../agent-conversation-view-ports';
import { usePictureAddress } from '../../../../../../../hooks/usePictureAddress';
import type { ComposerAttachmentItem } from '../../../types/composer-parts';
import { smallPicture } from '../utils/smallPicture';

/**
 * An address of a small picture of an image among the next message's files: the one it came with,
 * else one drawn from what the person pasted or dropped, else the image where the Agent's computer
 * has it. Null until there is one, for any other file, and where the image does not draw.
 */
export function useAttachmentPicture(
	{ attachment, file, kind, picture }: PictureSource,
	readImage: AgentConversationViewPorts['readImage'],
): string | null {
	const [drawn, setDrawn] = useState<{
		readonly of: string | File;
		readonly picture: Blob;
	} | null>(null);
	const path = attachment?.path ?? null;
	const from = kind === 'image' && picture === null ? (file ?? path) : null;
	useEffect(() => {
		if (from === null) return undefined;
		let wanted = true;
		const draw = async (): Promise<Blob | null> => {
			if (typeof from !== 'string') return smallPicture(from);
			const content = await readImage?.(from, 'person');
			return content?.kind === 'picture' ? content.picture : null;
		};
		draw().then(
			(made) => {
				if (wanted && made !== null) setDrawn({ of: from, picture: made });
			},
			// An image that does not draw shows as any other file does.
			() => undefined,
		);
		return () => {
			wanted = false;
		};
	}, [from, readImage]);
	const address = usePictureAddress(drawn !== null && drawn.of === from ? drawn.picture : null);
	return picture ?? address;
}

/** What a small picture is drawn from. */
interface PictureSource extends Pick<ComposerAttachmentItem, 'file' | 'kind' | 'picture'> {
	readonly attachment: { readonly path: string | null } | null;
}
