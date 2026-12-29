import type { MessageDescriptor } from 'react-intl';
import { describe, expect, it } from 'vitest';

import { enUSMessages } from '../../locales';
import { agentConversationMessages } from '../agent-conversation';
import { agentConversationComposerMessages } from '../agent-conversation-composer';
import { agentConversationNavigationMessages } from '../agent-conversation-navigation';
import { agentConversationPreviewMessages } from '../agent-conversation-preview';
import { agentConversationPageMessages } from '../agent-conversation-page';
import { agentConversationRequestsMessages } from '../agent-conversation-requests';
import { agentObservationMessages } from '../agent-observation';
import { agentStartMessages } from '../agent-start';
import { applicationRoutingMessages } from '../application-routing';
import { codeEditorMessages } from '../code-editor';

import { desktopDiagnosticsMessages } from '../desktop-diagnostics';
import { desktopMenuMessages } from '../desktop-menu';
import { desktopSecureKeyboardEntryMessages } from '../desktop-secure-keyboard-entry';
import { desktopTrayMessages } from '../desktop-tray';

import { desktopWindowMessages } from '../desktop-window';
import { fileBarMessages } from '../file-bar';
import { fileExplorerMessages } from '../file-explorer';
import { fileOverlayMessages } from '../file-overlay';
import { fileSearchMessages } from '../file-search';
import { fileTimelineMessages } from '../file-timeline';
import { gitGraphMessages } from '../git-graph';
import { gitGraphOperationsMessages } from '../git-graph-operations';
import { keyboardShortcutMessages } from '../keyboard-shortcuts';
import { markdownPreviewMessages } from '../markdown-preview';
import { navigationIconMessages, navigationIconSymbolMessages } from '../navigation-icon';
import { processesPageMessages } from '../processes-page';
import { projectedTerminalMessages } from '../projected-terminal';
import { releaseNotesMessages } from '../release-notes';
import { sessionConnectionMessages, sessionPathRefusalMessages } from '../session-connection';
import { sessionSwitcherMessages } from '../session-switcher';
import { sourceControlMessages } from '../source-control';

import { terminalSettingsMessages } from '../terminal-settings';
import { usagePageMessages } from '../usage-page';
import { webPageMessages } from '../web-pages';
import { websiteDemoMessages } from '../website-demo';
import { websiteHomeMessages } from '../website-home';
import { websiteShellMessages } from '../website-shell';
import { workbenchMessages } from '../workbench';
import { workbenchTabMessages } from '../workbench-tabs';

const descriptorCollections: readonly (readonly [
	owner: string,
	descriptors: Readonly<Record<string, MessageDescriptor>>,
])[] = [
	['agent conversation', agentConversationMessages],
	['agent conversation composer', agentConversationComposerMessages],
	['agent conversation navigation', agentConversationNavigationMessages],
	['agent conversation preview', agentConversationPreviewMessages],
	['agent conversation page', agentConversationPageMessages],
	['agent conversation requests', agentConversationRequestsMessages],
	['agent observation', agentObservationMessages],
	['agent start', agentStartMessages],
	['application routing', applicationRoutingMessages],
	['code editor', codeEditorMessages],

	['Desktop diagnostics', desktopDiagnosticsMessages],
	['Desktop menu', desktopMenuMessages],
	['Desktop Secure Keyboard Entry', desktopSecureKeyboardEntryMessages],
	['Desktop tray', desktopTrayMessages],

	['Desktop window', desktopWindowMessages],
	['File Bar', fileBarMessages],
	['File Explorer', fileExplorerMessages],
	['file overlay', fileOverlayMessages],
	['file search', fileSearchMessages],
	['file timeline', fileTimelineMessages],
	['git graph', gitGraphMessages],
	['git graph operations', gitGraphOperationsMessages],
	['keyboard shortcuts', keyboardShortcutMessages],
	['Markdown preview', markdownPreviewMessages],
	['navigation icons', navigationIconMessages],
	['navigation icon symbols', navigationIconSymbolMessages],
	['ports and processes', processesPageMessages],
	['projected terminal', projectedTerminalMessages],
	['release notes', releaseNotesMessages],
	['Session connection', sessionConnectionMessages],
	['Session path refusal', sessionPathRefusalMessages],
	['Session switcher', sessionSwitcherMessages],
	['Source Control', sourceControlMessages],

	['terminal settings', terminalSettingsMessages],
	['usage', usagePageMessages],
	['web pages', webPageMessages],
	['website demo', websiteDemoMessages],
	['website home', websiteHomeMessages],
	['website shell', websiteShellMessages],
	['Workbench', workbenchMessages],
	['Workbench tabs', workbenchTabMessages],
];

describe('Orchbee message descriptors', () => {
	it('uses canonical English defaults for every descriptor', () => {
		for (const [owner, descriptors] of descriptorCollections) {
			for (const descriptor of Object.values(descriptors)) {
				const messageId = descriptor.id;
				if (typeof messageId !== 'string') {
					throw new TypeError(`${owner} contains a descriptor without a string ID`);
				}
				if (!Object.hasOwn(enUSMessages, messageId)) {
					throw new Error(`${owner} descriptor ${messageId} is absent from the English catalog`);
				}
				expect(descriptor.defaultMessage).toBe(
					enUSMessages[messageId as keyof typeof enUSMessages],
				);
			}
		}
	});

	it('assigns every descriptor ID to one owner', () => {
		const duplicateAssignments: {
			readonly messageId: string;
			readonly owner: string;
			readonly previousOwner: string;
		}[] = [];
		const ownersByMessageId = new Map<string, string>();
		for (const [owner, descriptors] of descriptorCollections) {
			for (const descriptor of Object.values(descriptors)) {
				const messageId = descriptor.id;
				if (typeof messageId !== 'string') continue;
				const previousOwner = ownersByMessageId.get(messageId);
				if (previousOwner !== undefined) {
					duplicateAssignments.push({ messageId, owner, previousOwner });
					continue;
				}
				ownersByMessageId.set(messageId, owner);
			}
		}
		expect(duplicateAssignments).toEqual([]);
	});

	it('ships no translator description', () => {
		// The Vitest configuration loads each group as the package build ships it.
		const described = descriptorCollections.flatMap(([owner, descriptors]) =>
			Object.values(descriptors)
				.filter((descriptor) => 'description' in descriptor)
				.map((descriptor) => `${owner} ${String(descriptor.id)}`),
		);
		expect(described).toEqual([]);
	});
});
