//! Reco desktop shell.
//!
//! Secrets (model API keys, Composio, browser and search provider keys, private profile details)
//! never live in the web layer. The UI hands a key over once; Rust tests it against the provider,
//! then stores it in `secrets.bin` in Reco's data folder, encrypted with AES-256-GCM. The key for
//! that file is derived from this Mac's hardware ID, so a copy in a backup or on another Mac can't
//! be opened. Only non-secret metadata (provider, model, last 4 characters) goes back to the UI.
//!
//! Older builds used the macOS Keychain. Those keys move into the file once, then leave the Keychain.

#[cfg(target_os = "macos")]
mod dictation;
mod export;
#[cfg(target_os = "macos")]
mod location;

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const SERVICE: &str = "app.reco.desktop";
const INDEX: &str = "providers-index";

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    id: String,
    name: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SavedProvider {
    provider: String,
    label: String,
    base_url: Option<String>,
    model: String,
    last4: String,
    saved_at: u64,
}

#[derive(Serialize, Deserialize, Clone)]
struct StoredSecret {
    api_key: String,
    base_url: Option<String>,
}

/// Every secret Reco keeps, in one encrypted file (see `seal`).
#[derive(Serialize, Deserialize, Clone, Default)]
struct Secrets {
    #[serde(default)]
    index: Vec<SavedProvider>,
    #[serde(default)]
    providers: std::collections::HashMap<String, StoredSecret>,
    #[serde(default)]
    services: std::collections::HashMap<String, String>,
    #[serde(default)]
    vault: std::collections::HashMap<String, String>,
}

const SECRETS: &str = "secrets-v1"; // the old Keychain item, read once to migrate
const MAGIC: &[u8; 5] = b"RECO1";
static DATA_DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
static MACHINE: std::sync::OnceLock<String> = std::sync::OnceLock::new();
static CACHE: std::sync::Mutex<Option<Secrets>> = std::sync::Mutex::new(None);
static LOADING: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Last storage problem, shown in the app.
static STORE_ERROR: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

fn secrets_path() -> Result<PathBuf, String> {
    DATA_DIR.get().map(|d| d.join("secrets.bin")).ok_or_else(|| "Reco's data folder isn't ready yet".into())
}

/// This Mac's hardware UUID. Stable across restarts and updates, different on every Mac.
fn machine_id() -> Result<String, String> {
    if let Some(m) = MACHINE.get() {
        return Ok(m.clone());
    }
    let out = std::process::Command::new("/usr/sbin/ioreg")
        .args(["-rd1", "-c", "IOPlatformExpertDevice"])
        .output()
        .map_err(|e| format!("Couldn't read this Mac's ID: {e}"))?;
    let id = String::from_utf8_lossy(&out.stdout)
        .lines()
        .find(|l| l.contains("\"IOPlatformUUID\""))
        .and_then(|l| l.split('"').nth(3))
        .map(str::to_string)
        .filter(|s| s.len() >= 16)
        .ok_or_else(|| "Couldn't read this Mac's ID".to_string())?;
    Ok(MACHINE.get_or_init(|| id).clone())
}

fn derive_key(machine: &str, salt: &[u8]) -> [u8; 32] {
    let mut k = [0u8; 32];
    hkdf::Hkdf::<sha2::Sha256>::new(Some(salt), machine.as_bytes())
        .expand(b"reco secrets v1", &mut k)
        .expect("32 bytes is a valid HKDF length");
    k
}

/// File layout: "RECO1" | salt (16) | nonce (12) | AES-256-GCM ciphertext and tag.
fn seal(machine: &str, plain: &[u8]) -> Result<Vec<u8>, String> {
    use aes_gcm::aead::{rand_core::RngCore, Aead, AeadCore, KeyInit, OsRng, Payload};
    let mut salt = [0u8; 16];
    OsRng.try_fill_bytes(&mut salt).map_err(|_| "No secure randomness available".to_string())?;
    let nonce = aes_gcm::Aes256Gcm::generate_nonce(&mut OsRng);
    let cipher = aes_gcm::Aes256Gcm::new(&derive_key(machine, &salt).into());
    let ct = cipher.encrypt(&nonce, Payload { msg: plain, aad: MAGIC }).map_err(|_| "Couldn't encrypt your keys".to_string())?;
    let mut out = MAGIC.to_vec();
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&ct);
    Ok(out)
}

fn unseal(machine: &str, data: &[u8]) -> Result<Vec<u8>, String> {
    use aes_gcm::aead::{Aead, KeyInit, Payload};
    let bad = || "Reco's saved keys can't be opened on this Mac. Delete them in Settings → Profile, then add them again.".to_string();
    if data.len() < MAGIC.len() + 16 + 12 + 16 || &data[..MAGIC.len()] != MAGIC {
        return Err(bad());
    }
    let (salt, rest) = data[MAGIC.len()..].split_at(16);
    let (nonce, ct) = rest.split_at(12);
    let cipher = aes_gcm::Aes256Gcm::new(&derive_key(machine, salt).into());
    cipher.decrypt(nonce.into(), Payload { msg: ct, aad: MAGIC }).map_err(|_| bad())
}

/// Write atomically, readable only by you.
fn write_secrets(s: &Secrets) -> Result<(), String> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let path = secrets_path()?;
    let json = serde_json::to_vec(s).map_err(|e| e.to_string())?;
    let sealed = seal(&machine_id()?, &json)?;
    let tmp = path.with_extension("tmp");
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&tmp).map_err(|e| format!("Couldn't save your keys: {e}"))?;
    f.write_all(&sealed).and_then(|_| f.sync_all()).map_err(|e| format!("Couldn't save your keys: {e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| format!("Couldn't save your keys: {e}"))
}

/// Read the encrypted file once per launch. No system prompts, except a one-time move out of the
/// Keychain for people upgrading from a build that stored keys there.
fn secrets() -> Result<Secrets, String> {
    if let Some(s) = CACHE.lock().unwrap().clone() {
        return Ok(s);
    }
    let _one_at_a_time = LOADING.lock().unwrap();
    if let Some(s) = CACHE.lock().unwrap().clone() {
        return Ok(s);
    }
    let path = secrets_path()?;
    let loaded = match std::fs::read(&path) {
        Ok(bytes) => {
            let plain = unseal(&machine_id()?, &bytes).inspect_err(|e| *STORE_ERROR.lock().unwrap() = Some(e.clone()))?;
            serde_json::from_slice(&plain).map_err(|_| "Reco's saved keys are unreadable. Delete them in Settings → Profile and add them again.".to_string())?
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let (s, from_keychain) = migrate_from_keychain();
            write_secrets(&s)?;
            if from_keychain {
                delete_keychain_items();
            }
            s
        }
        Err(e) => return Err(format!("Couldn't open Reco's saved keys: {e}")),
    };
    *CACHE.lock().unwrap() = Some(loaded.clone());
    Ok(loaded)
}

fn update(f: impl FnOnce(&mut Secrets)) -> Result<(), String> {
    let mut s = secrets()?;
    f(&mut s);
    write_secrets(&s)?;
    *STORE_ERROR.lock().unwrap() = None;
    *CACHE.lock().unwrap() = Some(s);
    Ok(())
}

fn entry(account: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, account).map_err(|e| format!("Keychain unavailable: {e}"))
}

/// Keys saved by older builds. Returns what was found and whether anything came from the Keychain.
fn migrate_from_keychain() -> (Secrets, bool) {
    match entry(SECRETS).map(|e| e.get_password()) {
        Ok(Ok(raw)) => (serde_json::from_str(&raw).unwrap_or_default(), true),
        Ok(Err(keyring::Error::NoEntry)) => {
            let s = migrate_legacy();
            let found = !s.index.is_empty() || !s.services.is_empty() || !s.vault.is_empty();
            (s, found)
        }
        _ => {
            *STORE_ERROR.lock().unwrap() = Some("Reco couldn't bring over the keys saved in your Keychain. Add them again in Settings.".into());
            (Secrets::default(), false)
        }
    }
}

/// The first builds stored one Keychain item per key.
fn migrate_legacy() -> Secrets {
    let get = |acct: &str| entry(acct).ok().and_then(|e| e.get_password().ok());
    let mut s = Secrets::default();
    if let Some(raw) = get(INDEX) {
        s.index = serde_json::from_str(&raw).unwrap_or_default();
    }
    for p in &s.index {
        if let Some(sec) = get(&format!("provider:{}", p.provider)).and_then(|r| serde_json::from_str(&r).ok()) {
            s.providers.insert(p.provider.clone(), sec);
        }
    }
    s.index.retain(|p| s.providers.contains_key(&p.provider));
    for k in SERVICES {
        if let Some(v) = get(&format!("service:{k}")) {
            s.services.insert(k.to_string(), v);
        }
    }
    for f in VAULT_FIELDS {
        if let Some(v) = get(&format!("vault:{f}")) {
            s.vault.insert(f.to_string(), v);
        }
    }
    s
}

/// Remove every Keychain item Reco ever made, so no copy of a key is left behind there.
fn delete_keychain_items() {
    let mut accts: Vec<String> = vec![SECRETS.into(), INDEX.into()];
    accts.extend(["anthropic", "openai", "gemini", "openrouter", "deepseek", "mistral", "sarvam", "opencode", "custom"].iter().map(|p| format!("provider:{p}")));
    accts.extend(SERVICES.iter().map(|k| format!("service:{k}")));
    accts.extend(VAULT_FIELDS.iter().map(|f| format!("vault:{f}")));
    for a in accts {
        if let Ok(e) = entry(&a) {
            let _ = e.delete_credential();
        }
    }
}

fn read_index() -> Vec<SavedProvider> {
    secrets().map(|s| s.index).unwrap_or_default()
}

fn read_secret(provider: &str) -> Result<StoredSecret, String> {
    secrets()?.providers.get(provider).cloned().ok_or_else(|| "No saved key for this provider. Paste one to test it.".to_string())
}

fn last4(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    chars[chars.len().saturating_sub(4)..].iter().collect()
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn validate_base(raw: &str) -> Result<String, String> {
    let u = url::Url::parse(raw.trim()).map_err(|_| "The base URL isn't a valid URL".to_string())?;
    let local = matches!(u.host_str(), Some("localhost") | Some("127.0.0.1") | Some("[::1]"));
    if !(u.scheme() == "https" || (u.scheme() == "http" && local)) {
        return Err("The base URL must use https (plain http only for localhost)".into());
    }
    if !u.username().is_empty() || u.password().is_some() {
        return Err("Put the key in the API key field, not inside the URL".into());
    }
    Ok(u.as_str().trim_end_matches('/').to_string())
}

fn base_for(provider: &str, custom: Option<&str>) -> Result<String, String> {
    Ok(match provider {
        "anthropic" => "https://api.anthropic.com/v1".into(),
        "openai" => "https://api.openai.com/v1".into(),
        "gemini" => "https://generativelanguage.googleapis.com/v1beta".into(),
        "openrouter" => "https://openrouter.ai/api/v1".into(),
        "deepseek" => "https://api.deepseek.com".into(),
        "mistral" => "https://api.mistral.ai/v1".into(),
        "sarvam" => "https://api.sarvam.ai/v1".into(),
        "opencode" => "https://opencode.ai/inference/openai/v1".into(),
        "custom" => validate_base(custom.ok_or("Add the provider's base URL")?)?,
        _ => return Err("Unknown provider".into()),
    })
}

fn http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("Reco-desktop/0.1")
        .build()
        .map_err(|e| e.to_string())
}

fn describe(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "The provider didn't answer within 15 seconds".into()
    } else if e.is_connect() {
        "Couldn't connect to the provider. Check the URL and your connection.".into()
    } else {
        "The request to the provider failed".into()
    }
}

fn check_status(status: reqwest::StatusCode) -> Result<(), String> {
    match status.as_u16() {
        200..=299 => Ok(()),
        401 | 403 => Err("The provider rejected this API key".into()),
        404 => Err("No models endpoint at this address. For custom providers, the base URL usually ends in /v1.".into()),
        429 => Err("The provider is rate-limiting this key. Try again in a minute.".into()),
        code => Err(format!("The provider returned HTTP {code}")),
    }
}

/// Sarvam's two APIs: v1 serves sarvam-105b*, v2 everything else.
fn sarvam_base(model: &str) -> &'static str {
    if model.starts_with("sarvam-105b") {
        "https://api.sarvam.ai/v1"
    } else {
        "https://api.sarvam.ai/v2"
    }
}

/// A 1-token chat request to one Sarvam model: proves the key works *and* has access to it.
async fn sarvam_ping(client: &reqwest::Client, key: &str, model: &str) -> Result<(), String> {
    let res = client
        .post(format!("{}/chat/completions", sarvam_base(model)))
        .header("api-subscription-key", key)
        .bearer_auth(key)
        .json(&serde_json::json!({ "model": model, "messages": [{ "role": "user", "content": "ping" }], "max_tokens": 1 }))
        .send()
        .await
        .map_err(describe)?;
    match res.status().as_u16() {
        404 => Err(format!("Your Sarvam key doesn't have access to {model}. Pick another model.")),
        403 if model != "sarvam-105b" => Err(format!("Your Sarvam key doesn't have access to {model}. Pick another model.")),
        _ => check_status(res.status()),
    }
}

async fn fetch_models(provider: &str, base: &str, key: &str) -> Result<Vec<ModelInfo>, String> {
    let client = http()?;

    // Sarvam has no models endpoint: verify the key with a 1-token request,
    // then offer its documented chat models (v1 and the open-weight models on v2).
    if provider == "sarvam" {
        sarvam_ping(&client, key, "sarvam-105b").await?;
        let m = |id: &str, name: &str| ModelInfo { id: id.into(), name: name.into() };
        return Ok(vec![
            m("sarvam-105b", "Sarvam 105B"),
            m("sarvam-105b-conversations", "Sarvam 105B Conversations"),
            m("glm5.3", "GLM 5.3 (open)"),
            m("glm5.3-flash", "GLM 5.3 Flash (open)"),
            m("gemma4", "Gemma 4 (open)"),
            m("deepseekv4.1-flash-1017", "DeepSeek V4.1 Flash (open)"),
            m("deepseekv4.1-flash-1017-interactive", "DeepSeek V4.1 Flash, fast (open)"),
            m("deepseekv4-pro", "DeepSeek V4 Pro (open)"),
            m("kimi-k3.1-pro", "Kimi K3.1 Pro (open)"),
            m("qwen38-27b", "Qwen 3.8 27B (open)"),
        ]);
    }

    // OpenRouter's model list is public, so check the key separately.
    if provider == "openrouter" {
        let res = client.get(format!("{base}/key")).bearer_auth(key).send().await.map_err(describe)?;
        check_status(res.status())?;
    }

    let req = match provider {
        // OpenCode's catalog lives one level up from its OpenAI-compatible chat API.
        "opencode" => client.get("https://opencode.ai/inference/v1/models").bearer_auth(key),
        "anthropic" => client
            .get(format!("{base}/models?limit=100"))
            .header("x-api-key", key)
            .header("anthropic-version", "2023-06-01"),
        "gemini" => client.get(format!("{base}/models?pageSize=200")).header("x-goog-api-key", key),
        _ => client.get(format!("{base}/models")).bearer_auth(key),
    };
    let res = req.send().await.map_err(describe)?;
    check_status(res.status())?;
    let v: serde_json::Value = res
        .json()
        .await
        .map_err(|_| "The provider answered with something Reco couldn't read".to_string())?;

    let mut out = Vec::new();
    if provider == "gemini" {
        for m in v["models"].as_array().into_iter().flatten() {
            let chat = m["supportedGenerationMethods"]
                .as_array()
                .is_some_and(|a| a.iter().any(|x| x == "generateContent"));
            let id = m["name"].as_str().unwrap_or("").trim_start_matches("models/").to_string();
            if chat && !id.is_empty() {
                let name = m["displayName"].as_str().unwrap_or(&id).to_string();
                out.push(ModelInfo { id, name });
            }
        }
    } else {
        for m in v["data"].as_array().into_iter().flatten() {
            let id = m["id"].as_str().unwrap_or("").to_string();
            if id.is_empty() {
                continue;
            }
            let name = m["display_name"].as_str().or(m["name"].as_str()).unwrap_or(&id).to_string();
            out.push(ModelInfo { id, name });
        }
    }

    if provider == "openai" {
        out.retain(|m| {
            let i = m.id.as_str();
            let family = i.starts_with("gpt-") || i.starts_with("o1") || i.starts_with("o3") || i.starts_with("o4") || i.starts_with("chatgpt");
            let other = ["audio", "realtime", "tts", "transcribe", "image", "search", "embedding"].iter().any(|x| i.contains(x));
            family && !other
        });
    }
    // Anthropic already lists newest first; sort the rest for a stable picker.
    if provider != "anthropic" {
        out.sort_by(|a, b| a.id.cmp(&b.id));
    }
    if out.is_empty() {
        return Err("The key works, but no chat models came back".into());
    }
    Ok(out)
}

fn resolve_key(provider: &str, api_key: Option<String>, base_url: Option<String>) -> Result<(String, Option<String>), String> {
    match api_key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty()) {
        Some(k) => Ok((k, base_url)),
        None => {
            let s = read_secret(provider)?;
            Ok((s.api_key, base_url.or(s.base_url)))
        }
    }
}

/// "OpenCode on this Mac": the user's own OpenCode install, free models, no key.
const LOCAL_OPENCODE: &str = "opencode-local";

/// Free models the installed OpenCode can use, best default first.
async fn local_opencode_models() -> Result<Vec<ModelInfo>, String> {
    if detect_opencode().is_none() {
        return Err("OpenCode isn't installed on this Mac. Get it from opencode.ai, then try again.".into());
    }
    let mut ids: Vec<String> = opencode_models()
        .await
        .into_iter()
        .filter_map(|m| m.strip_prefix("opencode/").map(String::from))
        .filter(|id| id == "big-pickle" || id.ends_with("-free"))
        .collect();
    ids.sort_by_key(|id| (id != "big-pickle", id.clone()));
    if ids.is_empty() {
        return Err("OpenCode is installed but lists no free models. Open OpenCode once, then try again.".into());
    }
    Ok(ids.into_iter().map(|id| ModelInfo { name: id.trim_end_matches("-free").replace('-', " "), id }).collect())
}

/// Test a key and return the models it can use. With no key, re-tests the saved one.
#[tauri::command]
async fn list_models(provider: String, api_key: Option<String>, base_url: Option<String>) -> Result<Vec<ModelInfo>, String> {
    if provider == LOCAL_OPENCODE {
        return local_opencode_models().await;
    }
    let (key, base_url) = resolve_key(&provider, api_key, base_url)?;
    let base = base_for(&provider, base_url.as_deref())?;
    fetch_models(&provider, &base, &key).await
}

/// Re-verifies the key and model, then stores the key encrypted.
#[tauri::command]
async fn save_provider(
    provider: String,
    label: String,
    api_key: Option<String>,
    base_url: Option<String>,
    model: String,
) -> Result<SavedProvider, String> {
    if provider == LOCAL_OPENCODE {
        if !local_opencode_models().await?.iter().any(|m| m.id == model) {
            return Err("That model isn't available in your OpenCode".into());
        }
        let saved = SavedProvider { provider: provider.clone(), label, base_url: None, model, last4: String::new(), saved_at: now() };
        let row = saved.clone();
        update(move |s| {
            s.providers.insert(provider.clone(), StoredSecret { api_key: String::new(), base_url: None });
            s.index.retain(|p| p.provider != provider);
            s.index.push(row);
        })?;
        return Ok(saved);
    }
    let (key, base_url) = resolve_key(&provider, api_key, base_url)?;
    let base = base_for(&provider, base_url.as_deref())?;
    let models = fetch_models(&provider, &base, &key).await?;
    if !models.iter().any(|m| m.id == model) {
        return Err("That model isn't available for this key".into());
    }
    if provider == "sarvam" && model != "sarvam-105b" {
        sarvam_ping(&http()?, &key, &model).await?;
    }

    let stored_base = if provider == "custom" { Some(base) } else { None };
    let saved = SavedProvider { provider: provider.clone(), label, base_url: stored_base.clone(), model, last4: last4(&key), saved_at: now() };
    let row = saved.clone();
    update(move |s| {
        s.providers.insert(provider.clone(), StoredSecret { api_key: key, base_url: stored_base });
        s.index.retain(|p| p.provider != provider);
        s.index.push(row);
    })?;
    Ok(saved)
}

#[tauri::command]
async fn list_saved_providers() -> Vec<SavedProvider> {
    read_index()
}

/// Move a provider to the front of the list: the first one is the default for new cases.
fn make_default(index: &mut Vec<SavedProvider>, provider: &str) -> bool {
    match index.iter().position(|p| p.provider == provider) {
        Some(i) => {
            let row = index.remove(i);
            index.insert(0, row);
            true
        }
        None => false,
    }
}

#[tauri::command]
async fn set_default_provider(provider: String) -> Result<(), String> {
    if !secrets()?.index.iter().any(|p| p.provider == provider) {
        return Err("That provider isn't connected".into());
    }
    update(|s| {
        make_default(&mut s.index, &provider);
    })
}

/// Switch a provider's model using the key already saved: no need to paste it again.
#[tauri::command]
async fn set_provider_model(provider: String, model: String) -> Result<SavedProvider, String> {
    let secret = read_secret(&provider)?;
    let models = if provider == LOCAL_OPENCODE {
        local_opencode_models().await?
    } else {
        let base = base_for(&provider, secret.base_url.as_deref())?;
        fetch_models(&provider, &base, &secret.api_key).await?
    };
    if !models.iter().any(|m| m.id == model) {
        return Err("That model isn't available for this key".into());
    }
    if provider == "sarvam" && model != "sarvam-105b" {
        sarvam_ping(&http()?, &secret.api_key, &model).await?;
    }
    let mut out = None;
    update(|s| {
        if let Some(p) = s.index.iter_mut().find(|p| p.provider == provider) {
            p.model = model.clone();
            out = Some(p.clone());
        }
    })?;
    out.ok_or_else(|| "That provider isn't connected".into())
}

#[tauri::command]
async fn delete_provider(provider: String) -> Result<(), String> {
    update(|s| {
        s.providers.remove(&provider);
        s.index.retain(|p| p.provider != provider);
    })
}

/// Looks for a local OpenCode install so the UI can offer to connect it. Read-only:
/// checks the usual install locations and never reads OpenCode's own credentials.
#[tauri::command]
fn detect_opencode() -> Option<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let candidates = [
        format!("{home}/.opencode/bin/opencode"),
        format!("{home}/.local/bin/opencode"),
        format!("{home}/.bun/bin/opencode"),
        "/opt/homebrew/bin/opencode".to_string(),
        "/usr/local/bin/opencode".to_string(),
    ];
    candidates.into_iter().find(|p| std::path::Path::new(p).is_file())
}

/// Models the local OpenCode install can use (`opencode models`), e.g. "opencode/big-pickle".
/// Runs the CLI with a 20 s timeout; returns an empty list if OpenCode isn't installed.
#[tauri::command]
async fn opencode_models() -> Vec<String> {
    let Some(bin) = detect_opencode() else { return vec![] };
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let out = std::process::Command::new(bin)
            .arg("models")
            .current_dir(std::env::temp_dir())
            .stdin(std::process::Stdio::null())
            .output();
        let _ = tx.send(out);
    });
    let out = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(20)))
        .await
        .ok()
        .and_then(|r| r.ok())
        .and_then(|r| r.ok());
    match out {
        Some(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && l.contains('/') && !l.contains(' '))
            .map(String::from)
            .collect(),
        _ => vec![],
    }
}

/// Services whose keys the user can bring. Each one is verified with a real request
/// before it's saved, so a typo or a random string is never saved.
const SERVICES: &[&str] = &["composio", "tinyfish", "firecrawl", "tavily", "exa", "brave", "browserbase", "steel", "storage", "telegram"];

fn check_service(service: &str) -> Result<(), String> {
    if SERVICES.contains(&service) {
        Ok(())
    } else {
        Err("Unknown service".into())
    }
}

/// Keys that are real but the wrong kind for what Reco calls. Says which one to use instead.
fn wrong_key_type(service: &str, key: &str) -> Option<&'static str> {
    if service != "composio" {
        return None;
    }
    if key.starts_with("ck_") {
        Some("That's a Composio Connect key (starts with ck_). Reco needs your project API key, which starts with ak_. Find it at platform.composio.dev → your project → Settings → API Keys.")
    } else if key.starts_with("uak_") {
        Some("That's a Composio user key (starts with uak_). Reco needs your project API key, which starts with ak_. Find it at platform.composio.dev → your project → Settings → API Keys.")
    } else {
        None
    }
}

/// A cheap authenticated request per service: 2xx means the key works.
async fn verify_service_key(service: &str, key: &str) -> Result<(), String> {
    if let Some(msg) = wrong_key_type(service, key) {
        return Err(msg.into());
    }
    // File storage is a small JSON config (endpoint, bucket, key pair). The runner has already
    // proven it can write to the bucket before the app saves it, so only its shape is checked here.
    if service == "storage" {
        let v: serde_json::Value = serde_json::from_str(key).map_err(|_| "That storage setup isn't valid".to_string())?;
        for f in ["endpoint", "bucket", "keyId", "secret"] {
            if v.get(f).and_then(|x| x.as_str()).map_or(true, |x| x.trim().is_empty()) {
                return Err(format!("Storage setup is missing {f}"));
            }
        }
        return Ok(());
    }
    let c = http()?;
    let req = match service {
        "composio" => c.get("https://backend.composio.dev/api/v3/auth_configs?limit=1").header("x-api-key", key),
        "tinyfish" => c.get("https://api.search.tinyfish.ai?query=consumer%20helpline").header("X-API-Key", key),
        "firecrawl" => c.get("https://api.firecrawl.dev/v2/team/credit-usage").bearer_auth(key),
        "tavily" => c
            .post("https://api.tavily.com/search")
            .bearer_auth(key)
            .json(&serde_json::json!({ "query": "consumer helpline", "max_results": 1 })),
        "exa" => c
            .post("https://api.exa.ai/search")
            .header("x-api-key", key)
            .json(&serde_json::json!({ "query": "consumer helpline", "numResults": 1 })),
        "brave" => c
            .get("https://api.search.brave.com/res/v1/web/search?q=consumer%20helpline&count=1")
            .header("X-Subscription-Token", key),
        "browserbase" => c.get("https://api.browserbase.com/v1/projects").header("X-BB-API-Key", key),
        "steel" => c.get("https://api.steel.dev/v1/sessions").header("steel-api-key", key),
        // A bot token from @BotFather, like 123456789:AA…; getMe answers only for a real one.
        "telegram" => {
            if !key.contains(':') {
                return Err("That isn't a bot token. @BotFather gives one like 123456789:AAH…".into());
            }
            c.get(format!("https://api.telegram.org/bot{key}/getMe"))
        }
        _ => return Err("Unknown service".into()),
    };
    let res = req.send().await.map_err(describe)?;
    match res.status().as_u16() {
        200..=299 => Ok(()),
        401 | 403 | 422 => Err("That key didn't work. Check it and try again.".into()),
        429 => Err("The service is rate-limiting this key. Try again in a minute.".into()),
        code => Err(format!("Couldn't verify the key (HTTP {code})")),
    }
}

/// Verifies the key with the service, then stores it encrypted. Returns the last 4 characters.
#[tauri::command]
async fn save_service_key(service: String, api_key: String) -> Result<String, String> {
    let key = api_key.trim().to_string();
    if key.len() < 8 || key.chars().any(char::is_whitespace) {
        return Err("That doesn't look like an API key".into());
    }
    check_service(&service)?;
    verify_service_key(&service, &key).await?;
    let l4 = last4(&key);
    update(move |s| {
        s.services.insert(service, key);
    })?;
    Ok(l4)
}

#[tauri::command]
async fn service_key_status(services: Vec<String>) -> std::collections::HashMap<String, String> {
    let all = secrets().map(|s| s.services).unwrap_or_default();
    services.into_iter().filter_map(|s| all.get(&s).map(|k| (s, last4(k)))).collect()
}

#[tauri::command]
async fn delete_service_key(service: String) -> Result<(), String> {
    check_service(&service)?;
    update(|s| {
        s.services.remove(&service);
    })
}

// ── Vault: personal fields the model never sees ────────────────────────────

const VAULT_FIELDS: &[&str] = &["email", "phone", "address", "pin_code"];

#[tauri::command]
async fn save_vault_field(field: String, value: String) -> Result<(), String> {
    if !VAULT_FIELDS.contains(&field.as_str()) {
        return Err("Unknown field".into());
    }
    let v = value.trim().to_string();
    update(move |s| {
        if v.is_empty() {
            s.vault.remove(&field);
        } else {
            s.vault.insert(field, v);
        }
    })
}

/// Which vault fields are filled, with a masked hint (never the value).
#[tauri::command]
async fn vault_status() -> std::collections::HashMap<String, String> {
    secrets().map(|s| s.vault).unwrap_or_default().into_iter().map(|(k, v)| (k, format!("••••{}", last4(&v)))).collect()
}

// ── Local runner ────────────────────────────────────────────────────────────

struct RunnerProc {
    child: Option<std::process::Child>,
    port: u16,
    token: String,
    error: Option<String>,
    /// Bumps on every (re)start so the UI knows to reconnect.
    generation: u64,
    /// Recent automatic restarts, to stop a crash loop.
    restarts: Vec<u64>,
    log: Option<std::path::PathBuf>,
}

static RUNNER: std::sync::Mutex<RunnerProc> = std::sync::Mutex::new(RunnerProc {
    child: None,
    port: 0,
    token: String::new(),
    error: None,
    generation: 0,
    restarts: Vec::new(),
    log: None,
});

/// Last lines of the runner's log, for an error message the user can act on.
fn log_tail(path: &Option<std::path::PathBuf>) -> String {
    let Some(p) = path else { return String::new() };
    let text = std::fs::read_to_string(p).unwrap_or_default();
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).collect();
    lines[lines.len().saturating_sub(3)..].join(" · ").chars().take(300).collect()
}

fn random_token() -> String {
    use std::io::Read;
    let mut b = [0u8; 24];
    if std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b)).is_err() {
        let t = now() ^ (std::process::id() as u64);
        b[..8].copy_from_slice(&t.to_le_bytes());
    }
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map(|a| a.port()).unwrap_or(8788)
}

/// GUI apps don't inherit the shell's PATH, so look in the usual places for Node.
fn find_node() -> Option<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut c: Vec<String> = vec!["/usr/local/bin/node".into(), "/opt/homebrew/bin/node".into(), format!("{home}/.volta/bin/node")];
    if let Ok(rd) = std::fs::read_dir(format!("{home}/.nvm/versions/node")) {
        let mut v: Vec<_> = rd.filter_map(|e| e.ok()).map(|e| e.path().join("bin/node")).collect();
        v.sort();
        c.extend(v.into_iter().rev().map(|p| p.to_string_lossy().to_string()));
    }
    if let Some(p) = c.into_iter().find(|p| std::path::Path::new(p).is_file()) {
        return Some(p);
    }
    let out = std::process::Command::new("/bin/zsh").args(["-lc", "command -v node"]).output().ok()?;
    let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!p.is_empty()).then_some(p)
}

fn runner_script(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    if let Ok(p) = app.path().resolve("runner.mjs", tauri::path::BaseDirectory::Resource) {
        if p.is_file() {
            return Some(p);
        }
    }
    let dev = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../runner/dist/runner.mjs");
    dev.is_file().then_some(dev)
}

/// Everything the runner needs from the saved keys, as JSON for its environment.
/// `None` until they've been read.
fn secrets_json() -> Option<String> {
    let s = CACHE.lock().unwrap().clone()?;
    let models: Vec<serde_json::Value> = s
        .index
        .iter()
        .filter_map(|p| {
            let k = s.providers.get(&p.provider)?;
            Some(serde_json::json!({ "provider": p.provider, "model": p.model, "apiKey": k.api_key, "baseUrl": k.base_url, "label": p.label }))
        })
        .collect();
    Some(serde_json::json!({ "models": models, "services": s.services, "vault": s.vault }).to_string())
}

fn start_runner(app: &tauri::AppHandle) {
    use tauri::Manager;
    // Gather everything before taking the lock.
    let node = find_node();
    let script = runner_script(app);
    let data = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("reco"));
    let _ = std::fs::create_dir_all(&data);
    let secrets = secrets_json().unwrap_or_else(|| r#"{"models":[],"services":{},"vault":{}}"#.into());
    let log_path = data.join("runner.log");

    let mut r = RUNNER.lock().unwrap();
    if let Some(mut c) = r.child.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    r.generation += 1;
    r.log = Some(log_path.clone());
    let Some(node) = node else {
        r.error = Some("Node.js isn't installed. Install it from nodejs.org, then reopen Reco.".into());
        return;
    };
    let Some(script) = script else {
        r.error = Some("The Reco runner is missing from this build.".into());
        return;
    };
    let log = std::fs::File::create(&log_path).ok();
    let (out, err) = match log.as_ref().and_then(|f| Some((f.try_clone().ok()?, f.try_clone().ok()?))) {
        Some((a, b)) => (std::process::Stdio::from(a), std::process::Stdio::from(b)),
        None => (std::process::Stdio::null(), std::process::Stdio::null()),
    };
    let port = free_port();
    let token = random_token();
    match std::process::Command::new(node)
        .arg(script)
        .env("RECO_PORT", port.to_string())
        .env("RECO_TOKEN", &token)
        .env("RECO_DATA_DIR", &data)
        .env("RECO_SECRETS", secrets)
        .env("RECO_PARENT", "app")
        .env("RECO_OPENCODE_BIN", detect_opencode().unwrap_or_default())
        .stdin(std::process::Stdio::piped()) // the runner exits when this pipe closes (app quit)
        .stdout(out)
        .stderr(err)
        .spawn()
    {
        Ok(child) => {
            r.child = Some(child);
            r.port = port;
            r.token = token;
            r.error = None;
        }
        Err(e) => r.error = Some(format!("Couldn't start the Reco runner: {e}")),
    }
}

/// Restarts the runner if it exits on its own, at most 3 times in 2 minutes.
fn watch_runner(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(2));
        let exited = {
            let mut r = RUNNER.lock().unwrap();
            match r.child.as_mut().map(|c| c.try_wait()) {
                Some(Ok(Some(status))) => {
                    r.child = None;
                    let t = now();
                    r.restarts.retain(|x| t - x < 120);
                    if r.restarts.len() >= 3 {
                        let tail = log_tail(&r.log);
                        r.error = Some(format!("Reco's runner keeps stopping ({status}). {tail}"));
                        false
                    } else {
                        r.restarts.push(t);
                        true
                    }
                }
                _ => false,
            }
        };
        if exited {
            start_runner(&app);
        }
    });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RunnerInfo {
    url: Option<String>,
    token: Option<String>,
    error: Option<String>,
    generation: u64,
    /// Saved keys: "loading", "ready", or "error".
    keychain: &'static str,
    keychain_error: Option<String>,
}

fn keychain_status() -> (&'static str, Option<String>) {
    if let Some(e) = STORE_ERROR.lock().unwrap().clone() {
        ("error", Some(e))
    } else if CACHE.lock().unwrap().is_some() {
        ("ready", None)
    } else {
        ("loading", None)
    }
}

#[tauri::command]
fn runner_info() -> RunnerInfo {
    let mut r = RUNNER.lock().unwrap();
    let alive = matches!(r.child.as_mut().map(|c| c.try_wait()), Some(Ok(None)));
    let (keychain, keychain_error) = keychain_status();
    if alive {
        RunnerInfo { url: Some(format!("http://127.0.0.1:{}", r.port)), token: Some(r.token.clone()), error: None, generation: r.generation, keychain, keychain_error }
    } else {
        // Not running: either still starting (no error yet) or failed (error set).
        RunnerInfo { url: None, token: None, error: r.error.clone(), generation: r.generation, keychain, keychain_error }
    }
}

/// Delete account: every model key, service key and private detail Reco stored.
#[tauri::command]
async fn delete_all_keys() -> Result<(), String> {
    match std::fs::remove_file(secrets_path()?) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("Couldn't remove your keys: {e}")),
    }
    *CACHE.lock().unwrap() = Some(Secrets::default());
    *STORE_ERROR.lock().unwrap() = None;
    Ok(())
}

/// Where cases, files and memory live, for "Show in Finder".
#[tauri::command]
fn data_dir(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    app.path().app_data_dir().map(|p| p.to_string_lossy().to_string()).map_err(|e| e.to_string())
}

/// One location reading for onboarding ("Use my location"). Returns [latitude, longitude].
#[tauri::command]
async fn locate(app: tauri::AppHandle) -> Result<(f64, f64, Option<String>), String> {
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || location::start(tx)).map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(30)))
            .await
            .map_err(|e| e.to_string())?
            .unwrap_or_else(|_| Err("Couldn't get your location in time. Pick your state and city instead.".into()))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Err("Location isn't available here. Pick your state and city instead.".into())
    }
}

/// Live dictation: start listening. Text arrives as "dictation" events.
#[tauri::command]
async fn dictation_start(app: tauri::AppHandle, locale: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        let app2 = app.clone();
        app.run_on_main_thread(move || {
            let _ = tx.send(dictation::start(app2, locale));
        })
        .map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(10)))
            .await
            .map_err(|e| e.to_string())?
            .unwrap_or_else(|_| Err("Dictation didn't start. Try again.".into()))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, locale);
        Err("Dictation is available in the Mac app".into())
    }
}

/// Stop listening. With `cancel`, the text is dropped.
#[tauri::command]
fn dictation_stop(app: tauri::AppHandle, cancel: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        app.run_on_main_thread(move || dictation::stop(cancel)).map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, cancel);
        Ok(())
    }
}

/// Restart with fresh keys after the user adds or removes one. Runs off the main thread.
#[tauri::command]
async fn restart_runner(app: tauri::AppHandle) -> RunnerInfo {
    let _ = tauri::async_runtime::spawn_blocking(move || start_runner(&app)).await;
    runner_info()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            // Start the runner in the background so the window opens immediately.
            {
                use tauri::Manager;
                let dir = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("reco"));
                let _ = std::fs::create_dir_all(&dir);
                let _ = DATA_DIR.set(dir);
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                // Normally the encrypted file is there and reading it is instant.
                let have_file = secrets_path().map(|p| p.exists()).unwrap_or(false);
                if have_file {
                    let _ = secrets();
                }
                start_runner(&handle);
                watch_runner(handle.clone());
                // First launch after the Keychain era: macOS may ask before Reco can move the
                // keys. The app is already usable meanwhile; restart the runner once they're in.
                if !have_file && secrets().is_ok() {
                    start_runner(&handle);
                }
            });
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_models,
            save_provider,
            list_saved_providers,
            delete_provider,
            set_default_provider,
            set_provider_model,
            detect_opencode,
            save_vault_field,
            vault_status,
            runner_info,
            delete_all_keys,
            data_dir,
            restart_runner,
            locate,
            dictation_start,
            dictation_stop,
            opencode_models,
            save_service_key,
            service_key_status,
            delete_service_key,
            export::export_markdown,
            export::export_docx,
            #[cfg(target_os = "macos")]
            export::export_pdf
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_url_must_be_https_except_localhost() {
        assert!(validate_base("https://api.together.xyz/v1/").is_ok());
        assert_eq!(validate_base("https://api.together.xyz/v1/").unwrap(), "https://api.together.xyz/v1");
        assert!(validate_base("http://localhost:11434/v1").is_ok());
        assert!(validate_base("http://127.0.0.1:1234/v1").is_ok());
        assert!(validate_base("http://api.example.com/v1").is_err());
        assert!(validate_base("ftp://example.com").is_err());
        assert!(validate_base("not a url").is_err());
    }

    #[test]
    fn secrets_file_opens_only_on_the_same_mac() {
        let sealed = seal("AAAA-1111-BBBB-2222", b"{\"k\":\"sk-test\"}").unwrap();
        assert!(!sealed.windows(7).any(|w| w == b"sk-test"), "nothing readable in the file");
        assert_eq!(unseal("AAAA-1111-BBBB-2222", &sealed).unwrap(), b"{\"k\":\"sk-test\"}");
        assert!(unseal("CCCC-3333-DDDD-4444", &sealed).is_err(), "another Mac can't open it");
        let mut tampered = sealed.clone();
        *tampered.last_mut().unwrap() ^= 1;
        assert!(unseal("AAAA-1111-BBBB-2222", &tampered).is_err(), "edits are detected");
        assert_ne!(seal("AAAA-1111-BBBB-2222", b"x").unwrap(), seal("AAAA-1111-BBBB-2222", b"x").unwrap(), "fresh salt and nonce each time");
    }

    #[test]
    fn this_macs_id_is_readable() {
        assert!(machine_id().unwrap().len() >= 16);
    }

    #[test]
    fn default_provider_moves_to_the_front() {
        let row = |p: &str| SavedProvider { provider: p.into(), label: p.into(), base_url: None, model: "m".into(), last4: "1234".into(), saved_at: 0 };
        let mut list = vec![row("sarvam"), row("opencode"), row("gemini")];
        assert!(make_default(&mut list, "gemini"));
        assert_eq!(list.iter().map(|p| p.provider.as_str()).collect::<Vec<_>>(), ["gemini", "sarvam", "opencode"]);
        assert!(!make_default(&mut list, "openai"));
    }

    #[test]
    fn keys_in_urls_are_rejected() {
        assert!(validate_base("https://user:sk-secret@api.example.com/v1").is_err());
    }

    #[test]
    fn known_providers_have_fixed_endpoints() {
        assert_eq!(base_for("anthropic", None).unwrap(), "https://api.anthropic.com/v1");
        assert_eq!(base_for("openai", Some("https://evil.example")).unwrap(), "https://api.openai.com/v1");
        assert!(base_for("custom", None).is_err());
        assert!(base_for("nope", None).is_err());
    }

    #[test]
    fn last4_is_safe_for_short_and_unicode_keys() {
        assert_eq!(last4("sk-ant-abcdef1234"), "1234");
        assert_eq!(last4("ab"), "ab");
        assert_eq!(last4("ключ-ключ"), "ключ");
    }

    #[test]
    fn composio_says_which_key_to_use() {
        assert!(wrong_key_type("composio", "ck_abc").unwrap().contains("ak_"));
        assert!(wrong_key_type("composio", "uak_abc").is_some());
        assert!(wrong_key_type("composio", "ak_abc").is_none());
        assert!(wrong_key_type("tinyfish", "ck_abc").is_none());
    }

    #[test]
    fn only_allowlisted_services_reach_the_keychain() {
        assert!(check_service("tavily").is_ok());
        assert!(check_service("composio").is_ok());
        assert!(check_service("provider:anthropic").is_err());
        assert!(check_service("../../etc").is_err());
    }

    /// Hits the real APIs with a fake key. Run with: cargo test -- --ignored
    #[test]
    #[ignore]
    fn live_services_reject_a_fake_key() {
        for s in SERVICES {
            let r = tauri::async_runtime::block_on(verify_service_key(s, "fake-key-0000000000000000"));
            assert!(r.is_err(), "{s} accepted a fake key");
        }
    }

    #[test]
    #[ignore]
    fn live_providers_reject_a_fake_key() {
        for p in ["anthropic", "openai"] {
            let base = base_for(p, None).unwrap();
            let r = tauri::async_runtime::block_on(fetch_models(p, &base, "sk-not-a-real-key-000000"));
            assert_eq!(r.err().as_deref(), Some("The provider rejected this API key"), "{p}");
        }
    }
}
