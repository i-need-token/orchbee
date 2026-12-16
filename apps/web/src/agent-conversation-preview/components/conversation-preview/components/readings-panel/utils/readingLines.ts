import { agentConversationPreviewMessages, type IntlShape } from '@orchbee/i18n';

import { fileSizeText } from '../../../../../../code-editor';
import type { PreviewReadingsSnapshot } from '../../../../../PreviewReadings';

const MEGABYTE = 1024 * 1024;

/** The readings as the panel shows them and copies them, one to a line; what the browser does not give is left out. */
export function readingLines(intl: IntlShape, snapshot: PreviewReadingsSnapshot): string[] {
	const messages = agentConversationPreviewMessages;
	const milliseconds = (value: number): string => intl.formatNumber(Math.round(value));
	const megabytes = (bytes: number): string =>
		intl.formatNumber(bytes / MEGABYTE, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
	const lines: string[] = [];
	if (snapshot.firstScreenMs !== null) {
		lines.push(
			intl.formatMessage(messages.firstScreen, { ms: milliseconds(snapshot.firstScreenMs) }),
		);
	}
	if (snapshot.fullReading) {
		lines.push(intl.formatMessage(messages.fullReading));
	} else if (snapshot.fullReadMs !== null) {
		lines.push(
			intl.formatMessage(messages.fullRead, {
				seconds: intl.formatNumber(snapshot.fullReadMs / 1000, {
					maximumFractionDigits: 2,
					minimumFractionDigits: 2,
				}),
			}),
		);
	}
	if (snapshot.record !== null) {
		lines.push(
			intl.formatMessage(messages.file, {
				entries: snapshot.record.entries,
				size: fileSizeText(intl, snapshot.record.size),
				turns: snapshot.record.turns,
			}),
		);
	}
	lines.push(intl.formatMessage(messages.rows, { count: snapshot.rows }));
	lines.push(intl.formatMessage(messages.elements, { count: snapshot.elements }));
	if (snapshot.memory !== null) {
		lines.push(
			intl.formatMessage(messages.memory, {
				peak: megabytes(snapshot.memory.peak),
				used: megabytes(snapshot.memory.used),
			}),
		);
	}
	lines.push(
		intl.formatMessage(messages.longTasks, {
			count: snapshot.longTasks,
			ms: milliseconds(snapshot.longestTaskMs),
		}),
	);
	if (snapshot.lastClickMs !== null) {
		lines.push(intl.formatMessage(messages.lastClick, { ms: milliseconds(snapshot.lastClickMs) }));
	}
	if (snapshot.typing !== null) {
		lines.push(
			intl.formatMessage(messages.readingsTyping, {
				count: snapshot.typing.count,
				median: milliseconds(snapshot.typing.medianMs),
				slowest: milliseconds(snapshot.typing.slowestMs),
			}),
		);
	}
	return lines;
}
