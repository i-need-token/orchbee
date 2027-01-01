import { frFRWebsiteShellMessages } from './website-shell';
import { frFRWebsiteHomeMessages } from './website-home';
import { frFRWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { frFRAgentConversationMessages } from './agent-conversation';
import { frFRAgentConversationComposerMessages } from './agent-conversation-composer';
import { frFRAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { frFRAgentConversationPageMessages } from './agent-conversation-page';
import { frFRAgentConversationRequestsMessages } from './agent-conversation-requests';
import { frFRNavigationIconMessages } from './navigation-icon';
import { frFRReleaseNotesMessages } from './release-notes';
import { frFRUsagePageMessages } from './usage-page';
import { frFRAgentObservationMessages } from './agent-observation';
import { frFRAgentStartMessages } from './agent-start';
import { frFRApplicationRoutingMessages } from './application-routing';
import { frFRCodeEditorMessages } from './code-editor';

import { frFRDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { frFRDesktopMenuMessages } from './desktop-menu';
import { frFRDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { frFRDesktopTrayMessages } from './desktop-tray';

import { frFRDesktopWindowMessages } from './desktop-window';
import { frFRFileBarMessages } from './file-bar';
import { frFRFileExplorerMessages } from './file-explorer';
import { frFRFileOverlayMessages } from './file-overlay';
import { frFRFileSearchMessages } from './file-search';
import { frFRFileTimelineMessages } from './file-timeline';
import { frFRGitGraphMessages } from './git-graph';
import { frFRGitGraphOperationsMessages } from './git-graph-operations';
import { frFRKeyboardShortcutMessages } from './keyboard-shortcuts';
import { frFRMarkdownPreviewMessages } from './markdown-preview';
import { frFRProcessesPageMessages } from './processes-page';
import { frFRProjectedTerminalMessages } from './projected-terminal';
import { frFRSessionConnectionMessages } from './session-connection';
import { frFRSessionSwitcherMessages } from './session-switcher';
import { frFRSourceControlMessages } from './source-control';

import { frFRTerminalSettingsMessages } from './terminal-settings';
import { frFRWebPagesMessages } from './web-pages';
import { frFRWorkbenchMessages } from './workbench';

export const frFRMessages = {
	...frFRUsagePageMessages,
	...frFRReleaseNotesMessages,
	...frFRNavigationIconMessages,
	...frFRAgentConversationRequestsMessages,
	...frFRAgentConversationPageMessages,
	...frFRAgentConversationNavigationMessages,
	...frFRAgentConversationComposerMessages,
	...frFRAgentConversationMessages,
	...frFRWebsiteShellMessages,
	...frFRWebsiteHomeMessages,
	...frFRWebsiteDemoMessages,
	...frFRAgentObservationMessages,
	...frFRAgentStartMessages,
	...frFRApplicationRoutingMessages,
	...frFRCodeEditorMessages,

	...frFRDesktopDiagnosticsMessages,
	...frFRDesktopMenuMessages,
	...frFRDesktopSecureKeyboardEntryMessages,
	...frFRDesktopTrayMessages,

	...frFRDesktopWindowMessages,
	...frFRFileBarMessages,
	...frFRFileExplorerMessages,
	...frFRFileOverlayMessages,
	...frFRFileSearchMessages,
	...frFRFileTimelineMessages,
	...frFRGitGraphMessages,
	...frFRGitGraphOperationsMessages,
	...frFRKeyboardShortcutMessages,
	...frFRMarkdownPreviewMessages,
	...frFRProcessesPageMessages,
	...frFRProjectedTerminalMessages,
	...frFRSessionConnectionMessages,
	...frFRSessionSwitcherMessages,
	...frFRSourceControlMessages,

	...frFRTerminalSettingsMessages,
	...frFRWebPagesMessages,
	...frFRWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
