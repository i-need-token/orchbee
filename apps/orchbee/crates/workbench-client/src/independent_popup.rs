//! The native run behind [`orchbee_tui::independent_popup`]'s popup port. It re-exports the
//! popup values its lane and the Client's lane origin name.

// module-layer: workflow

pub(crate) mod lane;

use orchbee_client_server_protocol::Geometry;
use orchbee_tui::independent_popup::{Input, InputQueue, Latest, Phase, PopupSpec};
pub(crate) use orchbee_tui::independent_popup::{PopupLaunch, PopupOrigin, PopupRun};
use orchbee_workbench_protocol::ClientViewControlReason as Reason;
