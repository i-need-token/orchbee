import { esESWebsiteShellMessages } from './website-shell';
import { esESWebsiteHomeMessages } from './website-home';
import { esESWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { esESAgentConversationMessages } from './agent-conversation';
import { esESAgentConversationComposerMessages } from './agent-conversation-composer';
import { esESAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { esESAgentConversationPageMessages } from './agent-conversation-page';
import { esESAgentConversationRequestsMessages } from './agent-conversation-requests';
import { esESNavigationIconMessages } from './navigation-icon';
import { esESReleaseNotesMessages } from './release-notes';
import { esESUsagePageMessages } from './usage-page';
import { esESAgentObservationMessages } from './agent-observation';
import { esESAgentStartMessages } from './agent-start';
import { esESApplicationRoutingMessages } from './application-routing';
import { esESCodeEditorMessages } from './code-editor';

import { esESDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { esESDesktopMenuMessages } from './desktop-menu';
import { esESDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { esESDesktopTrayMessages } from './desktop-tray';

import { esESDesktopWindowMessages } from './desktop-window';
import { esESFileBarMessages } from './file-bar';
import { esESFileExplorerMessages } from './file-explorer';
import { esESFileOverlayMessages } from './file-overlay';
import { esESFileSearchMessages } from './file-search';
import { esESFileTimelineMessages } from './file-timeline';
import { esESGitGraphMessages } from './git-graph';
import { esESGitGraphOperationsMessages } from './git-graph-operations';
import { esESKeyboardShortcutMessages } from './keyboard-shortcuts';
import { esESMarkdownPreviewMessages } from './markdown-preview';
import { esESProcessesPageMessages } from './processes-page';
import { esESProjectedTerminalMessages } from './projected-terminal';
import { esESSessionConnectionMessages } from './session-connection';
import { esESSessionSwitcherMessages } from './session-switcher';
import { esESSourceControlMessages } from './source-control';

import { esESTerminalSettingsMessages } from './terminal-settings';
import { esESWebPagesMessages } from './web-pages';
import { esESWorkbenchMessages } from './workbench';

export const esESMessages = {
	...esESUsagePageMessages,
	...esESReleaseNotesMessages,
	...esESNavigationIconMessages,
	...esESAgentConversationRequestsMessages,
	...esESAgentConversationPageMessages,
	...esESAgentConversationNavigationMessages,
	...esESAgentConversationComposerMessages,
	...esESAgentConversationMessages,
	...esESWebsiteShellMessages,
	...esESWebsiteHomeMessages,
	...esESWebsiteDemoMessages,
	...esESAgentObservationMessages,
	...esESAgentStartMessages,
	...esESApplicationRoutingMessages,
	...esESCodeEditorMessages,

	...esESDesktopDiagnosticsMessages,
	...esESDesktopMenuMessages,
	...esESDesktopSecureKeyboardEntryMessages,
	...esESDesktopTrayMessages,

	...esESDesktopWindowMessages,
	...esESFileBarMessages,
	...esESFileExplorerMessages,
	...esESFileOverlayMessages,
	...esESFileSearchMessages,
	...esESFileTimelineMessages,
	...esESGitGraphMessages,
	...esESGitGraphOperationsMessages,
	...esESKeyboardShortcutMessages,
	...esESMarkdownPreviewMessages,
	...esESProcessesPageMessages,
	...esESProjectedTerminalMessages,
	...esESSessionConnectionMessages,
	...esESSessionSwitcherMessages,
	...esESSourceControlMessages,

	...esESTerminalSettingsMessages,
	...esESWebPagesMessages,
	...esESWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
