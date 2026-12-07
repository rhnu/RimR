use std::io::{self, BufRead, Write};

use anyhow::{Context, Result};
use rimr_steam::{NativeEvent, NativeRequest};
use rimr_steam_native::SteamSession;

fn main() -> Result<()> {
    let mut request = String::new();
    io::stdin()
        .lock()
        .read_line(&mut request)
        .context("Could not read the Steam helper request")?;
    let request: NativeRequest =
        serde_json::from_str(&request).context("Invalid Steam helper request")?;
    if matches!(&request, NativeRequest::Unsubscribe { ids } if ids.is_empty()) {
        return Ok(());
    }

    let mut output = io::stdout().lock();
    let mut session = match SteamSession::connect() {
        Ok(session) => session,
        Err(error) => {
            return write_event(
                &mut output,
                &NativeEvent::Unavailable {
                    detail: error.to_string(),
                },
            );
        },
    };
    match request {
        NativeRequest::SubscriptionOrder => {
            let event = match session.subscription_order() {
                Ok(ids) => NativeEvent::SubscriptionOrder { ids },
                Err(error) => NativeEvent::Unavailable {
                    detail: error.to_string(),
                },
            };
            write_event(&mut output, &event)
        },
        NativeRequest::Unsubscribe { ids } => {
            session.unsubscribe(ids, |event| write_event(&mut output, &event))
        },
    }
}

fn write_event(output: &mut impl Write, event: &NativeEvent) -> Result<()> {
    serde_json::to_writer(&mut *output, event)
        .context("Could not write the Steam helper result")?;
    output
        .write_all(b"\n")
        .and_then(|()| output.flush())
        .context("Could not flush the Steam helper result")
}
