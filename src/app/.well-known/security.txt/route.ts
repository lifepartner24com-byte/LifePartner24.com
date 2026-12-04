import { NextResponse } from "next/server";

export function GET(): NextResponse {
  const body = [
    "Contact: mailto:Lifepartner24.com@gmail.com",
    "Expires: 2027-06-01T00:00:00.000Z",
    "Preferred-Languages: en, te, hi",
    "Canonical: https://lifepartner24.com/.well-known/security.txt",
    "",
  ].join("\n");

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
