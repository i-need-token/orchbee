import type { Activation } from '../../activation';
import { activateFeatures } from './components/features/activateFeatures';
import { activateInstall } from './components/install/activateInstall';
import { activatePalettePreview } from './components/palette-preview/activatePalettePreview';
import { activateStory } from './components/story/activateStory';

// The home page's sections that need script, in page order. A section's activation module lives
// beside its component and is added here.
export const homePageActivations: readonly Activation[] = [
	activateStory,
	activateFeatures,
	activateInstall,
	activatePalettePreview,
];
