//! Reco desktop shell.
//!
//! Secrets (model API keys, Composio, browser and search provider keys) never live in the web layer.
//! They are kept together in one Keychain item (see `Secrets`).
//! The UI hands a key over once; Rust tests it against the provider, then stores it in the
//! macOS Keychain. Only non-secret metadata (provider, model, last 4 characters) comes back.

use serde::{Deserialize, Serialize};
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

/// Every secret Reco keeps, in ONE Keychain item.
///
/// macOS ties a Keychain item to the signature of the app that created it. Builds signed ad hoc
/// get a new signature each time, so after an update macOS asks before each item can be read.
/// One item means at most one "Always Allow" per new build instead of one per key.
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

const SECRETS: &str = "secrets-v1";
static CACHE: std::sync::Mutex<Option<Secrets>> = std::sync::Mutex::new(None);
static LOADING: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Last Keychain failure (e.g. the user clicked Deny), shown in the app.
static KEYCHAIN_ERROR: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

fn entry(account: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, account).map_err(|e| format!("Keychain unavailable: {e}"))
}

/// Read the one-item store once per launch (this is where macOS may ask for permission).
fn secrets() -> Result<Secrets, String> {
    if let Some(s) = CACHE.lock().unwrap().clone() {
        return Ok(s);
    }
    let _one_at_a_time = LOADING.lock().unwrap();
    if let Some(s) = CACHE.lock().unwrap().clone() {
        return Ok(s);
    }
    let loaded = match entry(SECRETS)?.get_password() {
        Ok(raw) => serde_json::from_str(&raw).map_err(|_| "Reco's saved keys are unreadable. Remove them in Settings and add them again.".to_string())?,
        Err(keyring::Error::NoEntry) => migrate_legacy(),
        Err(e) => {
            let msg = format!("Reco can't read your saved keys from the Keychain ({e}). Reopen Reco and click Always Allow.");
            *KEYCHAIN_ERROR.lock().unwrap() = Some(msg.clone());
            return Err(msg);
        }
    };
    *KEYCHAIN_ERROR.lock().unwrap() = None;
    *CACHE.lock().unwrap() = Some(loaded.clone());
    Ok(loaded)
}

fn update(f: impl FnOnce(&mut Secrets)) -> Result<(), String> {
    let mut s = secrets()?;
    f(&mut s);
    let json = serde_json::to_string(&s).map_err(|e| e.to_string())?;
    entry(SECRETS)?.set_password(&json).map_err(|e| format!("Couldn't write to the Keychain: {e}"))?;
    *CACHE.lock().unwrap() = Some(s);
    Ok(())
}

/// Older builds stored one Keychain item per key. Fold them into the single item, once.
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
    let found = !s.index.is_empty() || !s.services.is_empty() || !s.vault.is_empty();
    if found {
        if let Ok(json) = serde_json::to_string(&s) {
            if entry(SECRETS).and_then(|e| e.set_password(&json).map_err(|e| e.to_string())).is_ok() {
                delete_legacy();
            }
        }
    }
    s
}

fn delete_legacy() {
    let mut accts: Vec<String> = vec![INDEX.into()];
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

/// Test a key and return the models it can use. With no key, re-tests the saved one.
#[tauri::command]
async fn list_models(provider: String, api_key: Option<String>, base_url: Option<String>) -> Result<Vec<ModelInfo>, String> {
    let (key, base_url) = resolve_key(&provider, api_key, base_url)?;
    let base = base_for(&provider, base_url.as_deref())?;
    fetch_models(&provider, &base, &key).await
}

/// Re-verifies the key and model, then stores the key in the Keychain.
#[tauri::command]
async fn save_provider(
    provider: String,
    label: String,
    api_key: Option<String>,
    base_url: Option<String>,
    model: String,
) -> Result<SavedProvider, String> {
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
/// before it's saved, so a typo or a random string never ends up in the Keychain.
const SERVICES: &[&str] = &["composio", "tinyfish", "firecrawl", "tavily", "exa", "brave", "browserbase", "steel"];

fn check_service(service: &str) -> Result<(), String> {
    if SERVICES.contains(&service) {
        Ok(())
    } else {
        Err("Unknown service".into())
    }
}

/// A cheap authenticated request per service: 2xx means the key works.
async fn verify_service_key(service: &str, key: &str) -> Result<(), String> {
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

/// Verifies the key with the service, then stores it in the Keychain. Returns the last 4 characters.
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

/// Everything the runner needs from the Keychain, as JSON for its environment.
/// `None` until the Keychain has been read (it may be waiting for the user's permission).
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
    // Gather everything slow (Keychain reads) before taking the lock.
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
    /// "loading" while macOS may be asking for permission, "ready", or "error".
    keychain: &'static str,
    keychain_error: Option<String>,
}

fn keychain_status() -> (&'static str, Option<String>) {
    if let Some(e) = KEYCHAIN_ERROR.lock().unwrap().clone() {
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

/// Delete account: every model key, service key and private detail Reco stored in the Keychain.
#[tauri::command]
async fn delete_all_keys() -> Result<(), String> {
    match entry(SECRETS)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => {}
        Err(e) => return Err(format!("Couldn't remove your keys: {e}")),
    }
    delete_legacy();
    *CACHE.lock().unwrap() = Some(Secrets::default());
    Ok(())
}

/// Where cases, files and memory live, for "Show in Finder".
#[tauri::command]
fn data_dir(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    app.path().app_data_dir().map(|p| p.to_string_lossy().to_string()).map_err(|e| e.to_string())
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
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            // Start the runner in the background so the window opens immediately.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                // Start right away so the app is usable even while macOS asks about the Keychain…
                start_runner(&handle);
                watch_runner(handle.clone());
                // …then read the keys (this may wait for "Always Allow") and restart with them.
                if secrets().is_ok() {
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
            detect_opencode,
            save_vault_field,
            vault_status,
            runner_info,
            delete_all_keys,
            data_dir,
            restart_runner,
            opencode_models,
            save_service_key,
            service_key_status,
            delete_service_key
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
