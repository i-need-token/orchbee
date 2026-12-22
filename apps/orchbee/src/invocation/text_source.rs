//! Where a command reads the text it submits: an argument, or the one source it declares.

/// The text a command submits, as its command line gives it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum TextSource {
    Argument(String),
    /// A named file, read once when the command runs.
    File(String),
    Stdin,
}
