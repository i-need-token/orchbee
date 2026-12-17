//! Why a Workbench contract value or document is refused, whichever module refuses it.
use std::fmt;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ContractError {
    EncodedValueTooLarge { actual: usize, maximum: usize },
    InvalidDocument,
    WrongDocumentKind,
}

impl fmt::Display for ContractError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EncodedValueTooLarge { actual, maximum } => {
                write!(
                    formatter,
                    "encoded value uses {actual} bytes; maximum is {maximum}"
                )
            }
            Self::InvalidDocument => formatter.write_str("invalid Workbench contract document"),
            Self::WrongDocumentKind => formatter.write_str("unexpected Workbench document kind"),
        }
    }
}

impl std::error::Error for ContractError {}
