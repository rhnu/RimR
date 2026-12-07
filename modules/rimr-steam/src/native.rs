use serde::{Deserialize, Serialize};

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
