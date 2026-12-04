export async function apiRequest<T>(
  url: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    csrfToken?: string | null;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.csrfToken) {
    headers["x-csrf-token"] = options.csrfToken;
  }

  const res = await fetch(url, {
    method: options.method ?? "GET",
    headers,
    credentials: "same-origin",
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await res.json().catch(() => ({})) : {};

  if (!res.ok) {
    const errMsg =
      typeof payload?.error === "string"
        ? payload.error
        : `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }

  return payload as T;
}

export function formatIstDateTime(ms: number | null | undefined): string {
  if (!ms) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(ms));
}

export function formatIstDate(ms: number | null | undefined): string {
  if (!ms) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(new Date(ms));
}

export function formatInrFromPaise(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100);
}

export function formatHeightCm(cm: number | null | undefined): string {
  if (!cm) return "Not stated";
  const totalInches = Math.round(cm / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${cm} cm (${feet}' ${inches}")`;
}

export const BRAND_CONTACT = {
  brandName: "Lifepartner24 Matrimony",
  tagline: "Your Dream Partner, Our Commitment",
  communities: "All Hindu Castes · All Christian Denominations",
  phones: [
    { display: "+91 92914 56431", href: "tel:+919291456431" },
    { display: "+91 78010 13853", href: "tel:+917801013853" },
  ],
  email: "Lifepartner24.com@gmail.com",
  address: "1-9-1088/31/13, OU Road, Vidya Nagar, Hyderabad - 500 044",
  fraudNotice:
    "Lifepartner24 will never ask for payment through this website, by link, or by QR code. Payment details are shared only by our registration desk on a call to the number you registered. Pay only to the account in the name of [legal business name — TODO(OI-04)]. Never share your OTP or password with anyone.",
  selfDeclaredAgeNotice:
    "All ages and dates of birth displayed in Lifepartner24 are self-declared and are not government ID-verified.",
} as const;
