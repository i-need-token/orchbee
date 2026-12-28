//! Reads and changes the icons a person chose for the Session's Projects and Workspaces. The
//! choices belong to the Session beside its Workbench, not to the Workbench document: they carry a
//! revision of their own, and a Client follows them through one State stream of `current`.
//!
//! A `choose` parses whatever its strings hold, so that the Server refuses a choice it does not
//! keep by name; [`NavigationIconChoice::refusal`] is that rule, and every published choice
//! passes it.
use crate::{
    ContractError, MAXIMUM_PROJECTS, MAXIMUM_WORKSPACES, ProtocolVersion, SessionId,
    WorkbenchProjectId, WorkbenchRequestId, WorkbenchRevision, WorkbenchWorkspaceId,
};
use serde::{Deserialize, Serialize};

/// The most bytes one picture decodes to. A picture drawn into a square of 128 pixels and kept as
/// WebP or PNG stays below it.
pub const MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES: usize = 128 * 1024;
/// The most bytes all pictures of one Session decode to together.
pub const MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES: usize = 2 * 1024 * 1024;
/// The most bytes of the characters an icon shows: two letters with their marks, or one emoji with
/// every part joined to it.
pub const MAXIMUM_NAVIGATION_ICON_LETTERS_BYTES: usize = 64;
/// The most bytes of a symbol's name.
pub const MAXIMUM_NAVIGATION_ICON_SYMBOL_BYTES: usize = 48;
/// The most bytes of a drawn shape's code.
pub const MAXIMUM_NAVIGATION_ICON_SHAPE_BYTES: usize = 32;
/// A `choose` whose picture passes its bound severalfold still parses, so the Server answers it
/// with `image-too-large` instead of dropping the frame.
pub const MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES: usize = 512 * 1024;
/// Every picture of a full Session as its base64 address, and a row for each Project and
/// Workspace.
pub const MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES: usize = 4 * 1024 * 1024;

/// How the address of a picture's data begins. No other media type, encoding or address is kept.
const IMAGE_ADDRESS_PREFIXES: [&str; 2] = ["data:image/png;base64,", "data:image/webp;base64,"];

/// What a person chose an icon to show.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum NavigationIconPicture {
    /// The characters as the person typed them; left out, those of the name.
    Letters {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "super::json_fields::deserialize_present"
        )]
        text: Option<String>,
    },
    /// A symbol by its name in the Client's own set. The Server checks the name's form only, so a
    /// Client may meet a name it does not draw.
    Symbol { symbol: String },
    /// A drawn shape by its code, which says the whole shape to a Client.
    Shape { shape: String },
    /// The person's own picture as the address of its data: `data:image/png;base64,` or
    /// `data:image/webp;base64,`, then base64 with its padding.
    Image { source: String },
}

/// What a person chose for the icon of a Project or a Workspace. A part left out stays automatic.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NavigationIconChoice {
    /// `#` and six lowercase hexadecimal digits.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "super::json_fields::deserialize_present"
    )]
    pub color: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "super::json_fields::deserialize_present"
    )]
    pub picture: Option<NavigationIconPicture>,
}

impl NavigationIconChoice {
    /// Whether it chooses nothing. Choosing nothing removes a choice; none is kept or published.
    pub fn is_empty(&self) -> bool {
        self.color.is_none() && self.picture.is_none()
    }

    /// Why a Server keeps no such choice: `InvalidChoice` or `ImageTooLarge`. `None` for a choice
    /// it keeps.
    pub fn refusal(&self) -> Option<NavigationIconsFailure> {
        if self.color.as_deref().is_some_and(|text| !rgb_color(text)) {
            return Some(NavigationIconsFailure::InvalidChoice);
        }
        let kept = match &self.picture {
            None => true,
            Some(NavigationIconPicture::Letters { text }) => text.as_deref().is_none_or(letters),
            Some(NavigationIconPicture::Symbol { symbol }) => symbol_name(symbol),
            Some(NavigationIconPicture::Shape { shape }) => shape_code(shape),
            Some(NavigationIconPicture::Image { source }) => {
                return match image_text(source).and_then(decoded_length) {
                    None => Some(NavigationIconsFailure::InvalidChoice),
                    Some(length) if length > MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES => {
                        Some(NavigationIconsFailure::ImageTooLarge)
                    }
                    Some(_) => None,
                };
            }
        };
        (!kept).then_some(NavigationIconsFailure::InvalidChoice)
    }

    /// The bytes its own picture decodes to; zero without one.
    pub fn image_bytes(&self) -> usize {
        match &self.picture {
            Some(NavigationIconPicture::Image { source }) => image_text(source)
                .and_then(decoded_length)
                .unwrap_or_default(),
            _ => 0,
        }
    }
}

/// `#` and six lowercase hexadecimal digits.
pub(super) fn rgb_color(text: &str) -> bool {
    text.strip_prefix('#').is_some_and(|digits| {
        digits.len() == 6
            && digits
                .bytes()
                .all(|digit| matches!(digit, b'0'..=b'9' | b'a'..=b'f'))
    })
}

fn letters(text: &str) -> bool {
    (1..=MAXIMUM_NAVIGATION_ICON_LETTERS_BYTES).contains(&text.len())
        && !text.chars().any(char::is_control)
}

/// Lowercase words of letters and digits joined by single hyphens.
fn symbol_name(text: &str) -> bool {
    text.len() <= MAXIMUM_NAVIGATION_ICON_SYMBOL_BYTES
        && text.split('-').all(|word| {
            !word.is_empty()
                && word
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        })
}

fn shape_code(text: &str) -> bool {
    (1..=MAXIMUM_NAVIGATION_ICON_SHAPE_BYTES).contains(&text.len())
        && text
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
}

/// The base64 text of a picture's address; `None` for any other address.
fn image_text(source: &str) -> Option<&str> {
    IMAGE_ADDRESS_PREFIXES
        .iter()
        .find_map(|prefix| source.strip_prefix(prefix))
}

/// How many bytes base64 text decodes to; `None` where it is empty or not well formed.
fn decoded_length(text: &str) -> Option<usize> {
    let bytes = text.as_bytes();
    let padding = bytes.iter().rev().take_while(|byte| **byte == b'=').count();
    let digits = bytes.len().checked_sub(padding)?;
    let well_formed = digits > 0
        && padding <= 2
        && bytes.len().is_multiple_of(4)
        && bytes
            .iter()
            .take(digits)
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/'));
    well_formed.then(|| bytes.len() / 4 * 3 - padding)
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum NavigationIconTarget {
    Project { project_id: WorkbenchProjectId },
    Workspace { workspace_id: WorkbenchWorkspaceId },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum NavigationIconsAction {
    /// Reads the choices as they stand.
    Current {},
    /// Keeps a choice for one Project or Workspace in place of the one it has. `null`, or a choice
    /// with no part, removes it.
    Choose {
        target: NavigationIconTarget,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        choice: Option<NavigationIconChoice>,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NavigationIconsRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub action: NavigationIconsAction,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProjectNavigationIcon {
    pub project_id: WorkbenchProjectId,
    pub choice: NavigationIconChoice,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceNavigationIcon {
    pub workspace_id: WorkbenchWorkspaceId,
    pub choice: NavigationIconChoice,
}

/// Every choice of the Session. A Project or a Workspace without a row has an automatic icon.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchNavigationIcons {
    /// Starts at 1 with each Server process and advances on any change of the rows.
    pub revision: WorkbenchRevision,
    /// In ascending order of `projectId`, each once.
    pub projects: Vec<ProjectNavigationIcon>,
    /// In ascending order of `workspaceId`, each once.
    pub workspaces: Vec<WorkspaceNavigationIcon>,
}

impl WorkbenchNavigationIcons {
    pub fn validate(&self) -> Result<(), ContractError> {
        let projects = self.projects.len() <= MAXIMUM_PROJECTS
            && self
                .projects
                .is_sorted_by(|earlier, later| earlier.project_id < later.project_id);
        let workspaces = self.workspaces.len() <= MAXIMUM_WORKSPACES
            && self
                .workspaces
                .is_sorted_by(|earlier, later| earlier.workspace_id < later.workspace_id);
        let mut kept = true;
        let mut images = 0_usize;
        let choices = self
            .projects
            .iter()
            .map(|row| &row.choice)
            .chain(self.workspaces.iter().map(|row| &row.choice));
        for choice in choices {
            kept &= !choice.is_empty() && choice.refusal().is_none();
            images = images.saturating_add(choice.image_bytes());
        }
        if self.revision.value() == 0
            || !projects
            || !workspaces
            || !kept
            || images > MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum NavigationIconsFailure {
    Denied,
    /// The Session has no Workbench yet, or the Server is stopping or restarting.
    Unavailable,
    /// The Session has no such Project or Workspace.
    NotFound,
    /// A color, characters, a symbol's name, a shape's code or a picture's address the Server
    /// does not keep.
    InvalidChoice,
    /// The picture decodes to more than [`MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES`].
    ImageTooLarge,
    /// With this picture the Session's pictures would pass
    /// [`MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES`] together.
    Full,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum NavigationIconsOutcome {
    Current {
        icons: WorkbenchNavigationIcons,
    },
    /// The choice is kept. `revision` is that of the choices holding it, which a follower's
    /// stream reaches; the answer repeats no picture.
    Chosen {
        revision: WorkbenchRevision,
    },
    Failed {
        reason: NavigationIconsFailure,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NavigationIconsResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: NavigationIconsOutcome,
}

impl NavigationIconsResult {
    pub fn answers(&self, request: &NavigationIconsRequest) -> bool {
        let outcome = matches!(
            (&request.action, &self.outcome),
            (_, NavigationIconsOutcome::Failed { .. })
                | (
                    NavigationIconsAction::Current {},
                    NavigationIconsOutcome::Current { .. }
                )
                | (
                    NavigationIconsAction::Choose { .. },
                    NavigationIconsOutcome::Chosen { .. }
                )
        );
        outcome
            && self.protocol_version == request.protocol_version
            && self.request_id == request.request_id
            && self.session_id == request.session_id
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.outcome {
            NavigationIconsOutcome::Current { icons } => icons.validate(),
            NavigationIconsOutcome::Chosen { revision } if revision.value() == 0 => {
                Err(ContractError::InvalidDocument)
            }
            NavigationIconsOutcome::Chosen { .. } | NavigationIconsOutcome::Failed { .. } => Ok(()),
        }
    }
}
