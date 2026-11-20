import { AwsClient } from "aws4fetch";

/**
 * Case files mirrored to an S3-compatible bucket (Backblaze B2, Cloudflare R2, or any S3), so they
 * survive a new Mac and sync between devices. Files stay on this Mac too; the bucket is a copy.
 * The keys come from Reco's encrypted secrets file and never reach the model.
 */
export interface StorageConfig {
  provider: "b2" | "r2" | "s3";
  /** e.g. https://s3.us-west-004.backblazeb2.com or https://<account>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  keyId: string;
  secret: string;
  /** Folder inside the bucket, so several people can share one (each with a key limited to it). */
  prefix?: string;
}

export function parseStorage(raw: string | undefined): StorageConfig | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as StorageConfig;
    return c.endpoint && c.bucket && c.keyId && c.secret ? c : null;
  } catch {
    return null;
  }
}

/** The signing region: B2's is in its endpoint, R2 uses "auto". */
function regionOf(c: StorageConfig) {
  if (c.provider === "r2") return "auto";
  return new URL(c.endpoint).hostname.match(/s3\.([a-z0-9-]+)\./)?.[1] ?? "us-east-1";
}

export class FileSync {
  private aws: AwsClient;
  constructor(readonly cfg: StorageConfig) {
    this.aws = new AwsClient({ accessKeyId: cfg.keyId, secretAccessKey: cfg.secret, service: "s3", region: regionOf(cfg) });
  }

  /** The object key for a path inside Reco's folder. */
  key(path: string) {
    const prefix = (this.cfg.prefix ?? "").replace(/^\/+|\/+$/g, "");
    return [prefix, path].filter(Boolean).join("/");
  }

  private url(key: string) {
    const base = this.cfg.endpoint.replace(/\/+$/, "");
    return `${base}/${encodeURIComponent(this.cfg.bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  private async check(res: Response, what: string) {
    if (res.ok) return res;
    const body = (await res.text().catch(() => "")).match(/<Message>([^<]+)<\/Message>/)?.[1];
    if (res.status === 403) throw new Error(`The bucket refused the key${body ? `: ${body}` : ""}. Check the key can read and write this bucket.`);
    if (res.status === 404) throw new Error(`Bucket "${this.cfg.bucket}" wasn't found at that endpoint.`);
    throw new Error(`${what} failed (${res.status})${body ? `: ${body}` : ""}`);
  }

  async put(key: string, bytes: Uint8Array, type = "application/octet-stream") {
    await this.check(await this.aws.fetch(this.url(key), { method: "PUT", body: new Blob([bytes as BlobPart]), headers: { "content-type": type } }), "Upload");
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.check(await this.aws.fetch(this.url(key)), "Download");
    return Buffer.from(await res.arrayBuffer());
  }

  async remove(key: string) {
    await this.aws.fetch(this.url(key), { method: "DELETE" });
  }

  /** Proves the key can write, read and delete in the bucket. */
  async test() {
    const k = this.key(`.reco-check-${Date.now()}`);
    await this.put(k, new TextEncoder().encode("ok"), "text/plain");
    const back = await this.get(k);
    await this.remove(k);
    if (back.toString() !== "ok") throw new Error("The bucket answered, but the test file came back different.");
  }
}

/**
 * Reco Cloud's storage: files go to Reco's bucket under the person's own folder, through
 * short-lived URLs signed by the reco-connect function. The app never holds the bucket keys.
 */
export class CloudFileSync {
  constructor(private base: string, private token: () => string | null) {}

  key(path: string) {
    return path.replace(/^\/+/, "");
  }

  private async signed(op: "put" | "get" | "delete", path: string) {
    const token = this.token();
    if (!token) throw new Error("Sign in to Reco to use Reco Cloud storage.");
    const res = await fetch(`${this.base}/files/sign`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ op, path }),
    });
    const j = (await res.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
    if (!res.ok || !j.url) throw new Error(j.error?.message ?? `Reco Cloud storage answered ${res.status}`);
    return j.url;
  }

  async put(key: string, bytes: Uint8Array, type = "application/octet-stream") {
    const res = await fetch(await this.signed("put", key), { method: "PUT", body: new Blob([bytes as BlobPart]), headers: { "content-type": type } });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  }

  async get(key: string): Promise<Buffer> {
    const res = await fetch(await this.signed("get", key));
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async remove(key: string) {
    await fetch(await this.signed("delete", key), { method: "DELETE" });
  }

  async test() {
    const k = this.key(`.reco-check-${Date.now()}`);
    await this.put(k, new TextEncoder().encode("ok"), "text/plain");
    const back = await this.get(k);
    await this.remove(k);
    if (back.toString() !== "ok") throw new Error("Reco Cloud storage answered, but the test file came back different.");
  }
}
