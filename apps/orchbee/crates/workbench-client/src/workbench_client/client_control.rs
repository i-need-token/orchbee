//! The native run behind [`orchbee_tui::workbench_client::client_control`]'s control port. It
//! re-exports the control values its lane and the Client's composition name.

// module-layer: workflow

pub(super) mod lane;

pub(super) use orchbee_tui::workbench_client::client_control::{
    ClientControlOrigin, ClientControlRun, CommandCompletion, ControlHandoff,
};
use orchbee_tui::workbench_client::client_control::{
    CommandFailure, Delivery, LayoutCompletion, Sample, Shared,
};
