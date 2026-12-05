//! A remote node's name: the installation of the computer whose Session it serves and the
//! Session's ID there, the identities a data root records. The local runtime keeps the nodes; this
//! module only names them.

/// Whether `text` is a recorded identity, a data root's installation ID or a Session's ID: 32
/// lowercase hexadecimal digits. The local runtime checks its records' identities with it.
#[must_use]
pub fn is_identity(text: &str) -> bool {
    text.len() == 32
        && text
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

/// One remote node's name: the installation of the Session's computer and the Session's ID there,
/// each 32 lowercase hexadecimal digits.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NodeName {
    installation: String,
    session: String,
}

impl NodeName {
    /// The node `installation` and `session` name, or `None` when either is not 32 lowercase
    /// hexadecimal digits.
    #[must_use]
    pub fn parse(installation: &str, session: &str) -> Option<Self> {
        (is_identity(installation) && is_identity(session)).then(|| Self {
            installation: installation.to_owned(),
            session: session.to_owned(),
        })
    }

    /// The installation of the Session's computer.
    #[must_use]
    pub fn installation(&self) -> &str {
        &self.installation
    }

    /// The Session, as its computer names it.
    #[must_use]
    pub fn session(&self) -> &str {
        &self.session
    }

    /// The node's one-word ID, which commands print and take: the installation's 32 digits
    /// followed by the Session's.
    #[must_use]
    pub fn id(&self) -> String {
        format!("{}{}", self.installation, self.session)
    }

    /// The node an [`id`](Self::id) names, or `None` when `id` is not one.
    #[must_use]
    pub fn from_id(id: &str) -> Option<Self> {
        if id.len() != 64 || !id.is_ascii() {
            return None;
        }
        let (installation, session) = id.split_at(32);
        Self::parse(installation, session)
    }
}
