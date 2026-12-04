import jsQR from "jsqr";
import sharp from "sharp";

const GATEWAY_HOSTS = [
  "razorpay.com",
  "checkout.razorpay.com",
  "stripe.com",
  "js.stripe.com",
  "payu.in",
  "paytm.com",
  "securegw.paytm.in",
  "cashfree.com",
  "sdk.cashfree.com",
  "phonepe.com",
  "ccavenue.com",
  "instamojo.com",
  "paypal.com",
  "billdesk.com",
];

const PAYMENT_FIELD_PATTERN =
  /<input\b[^>]*(?:name|id|placeholder|autocomplete)\s*=\s*["'][^"']*(?:card_?num|cc-number|cvv|cvc|expiry|upi_?id|vpa|ifsc|bank_?account|account_?number)[^"']*["']/i;

const UPI_LINK_PATTERN = /upi:\/\/pay/i;
// Matches UPI handles without dots in domain (e.g. name@okicici, pay@ybl) so normal emails (x@gmail.com) don't false-positive
const UPI_HANDLE_PATTERN = /\b[\w.-]{2,}@(?!\S*\.)[a-z]{2,}\b/i;
const IFSC_PATTERN = /\b[A-Z]{4}0[A-Z0-9]{6}\b/;
const BANK_ACCOUNT_TEXT_PATTERN =
  /\b(?:account\s*no\.?|a\/c\s*no\.?|bank\s*account)\s*[:\-]?\s*\d{9,18}\b/i;

export interface PaymentGuardFinding {
  rule: string;
  detail: string;
}

export function scanHtmlForOffsitePaymentViolations(
  html: string,
): PaymentGuardFinding[] {
  const findings: PaymentGuardFinding[] = [];

  if (PAYMENT_FIELD_PATTERN.test(html)) {
    findings.push({
      rule: "payment_form_field",
      detail: "HTML contains prohibited payment form input attributes",
    });
  }

  if (UPI_LINK_PATTERN.test(html)) {
    findings.push({
      rule: "upi_deeplink",
      detail: "HTML contains prohibited upi:// link",
    });
  }

  const strippedText = html.replace(/<[^>]+>/g, " ");
  const upiMatch = strippedText.match(UPI_HANDLE_PATTERN);
  if (upiMatch) {
    findings.push({
      rule: "upi_handle",
      detail: `Prohibited UPI handle pattern detected: ${upiMatch[0]}`,
    });
  }

  const ifscMatch = strippedText.match(IFSC_PATTERN);
  if (ifscMatch) {
    findings.push({
      rule: "ifsc_code",
      detail: `Prohibited IFSC pattern detected: ${ifscMatch[0]}`,
    });
  }

  const acctMatch = strippedText.match(BANK_ACCOUNT_TEXT_PATTERN);
  if (acctMatch) {
    findings.push({
      rule: "bank_account_number",
      detail: "Prohibited bank account number pattern detected",
    });
  }

  const lowerHtml = html.toLowerCase();
  for (const host of GATEWAY_HOSTS) {
    if (lowerHtml.includes(host)) {
      findings.push({
        rule: "gateway_host",
        detail: `Prohibited payment gateway reference '${host}'`,
      });
    }
  }

  return findings;
}

export async function scanImageForQrCode(
  imageBuffer: Buffer,
): Promise<PaymentGuardFinding | null> {
  const { data, info } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const clamped = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  const decoded = jsQR(clamped, info.width, info.height);
  if (decoded) {
    return {
      rule: "qr_code_detected",
      detail: `Rendered image contains a QR code payload (${decoded.data.slice(0, 32)})`,
    };
  }
  return null;
}
