import { jaJPWebsiteShellMessages } from './website-shell';
import { jaJPWebsiteHomeMessages } from './website-home';
import { jaJPWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { jaJPAgentObservationMessages } from './agent-observation';
import { jaJPAgentStartMessages } from './agent-start';
import { jaJPApplicationRoutingMessages } from './application-routing';
import { jaJPCodeEditorMessages } from './code-editor';

import { jaJPDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { jaJPDesktopMenuMessages } from './desktop-menu';
import { jaJPDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { jaJPDesktopTrayMessages } from './desktop-tray';

import { jaJPDesktopWindowMessages } from './desktop-window';
import { jaJPFileBarMessages } from './file-bar';
import { jaJPFileExplorerMessages } from './file-explorer';
import { jaJPFileOverlayMessages } from './file-overlay';
import { jaJPFileSearchMessages } from './file-search';
import { jaJPFileTimelineMessages } from './file-timeline';
import { jaJPKeyboardShortcutMessages } from './keyboard-shortcuts';
import { jaJPMarkdownPreviewMessages } from './markdown-preview';
import { jaJPProjectedTerminalMessages } from './projected-terminal';
import { jaJPSessionConnectionMessages } from './session-connection';
import { jaJPSessionSwitcherMessages } from './session-switcher';
import { jaJPSourceControlMessages } from './source-control';

import { jaJPTerminalSettingsMessages } from './terminal-settings';
import { jaJPWorkbenchMessages } from './workbench';

export const jaJPMessages = {
	...jaJPWebsiteShellMessages,
	...jaJPWebsiteHomeMessages,
	...jaJPWebsiteDemoMessages,
	...jaJPAgentObservationMessages,
	...jaJPAgentStartMessages,
	...jaJPApplicationRoutingMessages,
	...jaJPCodeEditorMessages,

	...jaJPDesktopDiagnosticsMessages,
	...jaJPDesktopMenuMessages,
	...jaJPDesktopSecureKeyboardEntryMessages,
	...jaJPDesktopTrayMessages,

	...jaJPDesktopWindowMessages,
	...jaJPFileBarMessages,
	...jaJPFileExplorerMessages,
	...jaJPFileOverlayMessages,
	...jaJPFileSearchMessages,
	...jaJPFileTimelineMessages,
	...jaJPKeyboardShortcutMessages,
	...jaJPMarkdownPreviewMessages,
	...jaJPProjectedTerminalMessages,
	...jaJPSessionConnectionMessages,
	...jaJPSessionSwitcherMessages,
	...jaJPSourceControlMessages,

	...jaJPTerminalSettingsMessages,
	...jaJPWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
