import type { Activation } from './activation';
import { activateCopyButtons } from './components/copy-button/activateCopyButtons';
import { activateDownloadDialog } from './components/download-dialog/activateDownloadDialog';
import { activateDownloadOptions } from './components/download-options/activateDownloadOptions';
import { homePageActivations } from './components/home-page/activations';
import { activateLanguageMenu } from './components/language-menu/activateLanguageMenu';
import { activateLattice } from './components/lattice/activateLattice';
import { activateLanguageLinks } from './language-link/activateLanguageLinks';
import { activateReveal } from './components/page-shell/activateReveal';
import { activateSiteHeader } from './components/site-header/activateSiteHeader';

// Everything the static pages need from script, in the order it runs. The page chrome comes first;
// each page owns its own list, so a section added to one page never edits this file.
export const activations: readonly Activation[] = [
	activateSiteHeader,
	// The dialog opens on the platform the download options choose, so they activate first.
	activateDownloadOptions,
	activateDownloadDialog,
	activateLanguageLinks,
	activateLanguageMenu,
	activateLattice,
	activateReveal,
	activateCopyButtons,
	...homePageActivations,
];
