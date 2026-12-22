import { zhTWWebsiteShellMessages } from './website-shell';
import { zhTWWebsiteHomeMessages } from './website-home';
import { zhTWWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { zhTWAgentObservationMessages } from './agent-observation';
import { zhTWAgentStartMessages } from './agent-start';
import { zhTWApplicationRoutingMessages } from './application-routing';
import { zhTWCodeEditorMessages } from './code-editor';

import { zhTWDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { zhTWDesktopMenuMessages } from './desktop-menu';
import { zhTWDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { zhTWDesktopTrayMessages } from './desktop-tray';

import { zhTWDesktopWindowMessages } from './desktop-window';
import { zhTWFileBarMessages } from './file-bar';
import { zhTWFileExplorerMessages } from './file-explorer';
import { zhTWFileOverlayMessages } from './file-overlay';
import { zhTWFileSearchMessages } from './file-search';
import { zhTWFileTimelineMessages } from './file-timeline';
import { zhTWKeyboardShortcutMessages } from './keyboard-shortcuts';
import { zhTWMarkdownPreviewMessages } from './markdown-preview';
import { zhTWProjectedTerminalMessages } from './projected-terminal';
import { zhTWSessionConnectionMessages } from './session-connection';
import { zhTWSessionSwitcherMessages } from './session-switcher';
import { zhTWSourceControlMessages } from './source-control';

import { zhTWTerminalSettingsMessages } from './terminal-settings';
import { zhTWWorkbenchMessages } from './workbench';

export const zhTWMessages = {
	...zhTWWebsiteShellMessages,
	...zhTWWebsiteHomeMessages,
	...zhTWWebsiteDemoMessages,
	...zhTWAgentObservationMessages,
	...zhTWAgentStartMessages,
	...zhTWApplicationRoutingMessages,
	...zhTWCodeEditorMessages,

	...zhTWDesktopDiagnosticsMessages,
	...zhTWDesktopMenuMessages,
	...zhTWDesktopSecureKeyboardEntryMessages,
	...zhTWDesktopTrayMessages,

	...zhTWDesktopWindowMessages,
	...zhTWFileBarMessages,
	...zhTWFileExplorerMessages,
	...zhTWFileOverlayMessages,
	...zhTWFileSearchMessages,
	...zhTWFileTimelineMessages,
	...zhTWKeyboardShortcutMessages,
	...zhTWMarkdownPreviewMessages,
	...zhTWProjectedTerminalMessages,
	...zhTWSessionConnectionMessages,
	...zhTWSessionSwitcherMessages,
	...zhTWSourceControlMessages,

	...zhTWTerminalSettingsMessages,
	...zhTWWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
