//! The single authority for Orchbee color themes: validated theme data embedded from `themes/`, and
//! the resolver that derives every semantic color role from a theme's palette. It does not choose a
//! theme for a device, quantize colors, compose styles, localize theme names, or render anything.

mod catalog;
mod contrast;
mod grounds;
mod oklab;
mod rgb;
mod roles;
mod theme;

pub use catalog::{orchbee, select, shipped};
pub use grounds::{Fill, Grounds};
pub use rgb::Rgb;
pub use roles::{MACHINE_COLORS, Roles, SelectionAccents, TabGroups, agent_colors};
pub use theme::{
    Canvas, Conversation, PaletteColor, Polarity, Shell, Source, Theme, ThemeFileError,
};
