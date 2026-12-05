//! Appearance facts observed from the outer host terminal; probing stays with
//! `terminal_host_appearance`.

// module-layer: values

/// The outer host's observed background polarity, independent of the System theme fallback.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum HostAppearance {
    Dark,
    Light,
    #[default]
    Unknown,
}

/// Colors captured from the outer terminal, never from a retained child frame.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct HostColors {
    pub foreground: Option<u32>,
    pub background: Option<u32>,
    pub cursor: Option<u32>,
    pub palette: [Option<u32>; 16],
}
