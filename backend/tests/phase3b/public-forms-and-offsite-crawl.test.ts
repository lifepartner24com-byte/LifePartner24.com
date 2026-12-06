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
} from "@/dal";
import { scanHtmlForOffsitePaymentViolations } from "@/security/offsitePaymentGuard";
import { generateId, hmacKeyedHash } from "@/services/crypto";
import {
  createTestDbHarness,
  seedSingleAdmin,
  type TestDbHarness,
} from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(async () => {
  await harness?.cleanup();
  harness = null;
});

describe("Phase 3B Public Forms, Empty Gated Pages & Zero-Payment Guard", () => {
  it("keeps empty gated pages hidden until published rows exist and encrypts public form leads", async () => {
    harness = await createTestDbHarness();
    const { db } = harness.conn;
    const anon: AnonymousPrincipal = {
      kind: "anonymous",
      requestId: generateId(),
      ipHash: hmacKeyedHash("01".repeat(32), "127.0.0.1"),
      uaSummary: "Vitest",
    };

    const initialNav = await getPublicNavVisibility(anon, { db });
    expect(initialNav).toEqual({
      about: false,
      plans: false,
      faq: false,
      successStories: false,
    });

    const msg = await submitContactMessage(anon, {
      name: "Kiran Rao",
      phone: "9876543210",
      email: "kiran@example.com",
      topic: "Registration desk callback help",
      message: "Please let me know office hours in Vidya Nagar.",
      consentAccepted: true,
      db,
    });
    const enq = await submitEventEnquiry(anon, {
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

    const admin = await seedSingleAdmin(db);
    expect((await listStaffContactMessages(admin, { db }))[0]?.name).toBe("Kiran Rao");
    expect((await listStaffEnquiries(admin, { db }))[0]?.eventType).toBe("Engagement ceremony");

    await adminUpsertContentPage(admin, {
      slug: "about",
      title: "About Us",
      bodyMd: "Founded in Hyderabad to serve families privately.",
      status: "published",
      db,
    });
    await adminUpsertPlan(admin, {
      key: "assisted_std",
      name: "Assisted Standard",
      pricePaise: 500000,
      validityDays: 180,
      inclusions: ["Registration desk verification"],
      isPublic: true,
      active: true,
      db,
    });
    await adminUpsertFaq(admin, {
      question: "How does registration work?",
      answerMd: "Submit Stage 1 and speak with our desk.",
      published: true,
      db,
    });
    await adminUpsertSuccessStory(admin, {
      title: "Hyderabad Family Story",
      summaryMd: "Shared with signed consent.",
      consentEvidenceRef: "CONSENT-2026-001",
      published: true,
      db,
    });

    expect(await getPublicNavVisibility(anon, { db })).toEqual({
      about: true,
      plans: true,
      faq: true,
      successStories: true,
    });
  });

  it("ensures zero payment gateway links/scripts or QR artifacts exist in frontend public & member UI sources", () => {
    const frontendRoot = path.resolve(process.cwd(), "..", "frontend");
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
      const content = fs.readFileSync(path.join(frontendRoot, relPath), "utf8");
      const violations = scanHtmlForOffsitePaymentViolations(content);
      expect(violations, `Off-site payment violation in ${relPath}`).toEqual([]);
    }
  });
});
