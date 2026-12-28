import {
	agentConversationPreviewMessages,
	projectedTerminalMessages,
	resolveOrchbeeLocale,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { TranscriptWorkerClient } from '../agent-transcripts';
import { loadCodeEditor, prefetchCodeEditor } from '../code-editor';
import { loadMarkdownPreview, markdownLinkTarget } from '../markdown-preview';
import { registerTerminalProductFonts } from '../workbench-client';
import { ConversationPreview } from './components/conversation-preview/ConversationPreview';
import { CoverageScan } from './CoverageScan';
import { OpenedTranscript, type PreviewMessagePorts } from './OpenedTranscript';
import { PreviewNotice } from './PreviewNotice';
import { PreviewReadings } from './PreviewReadings';
import { PreviewReplay } from './PreviewReplay';
import { PreviewScenarios } from './PreviewScenarios';
import { PreviewSettings } from './PreviewSettings';
import { TranscriptLibrary } from './TranscriptLibrary';

/** A link a message gives that the page opens, in the browser: a web address. */
const WEB_ADDRESS = /^https?:\/\//iu;
/** The platforms that write keys as Apple's do. */
const APPLE_PLATFORM = /^(?:Mac|iPhone|iPad|iPod)/u;

/**
 * Starts the page that shows Agent records a person picks on this computer as conversations, which
 * only the development server serves. What it reads stays in the page.
 */
export function startConversationPreview(view: Window): void {
	const { document, navigator } = view;
	const container = document.querySelector('#root');
	if (container === null) return;
	// A status line draws symbols that only the terminals' own face holds.
	registerTerminalProductFonts(document);
	const locale = resolveOrchbeeLocale(navigator.languages);
	const settings = new PreviewSettings(document.documentElement, {
		hidden: false,
		internalSteps: false,
		locale,
		theme: view.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
		touch: false,
		width: 760,
	});
	const client = new TranscriptWorkerClient();
	const readings = new PreviewReadings(view);
	const stopReadings = readings.start();
	const library = new TranscriptLibrary(client);
	const notice = new PreviewNotice(view);
	const copy = async (text: string, failed: MessageDescriptor): Promise<boolean> => {
		try {
			await view.navigator.clipboard.writeText(text);
			return true;
		} catch {
			notice.say(failed);
			return false;
		}
	};
	const openAddress = (url: string): void => {
		view.open(url, '_blank', 'noopener,noreferrer');
	};
	const messagePorts: PreviewMessagePorts = {
		copyAddress: (address) => copy(address, projectedTerminalMessages.linkCopyFailed),
		// A record names files of the computer it was written on, so a path is copied as it stands.
		copyPath: (path) => () => copy(path, agentConversationPreviewMessages.pathCopyFailed),
		// The code editor keeps the language the page first loaded it in.
		highlight: (code, language) =>
			loadCodeEditor(locale).then((runtime) => runtime.tokenizeCode(code, language, runtime)),
		// The page reads no files, so a file the person opens says so instead of doing nothing.
		openFile: () => notice.say(agentConversationPreviewMessages.fileLinkUnopenable),
		openInBrowser: openAddress,
		openLink: (href) => {
			if (WEB_ADDRESS.test(href)) openAddress(href);
			else if (markdownLinkTarget(href).kind === 'path')
				notice.say(agentConversationPreviewMessages.fileLinkUnopenable);
		},
		revealFile: () => notice.say(agentConversationPreviewMessages.fileLinkUnopenable),
		shortcutPlatform: APPLE_PLATFORM.test(navigator.platform) ? 'apple' : 'standard',
	};
	const opened = new OpenedTranscript(client, library, readings, messagePorts);
	const scan = new CoverageScan(library, view);
	const replay = new PreviewReplay(view, opened);
	const scenarios = new PreviewScenarios(view, messagePorts, notice);
	const stopFollowing = scenarios.followRecord(opened, replay);
	// A conversation's messages need the Markdown chunk and their code the code editor. Both load
	// while the page waits for a pick, so neither holds up the first conversation or its scrolling.
	prefetchCodeEditor(locale);
	const loadMarkdown = (): void => {
		// A failed load stays silent here; the view reports its own when it needs the chunk.
		loadMarkdownPreview().catch(() => undefined);
	};
	if (typeof view.requestIdleCallback === 'function') view.requestIdleCallback(loadMarkdown);
	else view.setTimeout(loadMarkdown, 0);
	view.addEventListener(
		'pagehide',
		() => {
			stopReadings();
			scan.cancel();
			replay.stop();
			stopFollowing();
			scenarios.leave();
			notice.stop();
			client.dispose();
		},
		{ once: true },
	);
	createRoot(container).render(
		createElement(ConversationPreview, {
			library,
			notice,
			opened,
			readings,
			replay,
			scan,
			scenarios,
			settings,
		}),
	);
}
