use std::{env, fs, io, path::PathBuf};

fn main() -> io::Result<()> {
    // Desktop builds stage the helper before Cargo starts. Plain Cargo checks have no sidecar input.
    println!("cargo:rerun-if-env-changed=RIMR_STEAM_HELPER");
    if let Some(source) = env::var_os("RIMR_STEAM_HELPER").map(PathBuf::from) {
        println!("cargo:rerun-if-changed={}", source.display());
        let out_dir = PathBuf::from(env::var_os("OUT_DIR").expect("Cargo sets OUT_DIR"));
        // OUT_DIR is under <profile>/build/<package-hash>/out.
        let profile_dir = out_dir
            .ancestors()
            .nth(3)
            .expect("Cargo build directory layout");
        let name = source
            .file_name()
            .expect("the staged Steam helper has a filename");
        fs::copy(&source, profile_dir.join(name))?;
    }
    tauri_build::build();
    Ok(())
}
