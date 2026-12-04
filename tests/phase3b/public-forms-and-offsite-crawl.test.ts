import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  adminUpsertContentPage,
  adminUpsertFaq,
  adminUpsertPlan,
  adminUpsertSuccessStory,
  getPublicNavVisibility,
  listStaffContactMessages,
  listStaffEnquiries,
  submitContactMessage,
  submitEventEnquiry,
  type AnonymousPrincipal,
  type StaffPrincipal,
} from "@/server/dal";
import { staffUsers } from "@/server/db/schema";
import { scanHtmlForOffsitePaymentViolations } from "@/server/security/offsitePaymentGuard";
import { generateId, hmacKeyedHash } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function createAdmin(db: TestDbHarness["conn"]["db"]): StaffPrincipal {
  const id = generateId();
  const now = Date.now();
  db.insert(staffUsers)
    .values({
      id,
      username: `adm_${id}`,
      displayName: "Admin Staff",
      passwordHash: "hash",
      mfaEnrolledAt: now,
      status: "active",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return {
    kind: "staff",
    staffId: id,
    displayName: "Admin Staff",
    roles: ["admin"],
    sessionId: `ss_${id}`,
    mfa: true,
    accessJwtSub: `sub_${id}`,
    requestId: generateId(),
  };
}

describe("Phase 3B Public Forms, Empty Gated Pages & Zero-Payment Guard", () => {
  it("keeps empty gated pages hidden until published rows exist and encrypts public form leads", () => {
    harness = createTestDbHarness();
    const { db } = harness.conn;
    const anon: AnonymousPrincipal = {
      kind: "anonymous",
      requestId: generateId(),
      ipHash: hmacKeyedHash("01".repeat(32), "127.0.0.1"),
      uaSummary: "Vitest",
    };

    // FR-002: Initially empty -> all gated editorial/plan routes hidden from nav
    const initialNav = getPublicNavVisibility(anon, { db });
    expect(initialNav).toEqual({
      about: false,
      plans: false,
      faq: false,
      successStories: false,
    });

    // Submit public contact & event management enquiry
    const msg = submitContactMessage(anon, {
      name: "Kiran Rao",
      phone: "9876543210",
      email: "kiran@example.com",
      topic: "Registration desk callback help",
      message: "Please let me know office hours in Vidya Nagar.",
      consentAccepted: true,
      db,
    });
    const enq = submitEventEnquiry(anon, {
      name: "Meena Sharma",
      phone: "+91 91234 56789",
      eventType: "Engagement ceremony",
      city: "Hyderabad",
      message: "Looking for engagement venue and decor assistance for 150 guests.",
      consentAccepted: true,
      db,
    });
    expect(msg.id).toBeTruthy();
    expect(enq.id).toBeTruthy();

    // Staff Admin publishes real rows & decrypts leads
    const admin = createAdmin(db);
    expect(listStaffContactMessages(admin, { db })[0]?.name).toBe("Kiran Rao");
    expect(listStaffEnquiries(admin, { db })[0]?.eventType).toBe("Engagement ceremony");

    adminUpsertContentPage(admin, {
      slug: "about",
      title: "About Us",
      bodyMd: "Founded in Hyderabad to serve families privately.",
      status: "published",
      db,
    });
    adminUpsertPlan(admin, {
      key: "assisted_std",
      name: "Assisted Standard",
      pricePaise: 500000,
      validityDays: 180,
      inclusions: ["Registration desk verification"],
      isPublic: true,
      active: true,
      db,
    });
    adminUpsertFaq(admin, {
      question: "How does registration work?",
      answerMd: "Submit Stage 1 and speak with our desk.",
      published: true,
      db,
    });
    adminUpsertSuccessStory(admin, {
      title: "Hyderabad Family Story",
      summaryMd: "Shared with signed consent.",
      consentEvidenceRef: "CONSENT-2026-001",
      published: true,
      db,
    });

    expect(getPublicNavVisibility(anon, { db })).toEqual({
      about: true,
      plans: true,
      faq: true,
      successStories: true,
    });
  });

  it("ensures zero payment gateway links/scripts or QR artifacts exist in public & member UI sources", () => {
    const publicAndMemberFiles = [
      "src/app/page.tsx",
      "src/app/how-it-works/page.tsx",
      "src/app/event-management/page.tsx",
      "src/app/contact/page.tsx",
      "src/app/thank-you/page.tsx",
      "src/app/login/page.tsx",
      "src/app/account/page.tsx",
      "src/components/SiteChrome.tsx",
      "src/components/PublicForms.tsx",
      "src/components/MemberDashboardClient.tsx",
      "src/components/Stage1IntakeWizard.tsx",
      "src/components/Stage2BiodataClient.tsx",
    ];

    for (const relPath of publicAndMemberFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      const violations = scanHtmlForOffsitePaymentViolations(content);
      expect(violations, `Off-site payment violation in ${relPath}`).toEqual([]);
    }
  });
});
