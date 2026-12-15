//! The native run behind [`orchbee_tui::read_only_view`]'s port. It re-exports the values its lane
//! and the Client's lane origin name.

// module-layer: workflow

pub(crate) mod lane;

pub(crate) use orchbee_tui::read_only_view::{
    ReadOnlyLatest, ReadOnlyLaunch, ReadOnlyRun, ReadOnlyTarget, ReadOnlyViewOrigin,
};
