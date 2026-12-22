import { ptPTWebsiteShellMessages } from './website-shell';
import { ptPTWebsiteHomeMessages } from './website-home';
import { ptPTWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { ptPTAgentObservationMessages } from './agent-observation';
import { ptPTAgentStartMessages } from './agent-start';
import { ptPTApplicationRoutingMessages } from './application-routing';
import { ptPTCodeEditorMessages } from './code-editor';

import { ptPTDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { ptPTDesktopMenuMessages } from './desktop-menu';
import { ptPTDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { ptPTDesktopTrayMessages } from './desktop-tray';

import { ptPTDesktopWindowMessages } from './desktop-window';
import { ptPTFileBarMessages } from './file-bar';
import { ptPTFileExplorerMessages } from './file-explorer';
import { ptPTFileOverlayMessages } from './file-overlay';
import { ptPTFileSearchMessages } from './file-search';
import { ptPTFileTimelineMessages } from './file-timeline';
import { ptPTKeyboardShortcutMessages } from './keyboard-shortcuts';
import { ptPTMarkdownPreviewMessages } from './markdown-preview';
import { ptPTProjectedTerminalMessages } from './projected-terminal';
import { ptPTSessionConnectionMessages } from './session-connection';
import { ptPTSessionSwitcherMessages } from './session-switcher';
import { ptPTSourceControlMessages } from './source-control';

import { ptPTTerminalSettingsMessages } from './terminal-settings';
import { ptPTWorkbenchMessages } from './workbench';

export const ptPTMessages = {
	...ptPTWebsiteShellMessages,
	...ptPTWebsiteHomeMessages,
	...ptPTWebsiteDemoMessages,
	...ptPTAgentObservationMessages,
	...ptPTAgentStartMessages,
	...ptPTApplicationRoutingMessages,
	...ptPTCodeEditorMessages,

	...ptPTDesktopDiagnosticsMessages,
	...ptPTDesktopMenuMessages,
	...ptPTDesktopSecureKeyboardEntryMessages,
	...ptPTDesktopTrayMessages,

	...ptPTDesktopWindowMessages,
	...ptPTFileBarMessages,
	...ptPTFileExplorerMessages,
	...ptPTFileOverlayMessages,
	...ptPTFileSearchMessages,
	...ptPTFileTimelineMessages,
	...ptPTKeyboardShortcutMessages,
	...ptPTMarkdownPreviewMessages,
	...ptPTProjectedTerminalMessages,
	...ptPTSessionConnectionMessages,
	...ptPTSessionSwitcherMessages,
	...ptPTSourceControlMessages,

	...ptPTTerminalSettingsMessages,
	...ptPTWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
