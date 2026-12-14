import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle, Mail, MapPin, Phone } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

interface LegalSubsection {
  subheading: string;
  paragraphs?: string[];
  bullets?: string[];
  closingParagraphs?: string[];
}

interface LegalSection {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  orderedList?: string[];
  subsections?: LegalSubsection[];
  closingParagraphs?: string[];
  nestedBullets?: {
    intro: string;
    items: string[];
  };
}

interface LegalDocument {
  eyebrow: string;
  title: string;
  isDraft?: boolean;
  showOfficialContact?: boolean;
  sections: LegalSection[];
}

const LEGAL_DOCS: Record<string, LegalDocument> = {
  privacy: {
    eyebrow: "Legal & Data Protection",
    title: "Privacy Policy",
    showOfficialContact: true,
    sections: [
      {
        id: "introduction",
        heading: "1. Introduction",
        paragraphs: [
          "LifePartner24 respects the privacy of its members and recognises the importance of protecting personal information shared through its matrimonial website, application and offline matchmaking services.",
          "This Privacy Policy explains what information we collect, why we collect it, how it is used, how it may be shared and how members can exercise their privacy rights.",
        ],
      },
      {
        id: "information-we-collect",
        heading: "2. Information We Collect",
        paragraphs: ["Depending on the services used, LifePartner24 may collect:"],
        subsections: [
          {
            subheading: "A. Personal Information",
            bullets: [
              "Full name.",
              "Date of birth and age.",
              "Gender.",
              "Mobile number.",
              "Email address.",
              "Residential location.",
              "Marital status.",
            ],
          },
          {
            subheading: "B. Matrimonial Profile Information",
            bullets: [
              "Educational qualifications.",
              "Occupation and professional details.",
              "Income information, where voluntarily provided.",
              "Family information.",
              "Community or other matrimonial preferences, where voluntarily provided.",
              "Partner preferences.",
              "Photographs and profile descriptions.",
            ],
          },
          {
            subheading: "C. Verification Information",
            bullets: [
              "Mobile number and OTP verification records.",
              "Limited identity-document information where verification is requested.",
              "Verification status and relevant audit records.",
            ],
          },
          {
            subheading: "D. Payment Information",
            bullets: [
              "Membership plan.",
              "Payment amount and transaction reference.",
              "Subscription validity and payment status.",
            ],
            closingParagraphs: [
              "We do not intend to collect complete card numbers, CVV numbers, banking passwords or UPI PINs through ordinary profile registration.",
            ],
          },
          {
            subheading: "E. Technical Information",
            bullets: [
              "IP address.",
              "Browser and device information.",
              "Login records.",
              "Website usage information.",
              "Cookies and related analytics information.",
            ],
          },
        ],
      },
      {
        id: "how-we-use-personal-information",
        heading: "3. How We Use Personal Information",
        paragraphs: ["Information may be used for:"],
        orderedList: [
          "Creating and managing matrimonial profiles.",
          "Displaying profiles to appropriate registered members.",
          "Identifying and suggesting potential matches.",
          "Facilitating communication and matrimonial introductions.",
          "Providing offline matchmaking services.",
          "Verifying mobile numbers and limited identity particulars.",
          "Processing membership subscriptions and payments.",
          "Preventing fraudulent registrations and platform misuse.",
          "Responding to complaints and customer enquiries.",
          "Improving website functionality and user experience.",
          "Complying with legal and regulatory requirements.",
        ],
      },
      {
        id: "profile-visibility-and-disclosure",
        heading: "4. Profile Visibility and Disclosure",
        paragraphs: [
          "4.1. Certain information may be visible to other members depending on account settings, membership features and the permissions provided by the member.",
          "4.2. LifePartner24 may display profile information such as photographs, age, education, occupation, location and matrimonial preferences.",
          "4.3. Sensitive contact information and identity documents shall not be made publicly available by default.",
          "4.4. Information may be shared with a prospective match or their authorised family representative where necessary for an introduction and permitted by the member's privacy settings and applicable law.",
          "4.5. Members should avoid uploading confidential information that is unnecessary for matrimonial matchmaking.",
        ],
      },
      {
        id: "sharing-of-information",
        heading: "5. Sharing of Information",
        paragraphs: ["LifePartner24 may share necessary information with:"],
        bullets: [
          "Other members, in accordance with profile visibility settings.",
          "Authorised family representatives.",
          "Payment gateway providers.",
          "Website hosting and technology service providers.",
          "Identity verification service providers.",
          "Professional advisers where necessary.",
          "Government authorities or law enforcement agencies where legally required.",
        ],
        closingParagraphs: [
          "We do not authorise service providers to use personal information for unrelated purposes.",
          "We do not sell members' personal information to advertisers.",
        ],
      },
      {
        id: "photographs-and-profile-content",
        heading: "6. Photographs and Profile Content",
        paragraphs: [
          "Members may upload photographs and other profile information for matrimonial purposes.",
          "By uploading content, members authorise LifePartner24 to display it according to the applicable privacy settings and use it to provide the requested services.",
          "Members must ensure that they have the right and appropriate consent to upload photographs or information relating to another person.",
          "LifePartner24 shall not use members' matrimonial photographs for unrelated promotional campaigns without the necessary permission or other lawful basis.",
        ],
      },
      {
        id: "data-security",
        heading: "7. Data Security",
        paragraphs: [
          "LifePartner24 will implement reasonable technical and organisational safeguards designed to protect personal information against unauthorised access, disclosure, alteration, loss or misuse.",
          "These measures may include:",
        ],
        bullets: [
          "Access controls.",
          "Password protection.",
          "Secure transmission.",
          "Restricted employee access.",
          "Security monitoring.",
          "Appropriate data backup procedures.",
        ],
        closingParagraphs: ["No internet-based service can guarantee absolute security."],
      },
      {
        id: "data-retention",
        heading: "8. Data Retention",
        paragraphs: [
          "Personal information shall be retained only for as long as necessary for the purposes for which it was collected, subject to applicable legal and regulatory requirements.",
          "Where a member requests account deletion, LifePartner24 will process the request in accordance with applicable law and retain information only where a lawful reason exists.",
        ],
      },
      {
        id: "member-privacy-rights",
        heading: "9. Member Privacy Rights",
        paragraphs: ["Subject to applicable law, members may request:"],
        bullets: [
          "Access to relevant personal information.",
          "Correction of inaccurate information.",
          "Updating of matrimonial profile details.",
          "Withdrawal of consent where processing is based on consent.",
          "Deletion of personal information where legally permissible.",
          "Information regarding complaints and privacy-related requests.",
        ],
        closingParagraphs: [
          "Requests may be submitted through the official contact details below.",
        ],
      },
      {
        id: "cookies-and-analytics",
        heading: "10. Cookies and Analytics",
        paragraphs: ["Our website may use cookies and similar technologies to:"],
        bullets: [
          "Maintain login sessions.",
          "Remember preferences.",
          "Improve website performance.",
          "Understand website usage.",
          "Enhance security.",
        ],
        closingParagraphs: [
          "Where required, consent will be obtained before using non-essential cookies.",
          "Members may manage cookie preferences through the available website settings and browser controls.",
        ],
      },
      {
        id: "childrens-privacy",
        heading: "11. Children's Privacy",
        paragraphs: [
          "LifePartner24 is intended for individuals legally eligible to marry under applicable Indian law.",
          "The platform is not designed to collect matrimonial profiles from children or persons below the applicable legal marriage age.",
          "Parents or guardians must not create misleading or unauthorised profiles for minors.",
        ],
      },
      {
        id: "third-party-services",
        heading: "12. Third-Party Services",
        paragraphs: [
          "Our platform may use external payment gateways, hosting services, analytics providers and verification partners.",
          "Their services may be governed by separate privacy policies. Members should review those policies where relevant.",
        ],
      },
      {
        id: "data-breach-and-security-incidents",
        heading: "13. Data Breach and Security Incidents",
        paragraphs: [
          "If a personal data breach occurs, LifePartner24 will take appropriate steps to investigate, contain and address the incident and provide notifications to affected individuals and authorities where required by applicable law.",
        ],
      },
      {
        id: "changes-to-this-policy",
        heading: "14. Changes to This Policy",
        paragraphs: [
          "This Privacy Policy may be updated periodically to reflect changes in services, technology or applicable legal requirements.",
          "Material updates will be communicated through appropriate website or application notifications.",
        ],
      },
      {
        id: "applicable-law",
        heading: "15. Applicable Law",
        paragraphs: [
          "This Privacy Policy shall be interpreted in accordance with applicable Indian data protection and information technology laws, including the Digital Personal Data Protection Act, 2023 and the rules thereunder as and when applicable.",
        ],
      },
    ],
  },
  terms: {
    eyebrow: "Legal & Service Terms",
    title: "Terms and Conditions of Service",
    sections: [
      {
        id: "introduction",
        heading: "1. Introduction",
        paragraphs: [
          "LifePartner24 is a matrimonial matchmaking service operating through an online platform and offline facilities. The platform is intended to help eligible individuals and their families identify and connect with prospective marriage partners.",
          "By registering, purchasing a membership, submitting a matrimonial profile or using any service offered by LifePartner24, you agree to comply with these Terms and Conditions.",
        ],
      },
      {
        id: "nature-of-business",
        heading: "2. Nature of Business and Role of LifePartner24",
        paragraphs: [
          "LifePartner24 functions as a matrimonial introduction and matchmaking facilitator. Its services include:",
        ],
        bullets: [
          "Registration and display of matrimonial profiles.",
          "Providing access to prospective bride and groom profiles.",
          "Suggesting potential matches based on information and preferences.",
          "Facilitating communication and introductions between interested members and families.",
          "Offering paid membership and additional matchmaking facilities.",
          "Providing offline assistance and coordination where applicable.",
        ],
        closingParagraphs: [
          "LifePartner24 does not make marriage decisions on behalf of members and does not act as a guarantor of any matrimonial relationship.",
        ],
      },
      {
        id: "no-guarantee",
        heading: "3. No Guarantee of Match, Compatibility or Marriage",
        paragraphs: [
          "3.1. LifePartner24 provides a platform to discover and connect with prospective matrimonial partners. It does not promise that every registered member will receive suitable proposals or find a life partner.",
          "3.2. The profiles and match suggestions displayed by LifePartner24 are intended to assist members in identifying potential matrimonial connections.",
          "3.3. The company makes no assurance that a suggested match will be compatible in terms of personality, lifestyle, financial circumstances, education, family values, expectations or long-term interests.",
          "3.4. The company does not guarantee successful communication, acceptance of proposals, engagement, marriage or continuation of any relationship initiated through its services.",
          "3.5. The final decision to communicate, meet, accept or reject a proposal and proceed with marriage rests solely with the concerned individuals and their families.",
        ],
      },
      {
        id: "profile-and-family-background-disclaimer",
        heading: "4. Profile and Family Background Disclaimer",
        paragraphs: [
          "4.1. Members are responsible for the information they submit, including their name, age, education, occupation, income, marital status, photographs, family details and other personal particulars.",
          "4.2. LifePartner24 provides profile-display and introduction facilities and does not independently investigate or certify the complete family background, reputation, character, financial position, social standing, property ownership, employment history or personal circumstances of every member or their relatives.",
          "4.3. Basic identity or mobile verification, where performed, is limited to the particular verification procedure undertaken. It must not be interpreted as confirmation of all information contained in a profile.",
          "4.4. LifePartner24 shall not be deemed to have endorsed or guaranteed a person or family merely because their profile appears on the website, application or through an offline introduction.",
          "4.5. Members and their families are advised to conduct their own independent checks and enquiries before making any matrimonial commitment.",
          "4.6. Nothing in this section excludes responsibilities that the company cannot legally disclaim under applicable law.",
        ],
      },
      {
        id: "eligibility-and-registration",
        heading: "5. Eligibility and Registration",
        paragraphs: [
          "5.1. Only persons who are legally eligible to marry under the applicable laws of India may register as prospective brides or grooms.",
          "5.2. The current minimum legal marriage age in India is 18 years for women and 21 years for men.",
          "5.3. Members must submit genuine and accurate information during registration.",
          "5.4. Parents, guardians and authorised family representatives may register or manage profiles for eligible individuals with their knowledge and appropriate consent.",
          "5.5. Registration on behalf of another person without proper authorisation or consent is prohibited.",
          "5.6. LifePartner24 reserves the right to reject or suspend registrations that violate these conditions.",
        ],
      },
      {
        id: "profile-accuracy-and-obligations",
        heading: "6. Profile Accuracy and Member Obligations",
        paragraphs: ["Members agree to:"],
        bullets: [
          "Provide accurate and truthful information.",
          "Upload photographs that genuinely represent the person concerned.",
          "Update their profile whenever important information changes.",
          "Disclose relevant changes in marital status.",
          "Avoid creating fake, duplicate or misleading profiles.",
          "Avoid impersonating another person.",
          "Provide supporting information when reasonably requested.",
          "Respect the privacy and dignity of other members.",
        ],
        closingParagraphs: [
          "LifePartner24 may restrict, suspend or remove a profile where there are reasonable grounds to believe that the information is false, misleading, fraudulent or unlawful.",
        ],
      },
      {
        id: "basic-verification",
        heading: "7. Basic Verification",
        paragraphs: [
          "7.1. LifePartner24 may perform basic verification procedures, including mobile number verification, OTP confirmation and limited identity-document checks.",
          "7.2. The verification process does not amount to a police clearance, criminal background check, financial investigation, family investigation or comprehensive identity certification.",
          "7.3. A verified status indicates only that the specified verification step has been completed.",
          "7.4. The company may request additional documents or clarification where necessary.",
          "7.5. Members must not misrepresent the scope of their verification status.",
        ],
      },
      {
        id: "paid-membership-and-subscription",
        heading: "8. Paid Membership and Subscription",
        paragraphs: [
          "8.1. LifePartner24 may provide free registration and paid membership services depending on the available membership plans.",
          "8.2. Paid plans may include additional profile visibility, contact facilities, enhanced search features, matchmaking assistance or other features described at the time of purchase.",
          "8.3. Membership charges, validity periods, applicable taxes and included features shall be displayed before payment.",
        ],
        nestedBullets: {
          intro: "8.4. Purchasing a paid membership does not guarantee:",
          items: [
            "A specific number of matrimonial proposals.",
            "Acceptance or response from another member.",
            "Access to a particular person's contact details unless expressly included in the plan and permitted by that person's preferences.",
            "A successful match, engagement or marriage.",
            "Verification of a member's family background.",
          ],
        },
        closingParagraphs: [
          "8.5. Members must review the membership description before completing payment.",
          "8.6. Any automatic renewal, if offered, must be clearly disclosed and appropriately authorised by the member.",
        ],
      },
      {
        id: "offline-matchmaking-services",
        heading: "9. Offline Matchmaking Services",
        paragraphs: [
          "9.1. LifePartner24 may provide offline matchmaking support, including sharing eligible profiles, communicating with families and facilitating introductions.",
          "9.2. Offline services shall be subject to the agreed service scope, applicable charges and any written service terms.",
          "9.3. The company does not guarantee that an introduction will lead to a meeting, proposal acceptance or marriage.",
          "9.4. Members and families must independently confirm important personal and family information before proceeding.",
        ],
      },
      {
        id: "member-conduct",
        heading: "10. Member Conduct",
        paragraphs: ["Members shall not:"],
        bullets: [
          "Harass, threaten or intimidate other members.",
          "Use the platform for financial fraud or deceptive purposes.",
          "Demand money or financial assistance through false matrimonial representations.",
          "Share another member's photographs or private information without permission.",
          "Use profiles for advertising, solicitation or unrelated commercial purposes.",
          "Upload unlawful, defamatory or offensive content.",
          "Misuse another member's contact details.",
          "Engage in impersonation or identity theft.",
        ],
        closingParagraphs: [
          "LifePartner24 may take appropriate action against accounts involved in such conduct.",
        ],
      },
      {
        id: "safety-and-independent-decisions",
        heading: "11. Safety and Independent Decisions",
        paragraphs: [
          "All members must exercise reasonable care when communicating with prospective partners.",
          "Members should independently verify identity, employment, education, marital status, family details and other relevant information before sharing sensitive information, arranging meetings, making financial commitments or proceeding towards marriage.",
          "The company encourages members to report suspicious behaviour, inappropriate communication and potential fraud.",
        ],
      },
      {
        id: "privacy-and-personal-information",
        heading: "12. Privacy and Personal Information",
        paragraphs: [
          "Personal information shall be collected, processed, stored and used in accordance with the LifePartner24 Privacy Policy and applicable Indian data protection laws.",
          "Members must not misuse, copy, distribute or disclose another person's personal information without proper authorisation.",
        ],
      },
      {
        id: "account-suspension-and-termination",
        heading: "13. Account Suspension and Termination",
        paragraphs: ["LifePartner24 may suspend, restrict or terminate an account for:"],
        bullets: [
          "Fraudulent or misleading information.",
          "Violation of these terms.",
          "Harassment or misuse of other members' information.",
          "Unlawful conduct.",
          "Misuse of payment or membership facilities.",
          "Conduct that threatens the safety or integrity of the platform.",
        ],
        closingParagraphs: [
          "Members may request account closure through the designated contact channels.",
        ],
      },
      {
        id: "intellectual-property",
        heading: "14. Intellectual Property",
        paragraphs: [
          "All company-owned website content, logos, trademarks, designs, graphics, software and branding belong to LifePartner24 or its respective licensors.",
          "Unauthorised reproduction, distribution or commercial use is prohibited.",
          "Members retain ownership of content they own, subject to the limited permissions granted to LifePartner24 for operating and providing its services.",
        ],
      },
      {
        id: "limitation-of-liability",
        heading: "15. Limitation of Liability",
        paragraphs: ["To the extent permitted by law, LifePartner24 shall not be liable for:"],
        bullets: [
          "Personal disagreements between members.",
          "Decisions independently taken by members or their families.",
          "Rejection of matrimonial proposals.",
          "Incompatibility between prospective partners.",
          "Personal or family disputes arising from relationships.",
          "False or inaccurate information supplied by users, where the company has not itself caused or unlawfully contributed to the misrepresentation.",
          "Outcomes of meetings, engagements or marriages.",
        ],
        closingParagraphs: [
          "Nothing in these terms limits liability for the company's own fraud, negligence, wilful misconduct, breach of statutory duties or other liability that cannot lawfully be excluded.",
        ],
      },
      {
        id: "indemnification",
        heading: "16. Indemnification",
        paragraphs: [
          "Members shall be responsible for claims arising from their unlawful actions, fraudulent representations, infringement of third-party rights or material breach of these terms, to the extent permitted by applicable law.",
        ],
      },
      {
        id: "changes-to-services-and-terms",
        heading: "17. Changes to Services and Terms",
        paragraphs: [
          "LifePartner24 may modify its services, membership features or these terms to reflect business or legal developments.",
          "Material changes shall be communicated through appropriate notices. Where required, renewed consent shall be obtained.",
        ],
      },
      {
        id: "governing-law",
        heading: "18. Governing Law",
        paragraphs: [
          "These Terms and Conditions shall be governed by the laws of India.",
          "Disputes shall be subject to the jurisdiction of competent courts in [City, State], without restricting any statutory rights or remedies available to consumers.",
        ],
      },
    ],
  },
  cookies: {
    eyebrow: "Legal Notice",
    title: "Cookie Notice (Draft)",
    isDraft: true,
    sections: [
      {
        id: "strictly-necessary-cookies",
        heading: "1. Strictly Necessary Session & Security Cookies",
        paragraphs: [
          "Lifepartner24 sets HttpOnly, SameSite session cookies (__Host-lp_sid for members; __Host-lp_staff for the administrator) strictly required to authenticate requests and protect against abuse.",
        ],
      },
      {
        id: "no-third-party-trackers",
        heading: "2. No Third-Party Advertising Trackers",
        paragraphs: [
          "This application uses no third-party advertising networks or cross-site tracking beacons. Local browser storage is used only to remember your cookie banner preference.",
        ],
      },
    ],
  },
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const doc = LEGAL_DOCS[slug];
  if (!doc) {
    return { title: "Document Not Found | Lifepartner24 Matrimony" };
  }
  return {
    title: `${doc.title} | Lifepartner24 Matrimony`,
  };
}

export default async function LegalDocumentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doc = LEGAL_DOCS[slug];
  if (!doc) {
    notFound();
  }

  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext({ allowWithoutStage1: true });

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <article className="lp-card mx-auto max-w-4xl px-6 py-8 sm:px-12 sm:py-12">
        {doc.isDraft ? (
          <div
            role="note"
            className="mb-8 flex items-start gap-3 rounded-xl border border-[var(--status-warning)]/50 bg-[var(--accent-gold-soft)] p-4 text-sm text-[var(--ink-primary)]"
          >
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warning)]"
              aria-hidden="true"
            />
            <p className="font-medium">
              DRAFT DOCUMENT — Pending review and final sign-off by a qualified Indian lawyer
              (OI-23). Open TODO placeholders must be populated before commercial publication.
            </p>
          </div>
        ) : null}

        <header className="border-b border-[var(--border-subtle)] pb-6 sm:pb-8">
          <p className="lp-eyebrow">{doc.eyebrow}</p>
          <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
            {doc.title}
          </h1>
        </header>

        <div className="mt-8 space-y-8 text-[0.95rem] leading-[1.75] text-[var(--ink-secondary)] sm:text-base">
          {doc.sections.map((sec) => (
            <section
              key={sec.id}
              aria-labelledby={sec.id}
              className="border-b border-[var(--border-subtle)]/70 pb-7 last:border-b-0 last:pb-0"
            >
              <h2
                id={sec.id}
                className="font-display text-xl font-semibold text-[var(--ink-primary)] sm:text-2xl"
              >
                {sec.heading}
              </h2>

              {sec.paragraphs?.length ? (
                <div className="mt-3.5 space-y-3">
                  {sec.paragraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>
              ) : null}

              {sec.bullets?.length ? (
                <ul className="mt-3.5 list-disc space-y-2 pl-6 marker:text-[var(--accent-gold-text)]">
                  {sec.bullets.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              ) : null}

              {sec.orderedList?.length ? (
                <ol className="mt-3.5 list-decimal space-y-2 pl-6 marker:font-medium marker:text-[var(--ink-primary)]">
                  {sec.orderedList.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ol>
              ) : null}

              {sec.nestedBullets ? (
                <div className="mt-3.5 space-y-3">
                  <p>{sec.nestedBullets.intro}</p>
                  <ul className="list-disc space-y-2 pl-6 marker:text-[var(--accent-gold-text)]">
                    {sec.nestedBullets.items.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {sec.subsections?.length ? (
                <div className="mt-5 space-y-6 pl-0 sm:pl-2">
                  {sec.subsections.map((sub) => (
                    <div
                      key={sub.subheading}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-5"
                    >
                      <h3 className="font-sans text-base font-semibold text-[var(--ink-primary)] sm:text-lg">
                        {sub.subheading}
                      </h3>
                      {sub.paragraphs?.length ? (
                        <div className="mt-2.5 space-y-2.5">
                          {sub.paragraphs.map((p, idx) => (
                            <p key={idx}>{p}</p>
                          ))}
                        </div>
                      ) : null}
                      {sub.bullets?.length ? (
                        <ul className="mt-2.5 list-disc space-y-1.5 pl-5 marker:text-[var(--accent-gold-text)]">
                          {sub.bullets.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : null}
                      {sub.closingParagraphs?.length ? (
                        <div className="mt-3 space-y-2.5">
                          {sub.closingParagraphs.map((p, idx) => (
                            <p key={idx}>{p}</p>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {sec.closingParagraphs?.length ? (
                <div className="mt-3.5 space-y-3">
                  {sec.closingParagraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>
              ) : null}
            </section>
          ))}
        </div>

        {doc.showOfficialContact ? (
          <aside
            aria-label="Official contact details"
            className="mt-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-5 sm:p-6"
          >
            <p className="lp-eyebrow">Official Contact Details</p>
            <p className="mt-2 font-display text-lg font-medium text-[var(--ink-primary)]">
              {BRAND_CONTACT.brandName}
            </p>
            <div className="mt-3 space-y-2 text-sm text-[var(--ink-secondary)]">
              <p className="flex items-start gap-2.5">
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                  aria-hidden="true"
                />
                <span>{BRAND_CONTACT.address}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail
                  className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                  aria-hidden="true"
                />
                <a
                  href={`mailto:${BRAND_CONTACT.email}`}
                  className="break-all underline decoration-[var(--accent-gold)] underline-offset-4 hover:text-[var(--ink-primary)]"
                >
                  {BRAND_CONTACT.email}
                </a>
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {BRAND_CONTACT.phones.map((ph) => (
                  <p key={ph.href} className="flex items-center gap-2">
                    <Phone
                      className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                      aria-hidden="true"
                    />
                    <a
                      href={ph.href}
                      className="underline decoration-[var(--accent-gold)] underline-offset-4 hover:text-[var(--ink-primary)]"
                    >
                      {ph.display}
                    </a>
                  </p>
                ))}
              </div>
            </div>
          </aside>
        ) : null}
      </article>
    </PublicShell>
  );
}
