//! The native host of [`orchbee_tui::workbench_client::connection`]'s worker: the thread that
//! polls it and the transport it runs over. It re-exports the port its run and the Client's
//! composition name.

// module-layer: workflow

pub(super) mod native;

pub(super) use orchbee_tui::workbench_client::connection::{
    ClientConnection, ClientConnectionExit, SessionCarrier, worker,
};
