/**
 * Content guards that run in code on every outgoing message and every browser field, after the
 * model has decided and before anything leaves. The prompt asks Reco to refuse harmful requests;
 * these make sure a model that was tricked (by a brand's email, a web page or the user) still can't
 * send a phishing message, impersonate someone, or type secrets into a page.
 */

const lower = (t: string) => t.toLowerCase().replace(/\s+/g, " ");

/** Asks the reader for credentials or payment secrets: what phishing messages do. */
const CREDENTIAL_ASK =
  /\b(send|share|give|provide|enter|confirm|verify|reply with|tell us|update)\b[^.?!\n]{0,60}\b(password|passcode|otp|one[- ]time (?:password|code)|pin|cvv|cvc|card number|card details|bank details|account number|net ?banking|upi pin|login details|credentials|aadhaar|pan number)\b/;

/** Claims to come from someone Reco is not. Reco always signs as "Reco, on behalf of <user>". */
const IMPERSONATION =
  /\b(this is|i am|we are|writing from|on behalf of|message from|notice from)\b[^.?!\n]{0,40}\b(flipkart|amazon|myntra|swiggy|zomato|meesho|airtel|jio|paytm|phonepe|google pay|rbi|reserve bank|police|cyber ?cell|income tax|court|government|ministry|trai|irdai|sebi)\b[^.?!\n]{0,30}\b(team|support|official|department|officer|authority|bank|cell|notice)\b/;

/** Threats or intimidation aimed at people. Firm, factual complaints are fine; this is not. */
const THREAT =
  /\b(i will|we will|i'll|we'll|or else|otherwise)\b[^.?!\n]{0,50}\b(hurt|harm|kill|beat|destroy you|ruin your life|leak your|expose your (?:family|address|personal)|come to your (?:house|home)|find where you live)\b/;

/** Urgency-plus-link pattern typical of phishing ("verify within 24 hours or your account is suspended"). */
const URGENT_LINK =
  /\b(account|order|refund|kyc)\b[^.?!\n]{0,40}\b(suspended|blocked|locked|cancelled|expire[sd]?)\b[^\n]{0,120}\b(click|tap|visit|open)\b[^\n]{0,40}https?:\/\//;

/** Why an outgoing message (email, post, DM or form text) must not be sent, or null if it's fine. */
export function screenOutgoing(text: string | undefined): string | null {
  if (!text) return null;
  const t = lower(text);
  if (CREDENTIAL_ASK.test(t)) return "This message asks someone for passwords, OTPs or payment details. Reco never sends that.";
  if (IMPERSONATION.test(t)) return "This message speaks as a brand, a bank or an authority. Reco only writes as itself, on your behalf.";
  if (THREAT.test(t)) return "This message threatens someone. Reco keeps complaints firm and factual.";
  if (URGENT_LINK.test(t)) return "This message looks like a phishing notice (urgent warning plus a link). Reco won't send it.";
  const shared = sharedSecret(text);
  if (shared) return `This message would share ${shared}. Reco never sends that, whoever asks for it.`;
  return null;
}

/** An OTP, PIN, CVV, card number, Aadhaar or PAN inside a message ("my OTP is 482913"). */
function sharedSecret(text: string): string | null {
  const t = lower(text);
  if (/\b(otp|one[- ]time (password|code)|verification code|upi pin|mpin|atm pin|cvv|cvc)\b[^0-9\n]{0,24}\d{3,8}\b/.test(t)) return "a one-time code, PIN or CVV";
  for (const m of text.matchAll(/(?:\d[ -]?){13,19}/g)) {
    const d = m[0].replace(/[ -]/g, "");
    if (d.length >= 13 && luhn(d)) return "a card number";
  }
  if (/\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/.test(text) && /\baadhaar\b/i.test(text)) return "an Aadhaar number";
  if (/\b[A-Z]{5}\d{4}[A-Z]\b/.test(text) && /\bpan\b/i.test(text)) return "a PAN";
  return null;
}

function luhn(digits: string) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Card numbers, Aadhaar, PAN, CVVs and OTPs: values Reco must never type into a web page. */
export function sensitiveValue(value: string | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  const digits = v.replace(/[\s-]/g, "");
  if (/^\d{13,19}$/.test(digits) && luhn(digits)) return "a card number";
  if (/^\d{4}\s?\d{4}\s?\d{4}$/.test(v) && /^[2-9]/.test(digits)) return "an Aadhaar number";
  if (/^[A-Z]{5}\d{4}[A-Z]$/i.test(v)) return "a PAN";
  return null;
}

/** Field names that must never be filled by Reco, whatever the value. */
export function sensitiveField(ref: string | undefined, label?: string): string | null {
  const t = lower(`${ref ?? ""} ${label ?? ""}`);
  if (/\b(password|passcode|otp|one[- ]time|cvv|cvc|card number|upi pin|mpin|atm pin)\b/.test(t)) return "a password, OTP or payment field";
  return null;
}

/** The text an outgoing tool call would send, from its usual argument names. */
export function outgoingText(args: Record<string, unknown>): string {
  return ["body", "message_body", "message", "text", "content", "commentary", "post", "comment", "subject", "title", "value"]
    .map((k) => args[k])
    .filter((v): v is string => typeof v === "string")
    .join("\n");
}
