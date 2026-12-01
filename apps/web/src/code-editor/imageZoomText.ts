import { codeEditorMessages, type IntlShape } from '@orchbee/i18n';

import type { ImageViewerScale } from './ImageViewer';

/** The scale an image shows at, as VS Code's image preview writes it. */
export function imageZoomText(intl: IntlShape, scale: ImageViewerScale): string {
	return intl.formatMessage(codeEditorMessages.imageZoom, {
		percent:
			scale === 'fit' ? '' : intl.formatNumber(Math.round(scale * 100), { useGrouping: false }),
		scale: scale === 'fit' ? 'fit' : 'zoomed',
	});
}
