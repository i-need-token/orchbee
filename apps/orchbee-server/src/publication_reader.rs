//! Who reads the Session's Workbench publication. The capabilities a Client's handshake answer
//! lists decide how much of the projection, and of the event journal beside it, that Client reads.

/// Who reads a snapshot or publication.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub enum PublicationReader {
    /// A Client that reads `workbench-web-pages`, which reads all of it.
    Full,
    /// A Client that reads `workbench-areas` but not `workbench-web-pages`, which reads it without
    /// web pages and browser profiles.
    WithoutPages,
    /// A Client without `workbench-areas`, which reads each Workspace's first Area of Tabs alone
    /// and each Panel as its first terminal, of the projection without web pages.
    WithoutAreas,
}

impl PublicationReader {
    /// The readers that read less than all of a projection.
    pub(crate) const PARTIAL: [Self; 2] = [Self::WithoutPages, Self::WithoutAreas];

    /// The reader of a Client whose handshake answer lists `workbench-areas` when `areas` and
    /// `workbench-web-pages` when `web_pages`.
    #[must_use]
    pub const fn of(areas: bool, web_pages: bool) -> Self {
        match (areas, web_pages) {
            (true, true) => Self::Full,
            (true, false) => Self::WithoutPages,
            (false, _) => Self::WithoutAreas,
        }
    }
}
