/**
 * The surface a tree stands on, whose color its sticky rows paint so that the rows beneath them stay
 * out of sight: the window's ground, as in the File Bar; a Panel's sheet; or a popup.
 */
export type VirtualTreeSurface = 'ground' | 'sheet' | 'popup';
