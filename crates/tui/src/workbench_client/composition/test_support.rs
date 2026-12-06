//! The composition as the driver of the Workbench Client's scenario bodies: a host's tests pass
//! their composed Client to a body in `ui::test_support` while their fake Server plays the
//! Server's half.

use super::{ClientBackend, ClientHost, Geometry, WorkbenchClient, ui};

impl<H: ClientHost> ui::test_support::ComposedClient for WorkbenchClient<H> {
    fn ui(&self) -> &ui::WorkbenchClientUi {
        match &self.backend {
            ClientBackend::Native(native) => native,
        }
    }
    fn ui_mut(&mut self) -> &mut ui::WorkbenchClientUi {
        match &mut self.backend {
            ClientBackend::Native(native) => native,
        }
    }
    fn connected(&self) -> bool {
        self.connection.is_some()
    }
    fn observe_geometry(&mut self, geometry: Geometry) {
        WorkbenchClient::observe_geometry(self, geometry);
    }
    fn startup_draw_ready(&mut self) -> bool {
        WorkbenchClient::startup_draw_ready(self)
    }
    fn client_control(&self) -> Option<&ui::control_steps::ClientControl> {
        self.client_control.as_ref()
    }
}
