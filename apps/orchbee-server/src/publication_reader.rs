//! Who reads the Session's Workbench publication. The capabilities a Client's handshake answer
//! lists decide how much of the projection, and of the event journal beside it, that Client reads.

use orchbee_workbench_protocol::{PanelContent, WebContent, WebContentAddress};

/// Kinds of content that a Client knows only by a capability of their own. Every Client with
/// `workbench-areas` knows terminals and files, which are none of them. A web page that shows a file
/// is of a kind of its own, which only a Client that knows web pages can know.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ContentKinds(u8);

impl ContentKinds {
    /// None of them.
    pub const NONE: Self = Self(0);
    /// `workbench-web-pages`: web pages, and the browser profiles that come with them.
    pub const WEB_PAGES: Self = Self(1);
    /// `workbench-processes`: the pages of ports and processes.
    pub const PROCESSES: Self = Self(1 << 1);
    /// `workbench-usage`: the usage pages.
    pub const USAGE: Self = Self(1 << 2);
    /// `workbench-local-pages`: the web pages that show a file.
    pub const LOCAL_PAGES: Self = Self(1 << 3);

    const EVERY: Self = Self::WEB_PAGES
        .with(Self::PROCESSES)
        .with(Self::USAGE)
        .with(Self::LOCAL_PAGES);

    /// These kinds and those of `other`.
    #[must_use]
    pub const fn with(self, other: Self) -> Self {
        Self(self.0 | other.0)
    }

    /// The kind of `content`; [`Self::NONE`] for a terminal and a file.
    pub(crate) const fn of(content: &PanelContent) -> Self {
        match content {
            PanelContent::Terminal(_) | PanelContent::File(_) => Self::NONE,
            PanelContent::Web(WebContent {
                address: Some(WebContentAddress::File(_)),
                ..
            }) => Self::LOCAL_PAGES,
            PanelContent::Web(_) => Self::WEB_PAGES,
            PanelContent::Processes(_) => Self::PROCESSES,
            PanelContent::Usage(_) => Self::USAGE,
        }
    }

    const fn without(self, other: Self) -> Self {
        Self(self.0 & !other.0)
    }

    const fn shared_with(self, other: Self) -> Self {
        Self(self.0 & other.0)
    }

    const fn is_empty(self) -> bool {
        self.0 == 0
    }

    /// Every kind a Client cannot know that does not know these: one that knows no web page knows
    /// none that shows a file.
    const fn all_unknown(self) -> Self {
        if self.shared_with(Self::WEB_PAGES).is_empty() {
            self
        } else {
            self.with(Self::LOCAL_PAGES)
        }
    }
}

/// Who reads a snapshot or publication.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PublicationReader {
    /// A Client that knows every kind of content, which reads all of it.
    Full,
    /// A Client that reads `workbench-areas` and does not know these kinds, one at least, which
    /// reads it without their contents.
    Without(ContentKinds),
    /// A Client without `workbench-areas`, which reads each Workspace's first Area of Tabs alone
    /// and each Panel as its first terminal, without the contents of any kind.
    WithoutAreas,
}

impl PublicationReader {
    /// The reader of a Client whose handshake answer lists `workbench-areas` when `areas` and the
    /// capabilities of the kinds in `known`.
    #[must_use]
    pub const fn of(areas: bool, known: ContentKinds) -> Self {
        let unknown = ContentKinds::EVERY.without(known);
        if !areas {
            Self::WithoutAreas
        } else if unknown.is_empty() {
            Self::Full
        } else {
            Self::Without(unknown)
        }
    }

    /// Whether the reader's Client knows web pages.
    #[must_use]
    pub const fn reads_web_pages(self) -> bool {
        self.reads_kinds(ContentKinds::WEB_PAGES)
    }

    /// Whether the reader's Client knows contents of the kind of `content`. One without
    /// `workbench-areas` still reads a Panel only as its terminal.
    pub(crate) const fn reads_kind(self, content: &PanelContent) -> bool {
        self.reads_kinds(ContentKinds::of(content))
    }

    /// Whether the reader's Client knows every kind in `kinds`.
    pub(crate) const fn reads_kinds(self, kinds: ContentKinds) -> bool {
        kinds.shared_with(self.unknown()).is_empty()
    }

    const fn unknown(self) -> ContentKinds {
        match self {
            Self::Full => ContentKinds::NONE,
            Self::Without(kinds) => kinds.all_unknown(),
            Self::WithoutAreas => ContentKinds::EVERY,
        }
    }
}

/// A set of readers.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct PublicationReaders(u32);

impl PublicationReaders {
    pub(crate) const NONE: Self = Self(0);
    pub(crate) const EVERY: Self = Self(u32::MAX);

    const fn of(reader: PublicationReader) -> Self {
        Self(match reader {
            PublicationReader::WithoutAreas => 1 << (ContentKinds::EVERY.0 + 1),
            reader => 1 << reader.unknown().0,
        })
    }

    pub(crate) const fn with(self, others: Self) -> Self {
        Self(self.0 | others.0)
    }

    pub(crate) const fn without(self, others: Self) -> Self {
        Self(self.0 & !others.0)
    }

    pub(crate) const fn contains(self, reader: PublicationReader) -> bool {
        self.0 & Self::of(reader).0 != 0
    }
}

/// Readers that read the same part of a projection, and one of them to derive it for.
#[derive(Clone, Copy, Debug)]
pub(crate) struct PartialReading {
    pub(crate) reader: PublicationReader,
    pub(crate) readers: PublicationReaders,
}

/// The readings that can be less than all of a projection whose contents are of the kinds `held`,
/// each with a reader at least. Clients that differ only in a kind it does not hold read the same,
/// so a kind costs a commit nothing while no page of it is open.
pub(crate) fn partial_readings(held: ContentKinds) -> Vec<PartialReading> {
    let combinations = || (1..=ContentKinds::EVERY.0).map(ContentKinds);
    combinations()
        .filter(|missed| missed.without(held).is_empty())
        .map(|missed| PartialReading {
            reader: PublicationReader::Without(missed),
            readers: combinations()
                .filter(|unknown| unknown.all_unknown().shared_with(held) == missed)
                .fold(PublicationReaders::NONE, |readers, unknown| {
                    readers.with(PublicationReaders::of(PublicationReader::Without(unknown)))
                }),
        })
        .filter(|reading| reading.readers != PublicationReaders::NONE)
        .chain(std::iter::once(PartialReading {
            reader: PublicationReader::WithoutAreas,
            readers: PublicationReaders::of(PublicationReader::WithoutAreas),
        }))
        .collect()
}
