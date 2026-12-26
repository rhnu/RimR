use serde::{Deserialize, Serialize};

/// Absolute path to the game's Steam DLL for the delay-loaded Windows helper.
#[cfg(all(windows, target_env = "msvc"))]
pub const STEAM_LIBRARY_ENV: &str = "RIMR_STEAM_LIBRARY";

/// The single JSON line passed to the native Steam helper on stdin.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum NativeRequest {
    SubscriptionOrder,
    Unsubscribe { ids: Vec<u64> },
}

/// A JSON line written and flushed by the native Steam helper on stdout.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum NativeEvent {
    SubscriptionOrder {
        ids: Vec<u64>,
    },
    /// The helper is about to submit this ID. A missing outcome leaves it unconfirmed.
    Started {
        id: u64,
    },
    Item {
        id: u64,
        outcome: NativeOutcome,
    },
    /// The Steam session could not be prepared. No item was submitted.
    Unavailable {
        detail: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum NativeOutcome {
    Unsubscribed,
    NotSubscribed,
    Failed { detail: String },
    Unconfirmed { detail: String },
}
