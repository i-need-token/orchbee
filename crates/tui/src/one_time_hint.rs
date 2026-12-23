//! The two hints that show by themselves once on a computer: that Orchbee also has a desktop app, and
//! that a star on GitHub helps it. Each leads to one web page, which Settings › About and the action
//! menu open at any time.

// module-layer: values

/// A hint that shows by itself once, and the page it leads to.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OneTimeHint {
    /// Orchbee also has a desktop app.
    DesktopApp,
    /// A star on GitHub helps others find Orchbee.
    Star,
}

impl OneTimeHint {
    /// The page the hint leads to. No address says where a visitor came from.
    pub(crate) const fn address(self) -> &'static str {
        match self {
            Self::DesktopApp => "https://orchbee.com/#install",
            Self::Star => "https://github.com/i-need-token/orchbee",
        }
    }
}
