//! Who reads the Session's Workbench publication. The capabilities a Client's handshake answer
//! lists decide how much of the projection, and of the event journal beside it, that Client reads.

use orchbee_workbench_protocol::PanelContent;

/// Who reads a snapshot or publication.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub enum PublicationReader {
    /// A Client that reads `workbench-web-pages` and `workbench-processes`, which reads all of it.
    Full,
    /// A Client that reads `workbench-web-pages` but not `workbench-processes`, which reads it
    /// without the pages of ports and processes.
    WithoutProcesses,
    /// A Client that reads `workbench-processes` but not `workbench-web-pages`, which reads it
    /// without web pages and browser profiles.
    WithoutPages,
    /// A Client that reads `workbench-areas` and neither of those, which reads what the two before
    /// both read.
    TerminalsAndFiles,
    /// A Client without `workbench-areas`, which reads each Workspace's first Area of Tabs alone
    /// and each Panel as its first terminal, of what [`Self::TerminalsAndFiles`] reads.
    WithoutAreas,
}

impl PublicationReader {
    /// The readers that read less than all of a projection.
    pub(crate) const PARTIAL: [Self; 4] = [
        Self::WithoutProcesses,
        Self::WithoutPages,
        Self::TerminalsAndFiles,
        Self::WithoutAreas,
    ];

    /// The reader of a Client whose handshake answer lists `workbench-areas` when `areas`,
    /// `workbench-web-pages` when `web_pages` and `workbench-processes` when `processes`.
    #[must_use]
    pub const fn of(areas: bool, web_pages: bool, processes: bool) -> Self {
        match (areas, web_pages, processes) {
            (true, true, true) => Self::Full,
            (true, true, false) => Self::WithoutProcesses,
            (true, false, true) => Self::WithoutPages,
            (true, false, false) => Self::TerminalsAndFiles,
            (false, _, _) => Self::WithoutAreas,
        }
    }

    pub(crate) const fn reads_web_pages(self) -> bool {
        matches!(self, Self::Full | Self::WithoutProcesses)
    }

    /// Whether the reader's Client knows contents of the kind of `content`. One without
    /// `workbench-areas` still reads a Panel only as its terminal.
    pub(crate) const fn reads_kind(self, content: &PanelContent) -> bool {
        match content {
            PanelContent::Terminal(_) | PanelContent::File(_) => true,
            PanelContent::Web(_) => self.reads_web_pages(),
            PanelContent::Processes(_) => matches!(self, Self::Full | Self::WithoutPages),
        }
    }
}
