import { koKRWebsiteShellMessages } from './website-shell';
import { koKRWebsiteHomeMessages } from './website-home';
import { koKRWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { koKRAgentConversationMessages } from './agent-conversation';
import { koKRAgentConversationComposerMessages } from './agent-conversation-composer';
import { koKRAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { koKRAgentConversationPageMessages } from './agent-conversation-page';
import { koKRAgentConversationRequestsMessages } from './agent-conversation-requests';
import { koKRNavigationIconMessages } from './navigation-icon';
import { koKRReleaseNotesMessages } from './release-notes';
import { koKRUsagePageMessages } from './usage-page';
import { koKRAgentObservationMessages } from './agent-observation';
import { koKRAgentStartMessages } from './agent-start';
import { koKRApplicationRoutingMessages } from './application-routing';
import { koKRCodeEditorMessages } from './code-editor';

import { koKRDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { koKRDesktopMenuMessages } from './desktop-menu';
import { koKRDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { koKRDesktopTrayMessages } from './desktop-tray';

import { koKRDesktopWindowMessages } from './desktop-window';
import { koKRFileBarMessages } from './file-bar';
import { koKRFileExplorerMessages } from './file-explorer';
import { koKRFileOverlayMessages } from './file-overlay';
import { koKRFileSearchMessages } from './file-search';
import { koKRFileTimelineMessages } from './file-timeline';
import { koKRGitGraphMessages } from './git-graph';
import { koKRGitGraphOperationsMessages } from './git-graph-operations';
import { koKRKeyboardShortcutMessages } from './keyboard-shortcuts';
import { koKRMarkdownPreviewMessages } from './markdown-preview';
import { koKRProcessesPageMessages } from './processes-page';
import { koKRProjectedTerminalMessages } from './projected-terminal';
import { koKRSessionConnectionMessages } from './session-connection';
import { koKRSessionSwitcherMessages } from './session-switcher';
import { koKRSourceControlMessages } from './source-control';

import { koKRTerminalSettingsMessages } from './terminal-settings';
import { koKRWebPagesMessages } from './web-pages';
import { koKRWorkbenchMessages } from './workbench';

export const koKRMessages = {
	...koKRUsagePageMessages,
	...koKRReleaseNotesMessages,
	...koKRNavigationIconMessages,
	...koKRAgentConversationRequestsMessages,
	...koKRAgentConversationPageMessages,
	...koKRAgentConversationNavigationMessages,
	...koKRAgentConversationComposerMessages,
	...koKRAgentConversationMessages,
	...koKRWebsiteShellMessages,
	...koKRWebsiteHomeMessages,
	...koKRWebsiteDemoMessages,
	...koKRAgentObservationMessages,
	...koKRAgentStartMessages,
	...koKRApplicationRoutingMessages,
	...koKRCodeEditorMessages,

	...koKRDesktopDiagnosticsMessages,
	...koKRDesktopMenuMessages,
	...koKRDesktopSecureKeyboardEntryMessages,
	...koKRDesktopTrayMessages,

	...koKRDesktopWindowMessages,
	...koKRFileBarMessages,
	...koKRFileExplorerMessages,
	...koKRFileOverlayMessages,
	...koKRFileSearchMessages,
	...koKRFileTimelineMessages,
	...koKRGitGraphMessages,
	...koKRGitGraphOperationsMessages,
	...koKRKeyboardShortcutMessages,
	...koKRMarkdownPreviewMessages,
	...koKRProcessesPageMessages,
	...koKRProjectedTerminalMessages,
	...koKRSessionConnectionMessages,
	...koKRSessionSwitcherMessages,
	...koKRSourceControlMessages,

	...koKRTerminalSettingsMessages,
	...koKRWebPagesMessages,
	...koKRWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
