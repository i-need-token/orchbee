import { useEffect, useState } from 'react';

import type { AgentConversationViewPorts } from '../../../../../../../../../agent-conversation-view-ports';
import type { ComposerAttachmentItem } from '../../../types/composer-parts';
import { smallPicture } from '../utils/smallPicture';

/**
 * A small picture of an image among the next message's files, as a `data:` URL: the one it came
 * with, else one drawn from what the person pasted or dropped, else the image where the Agent's
 * computer has it. Null until there is one, for any other file, and where the image does not draw.
 */
export function useAttachmentPicture(
	{ attachment, file, kind, picture }: PictureSource,
	readImage: AgentConversationViewPorts['readImage'],
): string | null {
	const [drawn, setDrawn] = useState<{ readonly of: string | File; readonly url: string } | null>(
		null,
	);
	const path = attachment?.path ?? null;
	const from = kind === 'image' && picture === null ? (file ?? path) : null;
	useEffect(() => {
		if (from === null) return undefined;
		let wanted = true;
		const draw = async (): Promise<string | null> => {
			if (typeof from !== 'string') return smallPicture(from);
			const content = await readImage?.(from, 'person');
			return content?.kind === 'read' ? content.text : null;
		};
		draw().then(
			(url) => {
				if (wanted && url !== null) setDrawn({ of: from, url });
			},
			// An image that does not draw shows as any other file does.
			() => undefined,
		);
		return () => {
			wanted = false;
		};
	}, [from, readImage]);
	if (picture !== null) return picture;
	return drawn !== null && drawn.of === from ? drawn.url : null;
}

/** What a small picture is drawn from. */
interface PictureSource extends Pick<ComposerAttachmentItem, 'file' | 'kind' | 'picture'> {
	readonly attachment: { readonly path: string | null } | null;
}
