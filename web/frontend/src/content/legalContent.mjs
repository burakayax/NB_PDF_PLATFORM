// ─────────────────────────────────────────────────────────────────────────────
// YASAL METİNLER — TEK GERÇEK KAYNAK
// Hem React (LegalPage / CookieNotice) hem Node üretim betiği
// (generate-seo-files.mjs) bu dosyayı okur. Betik .ts okuyamadığı için içerik
// burada .mjs olarak durur; tipler legal.ts tarafında tanımlıdır.
//
// Neden: şartlar/gizlilik/KVKK sayfaları önceden üretilen HTML'de yalnızca
// başlık + tek cümle içeriyordu (15-20 kelime). Arama motoru bu sayfaları
// neredeyse boş görüyordu. Artık tam metin de üretiliyor.
// ─────────────────────────────────────────────────────────────────────────────

import { REFUND_SCOPE } from "./refundScope.mjs";
import { toolProcessingTableLines } from "./toolProcessing.mjs";
import { cookieNoticeCopy } from "./cookieNoticeCopy.mjs";

export const legalDocuments = {
  en: {
    terms: {
      title: "Terms of Service",
      summary:
        "These Terms of Service (“Terms”) form a binding agreement between you and Burak KAYA (operating under the NB Global Studio brand) regarding PDF Platform. They set out how you may use the product, what we expect from you, how subscriptions work, and the limits of our liability. They do not replace our Privacy Policy, which covers personal data only.",
      effectiveDateLabel: "Effective date",
      effectiveDate: "9 November 2026",
      sections: [
        {
          title: "1. Who we are and what you accept",
          paragraphs: [
            "PDF Platform is operated by Burak KAYA, a sole proprietor, under the NB Global Studio brand (“we”, “us”). By creating an account, subscribing, or otherwise using the service, you confirm that you have read these Terms and agree to be bound by them.",
            "If you use the service on behalf of a company, you represent that you are authorized to accept these Terms for that organization.",
          ],
        },
        {
          title: "2. The service",
          paragraphs: [
            "PDF Platform provides software and web-based TOOLS for working with PDF and related documents (for example merge, split, conversion, compression, and encryption), together with account, authentication, and subscription features.",
            "We may change, suspend, or discontinue parts of the service for security, legal, operational, or product reasons. We do not guarantee uninterrupted or error-free operation.",
          ],
        },
        {
          title: "3. Usage rules (acceptable use)",
          paragraphs: [
            "You must use the service only in compliance with applicable laws and regulations. You must not use it to process unlawful content, infringe others’ rights, or circumvent technical or contractual limits.",
            "You must not probe, attack, or overload our systems; scrape or automate access in a way that harms performance or security; resell or redistribute the service without our written consent; or misrepresent your identity or affiliation.",
            "You are responsible for documents you upload or process and for ensuring you have the right to use them. We do not review your files for legality; you remain responsible for your own compliance.",
            "We may investigate suspected abuse and may suspend or terminate access, with or without notice, where we reasonably believe these rules or the security of the service are at risk.",
          ],
        },
        {
          title: "4. Accounts and security",
          paragraphs: [
            "You must provide accurate registration information and keep it up to date. You are responsible for safeguarding passwords, API tokens, and any other credentials.",
            "You must notify us promptly if you suspect unauthorized use of your account. We may require additional verification before restoring access.",
            "Users under 18 should use the service with the knowledge of their parent or legal guardian. Paid subscriptions and purchases by a minor require the consent of the legal guardian; without it the transaction may be invalid under mandatory law.",
          ],
        },
        {
          title: "5. Subscription terms",
          paragraphs: [
            "Certain features or higher usage limits may require a paid plan. Plan names, prices, included features, and fair-use rules are those shown in the product, checkout, or order confirmation at the time you subscribe.",
            "Subscriptions do not renew automatically. Before your period ends we send you a reminder; if you wish to continue, you confirm the renewal and pay for the new period. If you do not confirm, paid features end when the period ends and your account returns to the free plan.",
            "We may change plan prices or features for new purchases or renewals with reasonable notice. Changes apply only to a new period, and the current price and terms are shown to you before you confirm a renewal.",
            "Prices in Turkish lira shown to users resident in Türkiye (individual or corporate) include VAT; corporate customers treat this VAT on their invoices under their own rules; the export-of-services VAT exemption may apply to users resident abroad who pay with a card issued abroad; if the card is domestic or its country cannot be determined, the invoice is issued with VAT. Any other taxes are your responsibility unless we state otherwise at checkout.",
          ],
        },
        {
          title: "6. Limitations (disclaimers and liability cap)",
          paragraphs: [
            "The service is provided “as is” and “as available”. To the fullest extent permitted by law, we disclaim implied warranties such as merchantability, fitness for a particular purpose, and non-infringement.",
            "Free use: to the extent permitted by law, we are not liable to users of the free service except in cases of intent or gross negligence. Paid use: for business customers (users who are not consumers), our aggregate liability for any claim arising out of or related to these Terms or the service is limited to the amount you paid us in the twelve (12) months before the event giving rise to the claim, and we are not liable for loss of profits, loss of data, business interruption or indirect or consequential damages.",
            "These limitations do not apply to intent or gross negligence, to death or personal injury, or in any case where liability cannot be limited under mandatory law. If you act as a consumer, nothing in these Terms limits your rights under mandatory consumer protection law (including Turkish Consumer Protection Law No. 6502); any provision that conflicts with those rights does not apply to you.",
            "Some jurisdictions do not allow certain limitations; in those cases our liability is limited to the maximum extent permitted.",
            "Output files and AI results: AI-generated results may contain errors or omissions and must be reviewed by you before use or reliance. For files produced on our servers we keep a technical record (time, tool, plan and a cryptographic fingerprint of the file, never its content). Tools that run entirely in your browser do not send files to us and produce no such record. If you modify a file after downloading it, we cannot be responsible for the modified file; any refund or credit request is assessed against our records.",
          ],
        },
        {
          title: "7. Intellectual property",
          paragraphs: [
            "PDF Platform, its branding, software, documentation, and related materials are owned by Burak KAYA (NB Global Studio) or its licensors. These Terms do not grant you ownership of any intellectual property rights beyond the limited right to use the service as offered.",
            "You retain rights in your own content. You grant us only the rights reasonably necessary to operate the service (for example processing files you submit and hosting account data).",
          ],
        },
        {
          title: "8. Termination",
          paragraphs: [
            "You may stop using the service at any time. We may suspend or terminate your access if you materially breach these Terms, if we are required to do so by law, or if we wind down the service with reasonable notice where practicable.",
            "Provisions that by their nature should survive (including limitations of liability, intellectual property, and governing law) will survive termination.",
          ],
        },
        {
          title: "9. Governing law and disputes",
          paragraphs: [
            "These Terms are governed by Turkish law. If you act as a consumer, your right to apply to the Consumer Arbitration Committees and Consumer Courts under Law No. 6502 is preserved, and nothing in these Terms limits that right.",
            "For disputes with non-consumer (commercial) users arising from these Terms, the courts and enforcement offices of Trabzon have jurisdiction.",
            "For informal resolution of disputes, you may contact us at the email address shown in the product or on our website before initiating formal proceedings.",
          ],
        },
        {
          title: "10. Changes and contact",
          paragraphs: [
            "We may update these Terms from time to time. We will post the revised version with an updated effective date. Material changes may be communicated by email or in-product notice where appropriate.",
            "Questions about these Terms: info@pdfplatform.app",
          ],
        },
      ],
    },
    privacy: {
      title: "Privacy Policy",
      summary:
        "This Privacy Policy describes how Burak KAYA (NB Global Studio) collects, uses, stores, and protects personal information when you use PDF Platform (web application, authentication, and related services). It does not govern your contractual rights to use the product; see our Terms of Service for usage, subscriptions, and liability.",
      effectiveDateLabel: "Effective date",
      effectiveDate: "19 November 2026",
      sections: [
        {
          title: "1. Data controller",
          paragraphs: [
            "The data controller responsible for personal data processed in connection with PDF Platform is Burak KAYA, a sole proprietor who uses the “NB Global Studio” brand (Hızırbey Tax Office, Tax No 5300847203, Toklu Mahallesi, Gürpınar Sk. No: 2 A Door No: 26, Ortahisar/Trabzon). For privacy requests, use the contact email at the end of this policy.",
          ],
        },
        {
          title: "2. Personal data we collect",
          paragraphs: [
            "Account and identity: email address, authentication identifiers (including hashed passwords or OAuth provider linkage where applicable), account role, subscription or plan identifiers, preferred language, and timestamps related to account activity.",
            "Invoice details: the name or company name, billing address, city, country, mobile number and email address you provide at checkout; for a corporate invoice, your tax identification number and tax office; for an individual invoice, your Turkish ID number (only if you provide it). Our invoicing provider BirFatura issues the invoice; these details are sent to it so that the legal invoice can be issued. Turkish ID and tax numbers are stored encrypted in your account and are never written to logs or error records.",
            "Usage and product data: feature usage, operational logs needed for security and reliability, and—if you opt in—basic analytics events from the web client (such as page or screen identifiers and session context).",
            "Support and communications: content you send via contact or support channels, including your email address and message text.",
            "Tool ratings and feedback: when you rate a tool, your star rating and the optional short comment you write are stored. By default this record is not linked to your identity: your name, email or account details are not stored. To stop the same person rating the same tool repeatedly, an irreversible signature is derived from your IP address and browser information; the raw IP is not stored. Only if you choose to — by typing your email under the comment, or, when signed in, ticking \"email me at my account address when it is fixed\" — your comment is linked to that address (or account) so we can reply to it with an individual, manually sent email. That address is used only to reply to that feedback, never for marketing or bulk email. The address and our reply text are deleted together with the comment after at most 180 days; if you delete your account the account link and address are removed immediately. If you leave no address, we cannot trace a rating back to you. Please avoid unnecessary personal information in the comment box.",
            "Technical data: IP address, browser type, device or OS hints, and error reports you allow us to collect (which may include a short stack trace or diagnostic text).",
            "File processing (on your device vs. on our servers): tools that run on your device (for example merge, split, rotate, delete and reorder pages, image to PDF, document scanning and OCR) do not upload your file — it never leaves your browser. Tools that run on our servers (for example Word/Excel/PowerPoint conversion, compression and Edit PDF) upload the file for processing and delete it according to the retention periods in this policy.",
            "AI feature content: when you use AI-powered tools (for example summarize, chat, translate, extract data, compare, redact), text extracted from your document on your device is sent to our AI provider to generate the result. That text may contain personal data if such data is present in your file. For translation, the PDF file itself is also uploaded to our server to keep the page layout, and is deleted when processing ends. Structural tools (merge, split, rotate, sign, annotate, etc.) run in your browser and your file is not sent for those.",
            "We do not use this policy to describe the full contents of documents you process; processing of file content is governed by how the product works technically and by these disclosures only to the extent personal data appears inside files you choose to upload.",
          ],
        },
        {
          title: "2a. Where is your file processed, tool by tool?",
          paragraphs: [
            "The table below shows, for every tool, whether your file is processed on your device or on our servers and how long anything is kept. For tools that run on our servers, the file you upload is deleted as soon as processing ends; the output file we produce is kept for at most 24 hours so you can download it, then deleted automatically. For tools that run on your device, your file never reaches our servers.",
            ...toolProcessingTableLines("en"),
            "For AI tools other than translation the file itself is not uploaded; text extracted on your device is sent to our server and our AI provider (Anthropic) only to produce your result, and is not stored. In addition, to keep the page layout, the translation tool uploads the PDF file itself to our server and deletes it when processing ends; only the text is sent to the AI provider. For server-side tools we keep non-content records such as the output's SHA-256 fingerprint and size (section 6).",
          ],
        },
        {
          title: "2b. Signature Requests: the person signing",
          paragraphs: [
            "If someone sent you a document through \"Signature Request\", this section applies to you even without an account. The person or organisation that sent the document is responsible for its content and for sending it to you; we only provide the signing service and process your data on their behalf in doing so.",
            "Data processed: your email address, the full name you type on the signing page, the signature image you draw or upload, the times you viewed, signed or declined, a record that you ticked the consent box, and an irreversible digest of your connection information (your IP address is not stored in the clear). The document itself is also stored.",
            "Purpose: to be able to prove that the signature came from you and that the document was not altered after signing, to deliver the signed document to the sender, and to produce a time-stamped audit record. This data is not used for marketing.",
            "Retention: the signing link is valid for 14 days. The document, signature and audit record are kept until the requesting user deletes them or closes their account. See section 9 for your rights; for requests about the document itself you may also contact the sender first.",
          ],
        },
        {
          title: "3. Why we use personal data",
          paragraphs: [
            "To provide and secure the service: register and authenticate users, enforce plan limits, prevent fraud and abuse, and maintain infrastructure.",
            "To provide AI-powered features: generate summaries, translations, data extraction, comparisons and similar outputs by sending your document text to our AI provider; the text is used only to produce your result and is not used to train the provider's models.",
            "To communicate with you: transactional messages (e.g. verification, security notices), responses to support requests, and—where permitted—product updates.",
            "To improve the product: troubleshooting, aggregated statistics, and optional analytics when you have accepted cookies for that purpose.",
            "To meet legal obligations: responding to lawful requests and retaining records where the law requires.",
          ],
        },
        {
          title: "4. Cookies and local storage",
          paragraphs: [
            "We use essential cookies or similar storage to keep you signed in (including refresh-token handling where configured), remember language preference, and record your cookie consent choice.",
            "Non-essential analytics runs in the web client only after you accept the cookie notice. You may withdraw consent by clearing storage or adjusting browser settings; some features may not work without essential storage.",
          ],
        },
        {
          title: "5. Sharing and processors",
          paragraphs: [
            "To run the service we use the following groups of providers, who process only the data needed for their task and on our instructions: server, database and web-app hosting (Render); file and output storage (cloud storage — Cloudflare R2); automated-use verification at sign-in and sign-up (Cloudflare Turnstile); email delivery and “Sign in with Google” (Google); payments (PayTR — your card details never reach us and are processed directly by PayTR); invoicing (BirFatura — the name or company name, address, email, phone and tax / Turkish ID number needed for the legal invoice are sent to this provider); AI (Anthropic); and, only with your consent, analytics (Google Analytics) and error monitoring (Sentry).",
            "AI processor: our AI-powered features rely on Anthropic (Anthropic PBC, United States). Text extracted from your document is sent to Anthropic solely to generate your result; per Anthropic's API terms it is not used to train models, though the provider may retain it for up to 30 days for safety review only. Only the document text is sent, not the file itself.",
            "We do not sell your personal data. We may disclose information if required by law, to protect rights and safety, or in connection with a merger or asset transfer subject to continued protection of your information.",
          ],
        },
        {
          title: "5a. Cookies and third-party services",
          paragraphs: [
            "The table below lists all cookies and similar storage items used on this site, their purpose, the third-party responsible, and their retention period.",
            "| Cookie / Key | Purpose | Set by | Retention |",
            "| nbpdf-access-token | Authentication (JWT) | PDF Platform (first-party) | Session |",
            "| nbpdf-refresh-token | Persistent session | PDF Platform (first-party) | 7 days (HttpOnly cookie) |",
            "| nbpdf-language | Language preference | PDF Platform (first-party) | Indefinite (localStorage) |",
            "| nbpdf-cookie-consent-v2 | Records your consent choices | PDF Platform (first-party) | Indefinite (localStorage) |",
            "| _ga, _ga_* | Google Analytics 4 — anonymous usage statistics | Google LLC | 13 months |",
            "| sentry-* | Error monitoring and diagnostic reports (only with your consent) | Functional Software Inc. (Sentry) | Session |",
            "| Cloudflare Turnstile (cf_*, challenge data) | Bot verification at sign-in and sign-up; essential for account security, not used for advertising | Cloudflare, Inc. | Session / short-lived |",
            "You may withdraw analytics and error-monitoring consent at any time by clicking 'Cookie Settings' in the footer and selecting 'Necessary Only'.",
          ],
        },
        {
          title: "6. Retention",
          paragraphs: [
            "We retain personal data for the specific periods set out below, after which data is deleted or anonymized:",
            "Account data: retained while your account is active and for 30 days after a deletion request is processed.",
            "Sign-up confirmation records (acceptance of the Terms and Privacy Policy, privacy notice read; time, version and IP address): until your account is deleted.",
            "Operation logs: 90 days from the date of creation, then archived; archived records are deleted one year after creation.",
            "Download logs: 90 days from the date of creation (including IP address and browser information); after that the IP address and browser information are erased, and the record is deleted one year after creation.",
            "Output file fingerprints (a SHA-256 hash, size, tool and plan of files produced on our servers; never the file content), used to resolve refund and billing disputes: 1 year from creation, then deleted.",
            "AI request records (tool, time, credits used, outcome and SHA-256 digests of the input and result; never the document text or the result itself), used to resolve refund and billing disputes: 1 year from creation, then deleted.",
            "Invoices and billing records: 10 years. Turkish Tax Procedure Law (VUK) Article 253 requires 5 years and Turkish Commercial Code Article 82 requires 10 years; we apply the longer period. The Turkish ID number you give for an invoice is deleted with your account; the tax number is kept (encrypted) for the same period as part of the invoice record. Invoice records held by the invoicing provider and the Revenue Administration are subject to the applicable legislation.",
            "Card evidence (for payments in a foreign currency: the first 6 digits of the card — encrypted — and the result “domestic / foreign / undetermined”): kept for the same period as the related payment and invoice record (10 years) to prove the VAT treatment applied; after that period the 6 digits are deleted. It is decrypted only for an authorised administrator when needed to answer an audit or a dispute.",
            "Analytics data: 13 months (aligned with Google Analytics 4 default retention).",
            "Error and diagnostic logs: 30 days.",
            "Comment text attached to tool ratings (and any email, account link and reply text kept for follow-up): 180 days. After that the comment and that information are deleted; the star rating itself is kept because it forms the average.",
            "Pre-payment consent records (Pre-Purchase Information and Distance Sales Agreement approval, withdrawal-right waiver, age / legal guardian declaration; time and text version): kept as part of the related payment record as evidence in refund and invoice disputes, and retained for 10 years like payment records.",
            "Commercial electronic message consent records: 10 years from the date of the record, to be able to prove that you gave or withdrew consent in case of objections, complaints or audits.",
            "Uploaded files: on server-side tools the file you upload is deleted as soon as processing ends; the output file we produce is kept for at most 24 hours so you can download it, then deleted automatically (see the table in section 2a). Two features keep documents until you delete them or your account is deleted: scans you choose to \"save to my account\" in Document Scanner (older scans are removed automatically beyond your plan's scan limit), and documents sent through Signature Requests together with their signed copies (the signing link itself is valid for 14 days).",
          ],
        },
        {
          title: "6a. Commercial electronic messages (promotional email)",
          paragraphs: [
            "We send promotional email — campaigns, discounts, product news and similar — only to users who have explicitly agreed to receive it. Consent is collected through a separate, entirely optional checkbox during sign-up; it is unchecked by default, and declining it does not restrict your use of the service in any way.",
            "As proof of your consent we record the date, the channel it came through, the exact text shown to you at the time, and your connection details. This record exists to meet our burden of proof under Turkish Law No. 6563 and its implementing regulation, and is not used for any other purpose.",
            "To stop receiving promotional email, click the unsubscribe link at the bottom of any such message; your request is processed immediately and no further action is needed from you. Once you unsubscribe, we do not send you promotional email again.",
            "Transactional email is not covered by this: email verification, password resets, security alerts, invoices and receipts, subscription and billing notices, signature requests and support replies are part of how the service operates and continue even after you unsubscribe from promotional email. These messages contain no promotion or purchase inducement.",
          ],
        },
        {
          title: "7. Security",
          paragraphs: [
            "We implement appropriate technical and organizational measures designed to protect personal data against unauthorized access, alteration, disclosure, or destruction. No method of transmission over the Internet is completely secure; we encourage strong passwords and safe account practices.",
          ],
        },
        {
          title: "8. International transfers",
          paragraphs: [
            "Some of our providers process data outside Türkiye: our AI provider Anthropic (United States; document text only), Google (United States; email address and sign-in details, for email delivery and “Sign in with Google”), our hosting and storage providers Render (our servers are in Frankfurt, Germany) and Cloudflare (account and service data, output files, and IP address and browser details for sign-in verification) and, only with your consent, our analytics (Google Analytics) and error-monitoring (Sentry) providers. Our payment (PayTR) and invoicing (BirFatura) providers are companies established in Türkiye. These transfers fall under Article 9 of Turkish Law No. 6698. For AI tools, a transfer happens only when you choose to use an AI tool and only for the document text; for tools that run on your device, your file never leaves your device. For information about the safeguards behind these transfers, write to info@pdfplatform.app",
          ],
        },
        {
          title: "9. Your rights",
          paragraphs: [
            "If you live in Türkiye, your rights under Article 11 of Law No. 6698 (to learn, request information, correct, delete, object and claim compensation) are listed in the KVKK disclosure. We reply to requests within 30 days; if you are not satisfied you may complain to the Turkish Personal Data Protection Authority (www.kvkk.gov.tr). If you live elsewhere, you may also have the right to complain to your local supervisory authority.",
            "To exercise rights, contact info@pdfplatform.app with a clear description of your request. We may need to verify your identity before responding.",
          ],
        },
        {
          title: "10. Children",
          paragraphs: [
            "PDF Platform is not specifically directed at children. If you are a parent or legal guardian and believe your child's personal data has been processed, contact info@pdfplatform.app and we will review and, where appropriate, delete it.",
          ],
        },
        {
          title: "11. Changes to this policy",
          paragraphs: [
            "We may update this Privacy Policy from time to time. The effective date at the top will change, and we will provide additional notice for material changes where required.",
          ],
        },
        {
          title: "12. Contact",
          paragraphs: ["Privacy inquiries: info@pdfplatform.app"],
        },
      ],
    },
    kvkk: {
      title: "Privacy disclosure per Turkish Law No. 6698 (KVKK)",
      summary:
        "This notice summarizes how Burak KAYA (NB Global Studio) processes personal data in PDF Platform checkout-related flows (billing identity, contact telephone and postal addresses forwarded for PSP-hosted settlement via PayTR). It complements—not replaces—the Privacy Policy and Terms.",
      effectiveDateLabel: "Effective date",
      effectiveDate: "19 November 2026",
      sections: [
        {
          title: "1. Processing grounds",
          paragraphs: [
            "Purchasing bundles/subscriptions requires identity-ish fields (name, address, mobile) for fraud prevention, statutory invoicing obligations where applicable, and to satisfy payment-provider contractual controls.",
            "We store such fields with your account profile and transmit only what PayTR requires to render its hosted checkout form; card credentials never touch our servers.",
            "Invoicing: the legal invoice is issued by our invoicing provider BirFatura. For this, your name or company name, address, email, phone and tax identification number (corporate invoice) or Turkish ID number (individual invoice, only if you provide it) are sent to BirFatura and processed to issue and submit the invoice to the Revenue Administration (KVKK Art. 5/2-ç). Turkish ID and tax numbers are stored encrypted on our systems; the ID number is deleted with your account, and the tax number is kept encrypted with the invoice record for 10 years.",
            "Recipients and transfers abroad (KVKK Art. 9): Anthropic (United States) receives document text only if you use an AI tool; Google (United States) handles email delivery and “Sign in with Google” (and analytics only with your consent); Render (servers in Frankfurt, Germany) and Cloudflare host the service, output files and sign-in verification; Sentry receives error diagnostics only with your consent. These transfers are limited to the stated purposes and the minimum data required; for information about the safeguards, write to info@pdfplatform.app",
            "Card evidence (foreign-currency payments only): after payment, from the masked card information PayTR can pass to us, we take only the first 6 digits of the card (bank identification number – BIN) and the card brand, and derive the issuing bank’s country from them. We never receive, store or see the remaining digits, the CVV or the expiry date. The 6 digits are stored encrypted, together with the result “domestic / foreign / undetermined”. Purpose: to determine whether the export-of-services VAT exemption (VAT Law Article 11/1-a) can apply — it requires the service to be provided to a customer abroad and payment to come from abroad — and to prove that decision in a tax audit or dispute (KVKK Art. 5/2-ç and 5/2-e). If your card is domestic or its country cannot be determined, the invoice is issued with VAT. The information is checked against a list held on our own servers and is not sent to any third party, and it is never used for marketing or profiling. Retention: 10 years with the related payment and invoice record, then deleted.",
          ],
        },
        {
          title: "2. Legal bases",
          paragraphs: [
            "Processing relies on contract performance (supplying paid tools), legitimate interests (security/anti-abuse—balanced against your rights), establishment, exercise or protection of a legal right (keeping consent and order records as evidence in refund and invoice disputes), and—to the extent consent is collected explicitly—your freely given approval at checkout.",
          ],
        },
        {
          title: "3. Rights & contact",
          paragraphs: [
            "You may request access, rectification, erasure, restriction or objection under Articles 11–13 KVKK / GDPR-style rights. Contact: info@pdfplatform.app",
          ],
        },
      ],
    },
    "on-bilgilendirme": {
      title: "Pre-Purchase Information Form",
      summary:
        "Mandatory consumer information form required before payment, pursuant to the Distance Sales Regulation.",
      effectiveDateLabel: "Effective date",
      effectiveDate: "9 November 2026",
      sections: [
        {
          title: "1. Seller Information",
          paragraphs: [
            "Seller: Burak KAYA (sole proprietor; operates the PDF Platform / NB Global Studio brands)",
            "Address: Toklu Mahallesi, Gürpınar Sk. No: 2 A İç Kapı No: 26, Ortahisar/Trabzon",
            "Tax office / number: Hızırbey Tax Office (Ortahisar/Trabzon) — 5300847203",
            "Phone: +90 541 784 9889",
            "Email: info@pdfplatform.app",
            "Registered e-mail (KEP): burak.kaya.061@hs01.kep.tr",
            "Website: pdfplatform.app",
            "Service: PDF Platform — cloud-based PDF processing services",
          ],
        },
        {
          title: "2. Key Features of the Service",
          paragraphs: [
            "PDF Platform is a cloud-based SaaS (Software as a Service) subscription offering tools for PDF merging, splitting, compression, conversion, encryption, and other PDF processing operations.",
            "Different usage limits, file size limits, and features apply depending on the subscription plan. Visit pdfplatform.app/pricing for details.",
          ],
        },
        {
          title: "3. Price and Payment",
          paragraphs: [
            "Prices are determined by the plan you select and the billing period (monthly/yearly). For users residing in Turkey, 20% VAT is included in the total amount charged.",
            "Payment is made via credit card or debit card through the PayTR infrastructure.",
            "The subscription period is monthly or yearly, depending on the plan you choose. The subscription does not renew automatically: a reminder is sent before the period ends, and a new payment is taken only if you confirm the renewal.",
            "The service is delivered electronically. Once the payment is approved, the subscription is activated in your account immediately; there is no delivery or shipping. The total price including VAT is shown separately in the order summary on the payment screen.",
            "Unless the law requires otherwise, there is no refund for the remaining period once the subscription term has commenced; under its own commercial guarantee, for Plus, Pro and Business subscriptions only, the SELLER honours any refund request made within 7 days of the first payment, with no reason required. Outside that window, access continues until the end of the paid period. Cases where the service is faulty or cannot be provided, and mandatory legal cases, are reserved.",
            "The 7-day refund guarantee covers the Plus, Pro and Business subscription plan payment (including extra seats bought in the same payment). If the plan is refunded within those 7 days and the account moves to the Free plan, extra seats bought separately after the plan are refunded too. Otherwise a separately bought seat is not refunded on its own; it stays usable until the end of the period it was bought for. An extra AI credit pack is added to the account as soon as payment is confirmed; because performance starts immediately with your approval, it is not refundable, even if unused. If the error is ours (for example a double charge or credits not being added), the amount is refunded or the credits are added. " + REFUND_SCOPE.en.excluded + " " + REFUND_SCOPE.en.singleUse + " Coupons and discounts do not apply to the 7-Day Pass; when it ends your account returns to the Free plan automatically.",
            "On Pro and Business, only part of the monthly AI allowance is open during the first 7 days after a plan payment (Pro: 10, Business: 40); the rest opens on day 8. You may open all of it immediately, in which case you give up the 7-day refund guarantee for that payment.",
          ],
        },
        {
          title: "4. Withdrawal Right Exception",
          paragraphs: [
            "Pursuant to Article 15/1(h) of the Distance Sales Regulation, the right of withdrawal does not apply to services whose performance has begun with the consumer's consent.",
            "Once payment is completed and the service performance (subscription activation) has begun, you will not be able to exercise your right of withdrawal. If you accept this condition, you may proceed to payment.",
            "In case of technical issues or complete inability to use the service, please contact our support team.",
          ],
        },
        {
          title: "5. Complaints and Disputes",
          paragraphs: [
            "For complaints, you may send an email to info@pdfplatform.app",
            "Your right to apply to Consumer Arbitration Committees and Consumer Courts remains reserved.",
          ],
        },
      ],
    },
    "mesafeli-satis": {
      title: "Distance Sales Agreement",
      summary:
        "Agreement drawn up pursuant to Law No. 6502 on the Protection of Consumers and the Distance Sales Regulation.",
      effectiveDateLabel: "Effective date",
      effectiveDate: "Applies to each subscription purchase",
      sections: [
        {
          title: "1. Parties",
          paragraphs: [
            "SELLER: Burak KAYA (NB Global Studio), Hızırbey Tax Office (Ortahisar/Trabzon), Tax No: 5300847203, Address: Toklu Mahallesi, Gürpınar Sk. No: 2 A İç Kapı No: 26, Ortahisar/Trabzon, Phone: +90 541 784 9889, Email: info@pdfplatform.app, Registered e-mail (KEP): burak.kaya.061@hs01.kep.tr, Website: pdfplatform.app",
            "BUYER: The user identified by the name (or title), billing address, phone and email provided at the payment step; for taxpayers, the tax number and tax office are also part of this information.",
            "In this agreement the BUYER and the SELLER are each a “Party” and together the “Parties”. The BUYER confirms that the information given at the payment step is accurate and current and that the invoice details are complete. If the order is placed on behalf of another person, the person placing the order is responsible for the accuracy of that person's information and for obligations under personal data protection law.",
            "The BUYER declares at the payment step that they are at least 18 years old or, if under 18, that their legal guardian (parent/guardian) has approved this purchase. Orders placed by a minor without the legal guardian's approval may be invalid under mandatory law.",
          ],
        },
        {
          title: "2. Subject, Scope and Definitions",
          paragraphs: [
            "The subject of this agreement is to regulate the rights and obligations of the Parties, under Law No. 6502 on the Protection of Consumers and related legislation, regarding the sale and provision of the PDF Platform digital service subscription ordered electronically by the BUYER at pdfplatform.app, whose basic characteristics and price are stated at the payment screen and in the order summary. Service content and features vary by the selected plan.",
            "The terms Service, Digital Content, Consumer and Distance Contract in this agreement have the meanings given in Article 4 of the Distance Sales Regulation published in Official Gazette No. 29188 of 27 November 2014. Other documents the BUYER approves while ordering (including the Pre-Purchase Information Form) form an integral part of this agreement.",
            "This agreement and the Pre-Purchase Information Form apply only to sales to persons who are consumers within the meaning of Law No. 6502. Consumer legislation does not apply to purchases made for commercial or professional purposes, or orders found to be made directly or indirectly for resale; the SELLER may cancel such orders and refund the amount paid.",
          ],
        },
        {
          title: "3. Order Details, Price and Payment",
          paragraphs: [
            "The name and basic characteristics of the Service (plan), subscription period (monthly/yearly), quantity, total price including VAT, payment method and order date are shown to the BUYER at the payment screen and in the order summary and form an integral part of this agreement. Because the Service is delivered electronically, there is no shipping or delivery fee.",
            "The sales price is shown including VAT. 20% VAT applies to users (individual or corporate) residing in Turkey. The export-of-services VAT exemption may apply to users residing abroad who pay with a card issued abroad; if the card is domestic or its country cannot be determined, the invoice is issued with VAT.",
            "Payment is made securely by credit or debit card through the PayTR infrastructure. Card details are not stored by the SELLER. Payment of the price is a precondition for performance of the order.",
            "Prices published on the website are valid until updated or changed; time-limited prices are valid until the stated end. The SELLER may change prices and plan contents going forward; such a change is not applied to the BUYER's disadvantage for the period of an order already paid for.",
            "The SELLER reserves the right to cancel an order where a price is clearly incorrect because of a system or internet error (for example zero or an extremely low amount); in that case the BUYER is refunded what was paid.",
            "If the BUYER's card is found to have been used without authorisation, or the bank or financial institution does not pay the price to the SELLER, the SELLER's obligation to provide the Service ends and access may be closed. For instalment number, instalment amount, interest and default interest, the legal counterparty is the cardholder's bank; the SELLER has no responsibility in these matters. The BUYER must protect the card and its security codes.",
          ],
        },
        {
          title: "4. Provision of the Service, Account Security and Interruptions",
          paragraphs: [
            "The subscription is activated immediately upon payment confirmation and made available in the BUYER's account. There is no physical delivery; the Service is performed when the subscription becomes active in the account. The SELLER must provide the Service in line with the selected plan.",
            "The BUYER is responsible for the confidentiality and security of account credentials (password, verification codes, email access). The BUYER is liable for damage resulting from use of the account by third parties and must notify the SELLER immediately if unauthorised use is suspected.",
            "The Service may slow down or be interrupted temporarily because of planned maintenance, updates, intervention by infrastructure providers, heavy traffic or force majeure (natural disasters, cyberattacks, power or internet outages, global service outages, access blocks and similar). The SELLER will make reasonable efforts to limit the impact; the SELLER is not liable for damage arising from such events where it is not at fault. If an interruption is prolonged the BUYER may contact support, and compensation (for example extra time or a refund) will be assessed by the SELLER.",
            "The BUYER must provide the device, browser and internet connection needed to use the Service and must not damage its infrastructure. If, because of force majeure or unavoidable circumstances, the SELLER cannot provide the Service in time, it will notify the BUYER within 3 days of learning of it.",
          ],
        },
        {
          title: "5. Subscription and Renewal",
          paragraphs: [
            "The subscription term is determined by the selected plan (monthly/yearly).",
            "Subscriptions do not renew automatically. A reminder is sent by the SELLER to the BUYER before the period ends; renewal requires the BUYER's confirmation and a new payment. No charge is made without the BUYER's confirmation.",
            "When the subscription term expires, paid features are deactivated and the account automatically reverts to the free plan.",
          ],
        },
        {
          title: "6. Right of Withdrawal",
          paragraphs: [
            "Under the Distance Sales Regulation a consumer may withdraw within 14 days without giving a reason. However, under the exceptions in Article 15 of the Regulation, this right cannot be exercised for services performed instantly in electronic form, or for services whose performance has begun with the consumer's consent before the withdrawal period ends (Article 15/1(ğ) and 15/1(h)).",
            "At the payment step the BUYER has expressly declared that they request performance of the Service to begin immediately upon payment, that they were informed in advance that they lose the statutory right of withdrawal once performance begins, and that they waive that right.",
            "Nevertheless, under its commercial guarantee (for Plus, Pro and Business subscriptions only; the Starter plan and the 7-Day Pass are outside it, and the right of withdrawal ends once the service starts) the SELLER honours refund requests made within 7 days of the first payment, with no reason required. After those 7 days no refund is due unless the law requires it (cases where the service is faulty or cannot be provided, and mandatory legal cases, are reserved); if the subscription is cancelled, access continues until the end of the paid period.",
            "The 7-day refund guarantee covers the Plus, Pro and Business subscription plan payment (including extra seats bought in the same payment). If the plan is refunded within those 7 days and the account moves to the Free plan, extra seats bought separately after the plan are refunded too. Otherwise a separately bought seat is not refunded on its own; it stays usable until the end of the period it was bought for. An extra AI credit pack is added to the account as soon as payment is confirmed; because performance starts immediately with your approval, it is not refundable, even if unused. If the error is ours (for example a double charge or credits not being added), the amount is refunded or the credits are added. " + REFUND_SCOPE.en.excluded + " " + REFUND_SCOPE.en.singleUse + " Coupons and discounts do not apply to the 7-Day Pass; when it ends your account returns to the Free plan automatically.",
            "On Pro and Business, only part of the monthly AI allowance is open during the first 7 days after a plan payment (Pro: 10, Business: 40); the rest opens on day 8. You may open all of it immediately, in which case you give up the 7-day refund guarantee for that payment.",
            "If the Service is completely unavailable, the situation will be evaluated upon contact with the SELLER. Refunds may be refused where the BUYER has deliberately abused the Service.",
          ],
        },
        {
          title: "7. Refund Procedure",
          paragraphs: [
            "In every case that requires a refund (commercial refund guarantee, inability to provide the Service, cancellation of the order, arbitration committee decision, etc.) the refund is made by the method used for payment. After the request reaches the SELLER, the amount is returned to the payment institution within 14 days at the latest; in practice the SELLER usually starts the refund within 3–5 business days.",
            "For credit card payments the refund goes to the bank the card is linked to; no cash payment is made. For instalment purchases the bank reflects the refund to the card account in line with the number of instalments. When the refund appears on the card statement, and how it appears relative to statement dates, is determined by the bank.",
            "Because the Service contains no physical goods, no product return or return invoice is needed; invoices and documents are issued by the SELLER as required by tax law.",
          ],
        },
        {
          title: "8. Protection of Personal Data",
          paragraphs: [
            "The BUYER's personal data is processed within the scope of Law No. 6698 (KVKK). Invoice records are retained for 10 years (VUK Article 253 requires 5 years and Turkish Commercial Code Article 82 requires 10 years; the longer period applies).",
            "The disclosure text for personal data processed in the course of purchases is available on the website, and the BUYER may review it at any time. For detailed information, please review the Privacy Policy and KVKK Disclosure Text.",
          ],
        },
        {
          title: "9. Dispute Resolution and Competent Authority",
          paragraphs: [
            "The BUYER may send complaints about the order to info@pdfplatform.app or through the contact channels on the website.",
            "Turkish law applies to disputes arising from this agreement. Where the BUYER is a consumer, the Consumer Arbitration Committee or Consumer Court at the BUYER's place of residence or where the consumer transaction took place is competent. Applying to the Consumer Arbitration Committee is mandatory for disputes below the monetary limit announced each year by the Ministry of Trade; the current limit is set by the communiqué published in the Official Gazette. For disputes above that limit, applying to a mediator before filing a case with the Consumer Court is a precondition under Article 73/A of Law No. 6502.",
            "For disputes that are not consumer transactions, the courts and enforcement offices at the SELLER's place of business are competent.",
          ],
        },
        {
          title: "10. Evidence Agreement",
          paragraphs: [
            "The BUYER agrees that, in disputes arising from this agreement, the SELLER's commercial books and records, the electronic records held on its servers (including order, payment, approval and access records) and computer records constitute valid evidence. This article is an evidence agreement within the meaning of Article 193 of Law No. 6100 on Civil Procedure.",
            "Service descriptions on the website, the Pre-Purchase Information Form, invoices and bank records are accepted as valid evidence and as integral annexes of this agreement.",
          ],
        },
        {
          title: "11. Approval and Entry into Force",
          paragraphs: [
            "The BUYER declares that they have read and electronically approved all preliminary information, including the basic characteristics of the Service, its price, payment method, and the right of withdrawal and its exceptions, the Pre-Purchase Information Form and this agreement.",
            "If either the Pre-Purchase Information Form or this agreement is not approved, the order is not completed and the SELLER enters into no commitment.",
            "This agreement is formed and enters into force when the BUYER approves it electronically at the payment step. The agreement date is recorded in the SELLER's records as the time of approval.",
          ],
        },
      ],
    },
    "iptal-iade": {
      title: "Cancellation and Refund Terms",
      summary:
        "How subscriptions are cancelled, when refunds are available and how refunds are paid. This page summarizes the refund rules in the Distance Sales Agreement and the Pre-Purchase Information Form in one place.",
      effectiveDateLabel: "Effective date",
      effectiveDate: "18 November 2026",
      sections: [
        {
          title: "1. Cancelling your subscription",
          paragraphs: [
            "Subscriptions do not renew automatically. You are reminded before the period ends, and a new payment is taken only after you confirm the renewal.",
            "If you do not renew, paid features switch off when the paid period ends and your account moves to the free plan automatically. No cancellation fee applies.",
          ],
        },
        {
          title: "2. Statutory right of withdrawal",
          paragraphs: [
            "Under the Distance Sales Regulation, consumers normally have 14 days to withdraw without giving a reason. This right does not apply to services performed instantly in electronic form, or whose performance starts with the consumer's approval before the withdrawal period ends (Article 15/1-ğ and 15/1-h).",
            "At checkout you are asked to confirm that you want the service to start immediately and that you give up the statutory withdrawal right once it has started. The payment step cannot be completed without this confirmation.",
          ],
        },
        {
          title: "3. 7-day commercial refund guarantee",
          paragraphs: [
            "Independently of the statutory rule, PDF Platform honours (for Plus, Pro and Business subscriptions only; the Starter plan and the 7-Day Pass are excluded) refund requests made within 7 days of the first payment, with no reason required. Reasonable limits apply to repeated or abusive requests.",
            "The 7-day refund guarantee covers the Plus, Pro and Business subscription plan payment (including extra seats bought in the same payment). If the plan is refunded within those 7 days and the account moves to the Free plan, extra seats bought separately after the plan are refunded too. Otherwise a separately bought seat is not refunded on its own; it stays usable until the end of the period it was bought for. An extra AI credit pack is added to the account as soon as payment is confirmed; because performance starts immediately with your approval, it is not refundable, even if unused. If the error is ours (for example a double charge or credits not being added), the amount is refunded or the credits are added. " + REFUND_SCOPE.en.excluded + " " + REFUND_SCOPE.en.singleUse + " Coupons and discounts do not apply to the 7-Day Pass; when it ends your account returns to the Free plan automatically.",
            "On Pro and Business, only part of the monthly AI allowance is open during the first 7 days after a plan payment (Pro: 10, Business: 40); the rest opens on day 8. You may open all of it immediately, in which case you give up the 7-day refund guarantee for that payment.",
            "After the 7 days no refund is due unless the law requires it; cases where the service is faulty or cannot be provided, and mandatory legal cases, are reserved. If you cancel, you keep full access until the end of the period you paid for.",
          ],
        },
        {
          title: "4. How to request a refund",
          paragraphs: [
            "Send your request from your account, or by email to info@pdfplatform.app from the address registered on your account. Please include the date of the payment.",
          ],
        },
        {
          title: "5. How refunds are paid",
          paragraphs: [
            "Refunds are made to the payment method used for the purchase; no cash payments are made. After your request reaches us, the amount is returned to the payment institution within 14 days at the latest; in practice the refund is usually started within 3–5 business days.",
            "For card payments the refund goes to the bank that issued the card. For instalment purchases the bank reflects the refund in line with the number of instalments. When the refund appears on the statement depends on the bank.",
            "The service contains no physical goods, so nothing needs to be returned.",
          ],
        },
        {
          title: "6. Service problems and complaints",
          paragraphs: [
            "If the service cannot be used at all, contact our support team; compensation (extra time or a refund) is assessed case by case. Wilful misuse of the service may exclude a refund.",
            "For complaints write to info@pdfplatform.app. As a consumer you may also apply to the Consumer Arbitration Committee or the Consumer Court.",
          ],
        },
        {
          title: "7. Delivery and shipping",
          paragraphs: [
            "PDF Platform is a digital service; no physical goods are shipped. There is therefore no shipping, delivery to an address or delivery fee.",
            "As soon as your payment is confirmed, the subscription you bought (or extra AI credits, CV Pass, extra seats) is activated automatically on your account, usually within seconds and with no waiting period.",
            "If your payment was received but the service did not activate on your account, write to info@pdfplatform.app and we will fix it promptly. Your invoice is issued as an e-invoice or an e-archive invoice, depending on whether the buyer is registered as an e-invoice taxpayer, and is delivered within the legal period (e-archive invoices are sent to your e-mail address).",
          ],
        },
      ],
    },
    "cerez-politikasi": {
      title: "Cookie Policy",
      summary:
        "Which cookies and similar storage items PDF Platform uses, why, and how you can control them.",
      effectiveDateLabel: "Effective date",
      effectiveDate: "9 November 2026",
      sections: [
        {
          title: "1. What are cookies?",
          paragraphs: [
            "Cookies and similar technologies (such as your browser's local storage) are small pieces of data stored on your device. They keep you signed in, remember your choices and, if you allow it, help us measure how the service is used.",
          ],
        },
        {
          title: "2. Categories and your consent",
          paragraphs: [
            "Essential (always on): keeps your login session, language preference and cookie choice. The service cannot work without them, so they need no consent.",
            "Payment processing (always on): needed to process subscription payments securely through our payment provider PayTR.",
            "Analytics (Google Analytics 4): page views and feature usage to improve the product. Active only if you accept.",
            "Error monitoring (Sentry): diagnostic reports to fix bugs faster. Active only if you accept.",
            "Each optional category needs your separate consent. Rejecting them does not limit the service.",
          ],
        },
        {
          title: "3. Cookies and storage items in use",
          paragraphs: [
            "| Cookie / Key | Purpose | Set by | Retention |",
            "| nbpdf-access-token | Authentication (JWT) | PDF Platform (first-party) | Session |",
            "| nbpdf-refresh-token | Persistent session | PDF Platform (first-party) | 7 days (HttpOnly cookie) |",
            "| nbpdf-language | Language preference | PDF Platform (first-party) | Indefinite (localStorage) |",
            "| nbpdf-cookie-consent-v2 | Records your consent choices | PDF Platform (first-party) | Indefinite (localStorage) |",
            "| _ga, _ga_* | Google Analytics 4 — anonymous usage statistics | Google LLC | 13 months |",
            "| sentry-* | Error monitoring and diagnostic reports (only with your consent) | Functional Software Inc. (Sentry) | Session |",
            "| Cloudflare Turnstile (cf_*, challenge data) | Bot verification at sign-in and sign-up; essential for account security, not used for advertising | Cloudflare, Inc. | Session / short-lived |",
          ],
        },
        {
          title: "4. Changing or withdrawing your choice",
          paragraphs: [
            "You can change or withdraw your choice at any time by clicking 'Cookie Settings' in the footer and selecting 'Necessary Only'. You can also delete cookies and local storage in your browser settings; essential items will then be created again when you next sign in.",
          ],
        },
        {
          title: "5. More information",
          paragraphs: [
            "For how we process personal data, see the Privacy Policy and the KVKK Disclosure. Questions: info@pdfplatform.app",
          ],
        },
      ],
    },
    cookieNotice: cookieNoticeCopy.en,
  },
  tr: {
    terms: {
      title: "Hizmet Şartları",
      summary:
        "İşbu Hizmet Şartları (“Şartlar”), PDF Platform’un kullanımına ilişkin sizinle Burak KAYA (NB Global Studio markası) arasında bağlayıcı bir sözleşmedir. Ürünü nasıl kullanabileceğinizi, abonelik kurallarını, yükümlülüklerinizi ve sorumluluğumuzun sınırlarını düzenler. Kişisel veriler yalnızca Gizlilik Politikamızda açıklanır; bu metin onun yerine geçmez.",
      effectiveDateLabel: "Yürürlük tarihi",
      effectiveDate: "9 Kasım 2026",
      sections: [
        {
          title: "1. Taraflar ve kabul",
          paragraphs: [
            "PDF Platform, NB Global Studio markası altında şahıs işletmesi sahibi Burak KAYA (“biz”) tarafından işletilir. Hesap oluşturarak, abone olarak veya hizmeti başka şekilde kullanarak bu Şartları okuduğunuzu ve bunlara uymayı kabul ettiğinizi beyan edersiniz.",
            "Hizmeti bir işletme adına kullanıyorsanız, bu Şartları o kuruluş adına kabul etmeye yetkili olduğunuzu taahhüt edersiniz.",
          ],
        },
        {
          title: "2. Hizmetin kapsamı",
          paragraphs: [
            "PDF Platform; PDF ve ilgili belgeler üzerinde çalışmayı sağlayan yazılım ve web tabanlı araçlar (örneğin birleştirme, ayırma, dönüştürme, sıkıştırma ve şifreleme), yapay zekâ destekli araçlar (özetleme, çeviri, veri çıkarma vb.) ile hesap, kimlik doğrulama ve abonelik özelliklerini sunar. Araçların bir kısmı dosyanızı yalnızca tarayıcınızda işler; hangisinin nerede çalıştığı Gizlilik Politikası’ndaki tabloda gösterilir.",
            "Güvenlik, yasal zorunluluklar, operasyon veya ürün gerekçeleriyle hizmetin bölümlerini değiştirebilir, askıya alabilir veya sonlandırabiliriz. Kesintisiz veya hatasız çalışma garantisi vermeyiz.",
          ],
        },
        {
          title: "3. Kullanım kuralları (kabul edilebilir kullanım)",
          paragraphs: [
            "Hizmeti yalnızca yürürlükteki mevzuata uygun kullanmalısınız. Yasadışı içerik işlemek, üçüncü kişi haklarını ihlal etmek veya teknik veya sözleşmesel sınırları aşmak için kullanamazsınız.",
            "Sistemlerimizi deneme, saldırı veya aşırı yük altında bırakma; performansı veya güvenliği zedeleyecek şekilde otomasyon veya tarama; yazılı onayımız olmadan hizmeti yeniden satma veya dağıtma; kimlik veya bağlantı bilgisi sahtekârlığı yasaktır.",
            "Yüklediğiniz veya işlediğiniz belgelerden ve bunları kullanma yetkisinden siz sorumlusunuz. Dosyalarınızın yasallığını denetlemek zorunda değiliz; uyumluluk yükümlülüğü size aittir.",
            "Kötüye kullanım şüphesinde inceleme yapabilir; bu Şartları veya hizmet güvenliğini tehdit ettiğine makul şekilde kanaat getirdiğimiz hallerde, bildirimli veya bildirimsiz erişimi askıya alabilir veya sonlandırabiliriz.",
          ],
        },
        {
          title: "4. Hesaplar ve güvenlik",
          paragraphs: [
            "Doğru kayıt bilgileri vermeli ve güncel tutmalısınız. Parolalar, API anahtarları ve diğer kimlik bilgilerinin korunması sizin sorumluluğunuzdadır.",
            "Hesabınızın yetkisiz kullanıldığından şüphelenirseniz bizi gecikmeksizin bilgilendirin. Erişimi yeniden açmadan önce ek doğrulama talep edebiliriz.",
            "18 yaşından küçük kullanıcılar hizmeti anne-babasının veya yasal temsilcisinin bilgisi dahilinde kullanmalıdır. Ücretli abonelik ve satın almalarda reşit olmayanlar için yasal temsilcinin onayı gerekir; onay yoksa işlem emredici mevzuat uyarınca geçersiz olabilir.",
          ],
        },
        {
          title: "5. Abonelik şartları",
          paragraphs: [
            "Bazı özellikler veya daha yüksek kullanım limitleri ücretli plan gerektirebilir. Plan adları, fiyatlar, dahil özellikler ve makul kullanım kuralları; abone olduğunuz andaki ürün, ödeme veya sipariş onayındaki hükümlerdir.",
            "Abonelikler kendiliğinden yenilenmez. Dönem sona ermeden önce size bir hatırlatma gönderilir; devam etmek isterseniz yenilemeyi onaylar ve yeni dönemin ücretini ödersiniz. Onay vermezseniz dönem sonunda ücretli özellikler sona erer ve hesabınız ücretsiz plana döner.",
            "Yasal gerekliliklere uygun makul bildirimle plan fiyatlarını veya özelliklerini yeni satın alımlar veya yenilemeler için değiştirebiliriz. Değişiklikler yalnızca yeni dönem için geçerli olur; yenilemeyi onaylamadan önce güncel fiyat ve koşullar size gösterilir.",
            "Türkiye’de mukim kullanıcılara (bireysel veya kurumsal) gösterilen TL fiyatlara KDV dahildir; kurumsal müşteriler bu KDV’yi faturaları üzerinden kendi mevzuatlarına göre değerlendirir; yurt dışında mukim olup ödemesini yurt dışında çıkarılmış bir kartla yapan kullanıcılara hizmet ihracatı istisnası uygulanabilir. Kartın yurt içi olduğu ya da ülkesinin belirlenemediği hâllerde fatura KDV’li düzenlenir. Bunun dışındaki vergiler (varsa), ödeme sırasında aksi belirtilmedikçe sizin sorumluluğunuzdadır.",
          ],
        },
        {
          title: "6. Sınırlamalar (feragatlar ve sorumluluk üst sınırı)",
          paragraphs: [
            "Hizmet “olduğu gibi” ve “müsait olduğu şekilde” sunulur. Yasal olarak izin verilen azami ölçüde; satılabilirlik, belirli bir amaca uygunluk ve ihlal etmeme dâhil zımni garantileri reddederiz.",
            "Ücretsiz kullanım: Kanunun izin verdiği ölçüde, kast veya ağır kusur halleri dışında ücretsiz hizmeti kullananlara karşı sorumluluk kabul etmeyiz. Ücretli kullanım: Tüketici olmayan (ticari) müşterilerde, bu Şartlardan veya hizmetten doğan her talep için toplam sorumluluğumuz, talebe konu olaydan önceki on iki (12) ay içinde bize ödediğiniz tutarla sınırlıdır; kâr kaybı, veri kaybı, işin kesintiye uğraması veya dolaylı ve sonuç olarak doğan zararlardan sorumlu olmayız.",
            "Bu sınırlamalar kast veya ağır kusur hallerinde, ölüm veya vücut bütünlüğünün zarar görmesinde ve kanunen sınırlanamayan tüm hallerde uygulanmaz. Tüketici sıfatıyla hareket ediyorsanız, bu Şartlardaki hiçbir hüküm 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve diğer emredici mevzuattan doğan haklarınızı sınırlamaz; bu haklara aykırı hüküm sizin bakımınızdan uygulanmaz.",
            "Bazı hukuk düzenleri belirli sınırlamalara izin vermez; bu durumlarda sorumluluğumuz kanunun izin verdiği azami ölçüde sınırlıdır.",
            "Çıktı dosyaları ve yapay zekâ sonuçları: Yapay zekâ ile üretilen sonuçlar hata veya eksiklik içerebilir; kullanmadan veya dayanmadan önce kontrol etmek sizin sorumluluğunuzdadır. Sunucularımızda üretilen dosyalar için teknik bir kayıt tutarız (zaman, araç, plan ve dosyanın kriptografik parmak izi; dosyanın içeriği asla saklanmaz). Tamamen tarayıcınızda çalışan araçlar dosyanızı bize göndermez ve bu kaydı oluşturmaz. Dosyayı indirdikten sonra değiştirirseniz değiştirilmiş dosyadan sorumlu olmayız; her türlü iade veya kredi talebi kayıtlarımıza göre değerlendirilir.",
          ],
        },
        {
          title: "7. Fikri mülkiyet",
          paragraphs: [
            "PDF Platform, markalar, yazılım, dokümantasyon ve ilgili materyaller Burak KAYA (NB Global Studio) veya lisans verenlerinin mülkiyetindedir. Bu Şartlar, sunulan hizmeti kullanma dışında mülkiyet hakkı vermez.",
            "Kendi içeriğinizdeki haklar size aittir. Hizmeti işletmek için makul ölçüde gerekli hakları (örneğin gönderdiğiniz dosyaları işleme ve hesap verilerini barındırma) bize tanırsınız.",
          ],
        },
        {
          title: "8. Sona erdirme",
          paragraphs: [
            "Hizmeti dilediğiniz zaman kullanmayı bırakabilirsiniz. Bu Şartlara önemli ölçüde aykırılık, yasal zorunluluk veya mümkünse makul önceden bildirimle hizmeti sonlandırma hallerinde erişiminizi askıya alabilir veya sonlandırabiliriz.",
            "Doğası gereği sürmesi gereken hükümler (sorumluluk sınırları, fikri mülkiyet ve uygulanacak hukuk gibi) sona ermeden sonra da geçerliliğini korur.",
          ],
        },
        {
          title: "9. Uygulanacak hukuk ve uyuşmazlıklar",
          paragraphs: [
            "Bu Şartlara Türk hukuku uygulanır. Tüketici olarak hareket ediyorsanız, 6502 sayılı Kanun uyarınca Tüketici Hakem Heyetlerine ve Tüketici Mahkemelerine başvuru hakkınız saklıdır; bu Şartlardaki hiçbir hüküm bu hakkı sınırlamaz.",
            "Tüketici olmayan (ticari) kullanıcılarla bu Şartlardan doğan uyuşmazlıklarda Trabzon Mahkemeleri ve İcra Daireleri yetkilidir.",
            "Resmi yollara başvurmadan önce ürün veya web sitemizde belirtilen e-posta üzerinden bizimle iletişime geçerek çözüm arayabilirsiniz.",
          ],
        },
        {
          title: "10. Değişiklikler ve iletişim",
          paragraphs: [
            "Bu Şartları zaman zaman güncelleyebiliriz. Güncellenmiş sürümü güncellenmiş yürürlük tarihiyle yayınlarız. Önemli değişiklikleri yasal gereklilik ve uygunluk çerçevesinde e-posta veya ürün içi bildirimle duyurabiliriz.",
            "Şartlarla ilgili sorular: info@pdfplatform.app",
          ],
        },
      ],
    },
    privacy: {
      title: "Gizlilik Politikası",
      summary:
        "Bu Gizlilik Politikası, PDF Platform’u (web uygulaması, kimlik doğrulama ve ilgili hizmetler) kullandığınızda Burak KAYA’nın (NB Global Studio) kişisel verileri nasıl topladığını, kullandığını, sakladığını ve koruduğunu açıklar. Ürünü kullanma hakkınız, abonelikler ve sorumluluk sınırları Hizmet Şartlarımızda düzenlenir; bu metin onların yerine geçmez.",
      effectiveDateLabel: "Yürürlük tarihi",
      effectiveDate: "19 Kasım 2026",
      sections: [
        {
          title: "1. Veri sorumlusu",
          paragraphs: [
            "PDF Platform ile bağlantılı olarak işlenen kişisel verilerden sorumlu veri sorumlusu, “NB Global Studio” markasını kullanan şahıs işletmesi sahibi Burak KAYA’dır (Hızırbey Vergi Dairesi, Vergi No: 5300847203, Toklu Mahallesi, Gürpınar Sk. No: 2 A İç Kapı No: 26, Ortahisar/Trabzon). Talepler için bu politikanın sonundaki iletişim adresini kullanabilirsiniz.",
          ],
        },
        {
          title: "2. Topladığımız kişisel veriler",
          paragraphs: [
            "Hesap ve kimlik: e-posta adresi, kimlik doğrulama tanımlayıcıları (karma parolalar veya OAuth sağlayıcı bağlantısı dahil), hesap rolü, abonelik veya plan bilgisi, tercih edilen dil ve hesap etkinliğiyle ilgili zaman damgaları.",
            "Fatura bilgileri: ödeme sırasında verdiğiniz ad, soyad veya unvan, fatura adresi, şehir, ülke, cep telefonu ve e-posta adresiniz; kurumsal fatura için vergi kimlik numarası ve vergi dairesi, bireysel fatura için (yalnızca bildirmeniz hâlinde) T.C. kimlik numaranız. Faturayı fatura entegratörümüz BirFatura düzenler; bu bilgiler yasal faturanın düzenlenebilmesi için ona iletilir. T.C. kimlik ve vergi numaraları hesabınızda şifrelenmiş olarak saklanır ve günlük/hata kayıtlarına yazılmaz.",
            "Kullanım ve ürün verileri: güvenlik ve güvenilirlik için gerekli operasyon günlükleri; açık rızanızla web istemcisinden temel analitik olayları (örneğin sayfa veya ekran tanımlayıcıları ve oturum bağlamı).",
            "Destek ve iletişim: iletişim veya destek kanalları aracılığıyla gönderdiğiniz içerik, e-posta adresiniz ve mesaj metni.",
            "Araç puanları ve geri bildirim: Bir araca yıldız verdiğinizde puanınız ve isteğe bağlı olarak yazdığınız kısa yorum kaydedilir. Varsayılan olarak bu kayıt kimliğinizle ilişkilendirilmez: adınız, e-postanız veya hesap bilginiz saklanmaz. Aynı aracın aynı kişi tarafından tekrar tekrar puanlanmasını önlemek için IP adresiniz ve tarayıcı bilginizden geri döndürülemez bir imza üretilir; ham IP adresi saklanmaz. Yalnızca siz isterseniz — yorumun altındaki kutuya e-posta adresinizi yazarsanız ya da giriş yapmışken «düzelince hesabımdaki e-postaya haber verin» seçeneğini işaretlerseniz — yorumunuz bu adresle (veya hesabınızla) ilişkilendirilir ve yorumunuza yanıt vermek için tek tek, elle e-posta gönderilebilir. Bu adres yalnızca o geri bildirime yanıt için kullanılır; pazarlama veya toplu ileti için kullanılmaz. Adres ve yanıt metni, yorumla birlikte en geç 180 gün sonra silinir; hesabınızı silerseniz hesap bağlantısı ve adres hemen koparılır. Adres bırakmadıysanız belirli bir puanı geri izleyip size ulaşmamız teknik olarak mümkün değildir. Lütfen yorum kutusuna gereksiz kişisel bilgi yazmayınız.",
            "Teknik veriler: IP adresi, tarayıcı türü, cihaz veya işletim sistemi ipuçları ve izin verdiğiniz hata raporları (kısa yığın izi veya tanı metni içerebilir).",
            "Dosya işleme (cihazda ve sunucuda): Cihazda çalışan araçlarda (ör. birleştirme, bölme, döndürme, sayfa silme ve sıralama, görselden PDF, belge tarama ve OCR) dosyanız tarayıcınızdan çıkmaz, sunucumuza yüklenmez. Word/Excel/PowerPoint dönüştürme, sıkıştırma ve PDF Düzenle gibi sunucuda çalışan araçlarda dosya işlem için sunucumuza yüklenir ve bu metindeki saklama sürelerine göre silinir.",
            "Yapay zekâ araç içeriği: Yapay zekâ destekli araçları (örneğin özetleme, sohbet, çeviri, veri çıkarma, karşılaştırma, gizleme) kullandığınızda, belgenizden cihazınızda çıkarılan metin sonucu üretmek üzere yapay zekâ sağlayıcımıza gönderilir. Bu metin, dosyanızda mevcutsa kişisel veri içerebilir. Çeviride, sayfa düzenini korumak için PDF dosyasının kendisi de sunucumuza yüklenir ve işlem bitince silinir. Yapısal araçlar (birleştirme, bölme, döndürme, imzalama, işaretleme vb.) tarayıcınızda çalışır ve dosyanız bunlar için gönderilmez; parola korumalı veya 80 MB'tan büyük dosyalar bu araçlarda işlenmek üzere sunucuya gönderilebilir.",
            "İşlediğiniz dosyaların tam içeriğini bu politika ayrıntılı olarak listelemez; dosya içeriği ürünün teknik işleyişi kapsamında işlenir ve yalnızca kişisel veri içermesi hâlinde bu açıklamalarla ilişkilidir.",
          ],
        },
        {
          title: "2a. Hangi araçta dosyanız nerede işlenir?",
          paragraphs: [
            "Aşağıdaki tablo her aracımız için dosyanızın cihazınızda mı yoksa sunucumuzda mı işlendiğini ve ne kadar süre tutulduğunu gösterir. Sunucuda işlenen araçlarda yüklediğiniz dosya işlem biter bitmez geçici alandan silinir; ürettiğimiz çıktı dosyası indirebilmeniz için en fazla 24 saat tutulur ve otomatik silinir. Cihazda çalışan araçlarda dosyanız sunucumuza hiç ulaşmaz.",
            ...toolProcessingTableLines("tr"),
            "Çeviri dışındaki yapay zekâ araçlarında dosyanın kendisi yüklenmez; cihazınızda çıkarılan metin sonucu üretmek için sunucumuza ve yapay zekâ sağlayıcımıza (Anthropic) gönderilir, saklanmaz. Çeviri aracında ayrıca, sayfa düzenini korumak için PDF dosyasının kendisi sunucumuza yüklenir ve işlem bitince silinir; yapay zekâ sağlayıcısına yalnızca metin gönderilir. Sunucuda işlenen araçlarda çıktı için SHA-256 parmak izi ve boyut gibi içerik taşımayan kayıtlar tutulur (6. bölüm).",
          ],
        },
        {
          title: "2b. İmza İste: imzalayan kişi",
          paragraphs: [
            "«İmza İste» ile size bir belge gönderildiyse, hesabınız olmasa da bu bölüm sizin için geçerlidir. Belgeyi gönderen kişi ya da kurum, belgenin içeriğinden ve onu size göndermekten sorumludur; biz yalnızca imzalama hizmetini sunar ve bu süreçte verilerinizi onun adına işleriz.",
            "İşlenen veriler: e-posta adresiniz, imza sayfasında yazdığınız ad soyad, çizdiğiniz veya yüklediğiniz imza görüntüsü, belgeyi görüntüleme/imzalama/reddetme zamanları, onay kutusunu işaretlediğinize dair kayıt ve bağlantı bilginizin geri döndürülemez özeti (IP adresiniz açık saklanmaz). Belgenin kendisi de saklanır.",
            "Amaç: imzanın sizden geldiğini ve belgenin imzadan sonra değişmediğini kanıtlayabilmek, imzalı belgeyi göndericiye iletmek ve zaman damgalı bir denetim kaydı oluşturmak. Bu veriler pazarlama için kullanılmaz.",
            "Saklama: imza bağlantısı 14 gün geçerlidir. Belge, imza ve denetim kaydı, isteği gönderen kullanıcı silene veya hesabını kapatana kadar saklanır. Haklarınız için 9. bölüme bakın; belgeyle ilgili talepler için önce göndericiye de başvurabilirsiniz.",
          ],
        },
        {
          title: "3. Kişisel verileri kullanma amaçları",
          paragraphs: [
            "Hizmeti sunmak ve güvence altına almak: kullanıcı kaydı ve kimlik doğrulama, plan limitlerini uygulama, dolandırıcılık ve kötüye kullanımı önleme, altyapıyı işletme.",
            "Yapay zekâ destekli özellikleri sunmak: belge metninizi yapay zekâ sağlayıcımıza göndererek özet, çeviri, veri çıkarma, karşılaştırma ve benzeri çıktılar üretmek; bu metin yalnızca sonucunuzu üretmek için kullanılır, sağlayıcının modellerini eğitmek için kullanılmaz.",
            "Sizinle iletişim: işlemsel mesajlar (doğrulama, güvenlik bildirimleri), destek taleplerine yanıt ve izin verildiğinde ürün güncellemeleri.",
            "Ürünü geliştirmek: sorun giderme, toplu istatistikler ve çerez bildirimini kabul ettiğinizde isteğe bağlı analitik.",
            "Yasal yükümlülükler: yasal taleplere yanıt ve kanunun gerektirdiği sürelerle kayıt saklama.",
          ],
        },
        {
          title: "4. Çerezler ve yerel depolama",
          paragraphs: [
            "Oturumu sürdürmek (yapılandırmaya bağlı olarak yenileme belirteci dahil), dil tercihini hatırlamak ve çerez onay tercihinizi kaydetmek için zorunlu çerezler veya benzeri depolama kullanırız.",
            "Zorunlu olmayan analitik, çerez bildirimini kabul ettikten sonra web istemcisinde çalışır. Depolamayı temizleyerek veya tarayıcı ayarlarınızı değiştirerek rızanızı geri alabilirsiniz; zorunlu depolama olmadan bazı özellikler çalışmayabilir.",
          ],
        },
        {
          title: "5. Paylaşım ve işleyenler",
          paragraphs: [
            "Hizmeti çalıştırmak için şu hizmet sağlayıcı gruplarından yararlanırız ve yalnızca görevleri için gerekli veriyi talimatlarımız çerçevesinde işlemelerini sağlarız: sunucu, veritabanı ve web arayüzü barındırma (Render); dosya ve çıktı depolama (bulut depolama — Cloudflare R2); giriş ve kayıtta otomatik kullanım doğrulaması (Cloudflare Turnstile); e-posta gönderimi ve “Google ile giriş” (Google); ödeme (PayTR — kart bilgileriniz bize ulaşmaz, doğrudan PayTR’de işlenir); fatura düzenleme (BirFatura — yasal fatura için gerekli ad veya unvan, adres, e-posta, telefon ve vergi/T.C. kimlik numarası bu sağlayıcıya iletilir); yapay zekâ (Anthropic); yalnızca onayınızla analitik (Google Analytics) ve hata izleme (Sentry).",
            "Yapay zekâ işleyeni: Yapay zekâ destekli özelliklerimiz Anthropic (Anthropic PBC, ABD) altyapısını kullanır. Yapay zekâ araçlarına gönderdiğiniz belge metni yalnızca sonucunuzu üretmek amacıyla Anthropic'e iletilir; Anthropic'in API şartları gereği modellerin eğitiminde kullanılmaz; ancak sağlayıcı bu veriyi yalnızca güvenlik denetimi amacıyla en fazla 30 gün saklayabilir. Yalnızca belge metni gönderilir, dosyanın kendisi gönderilmez.",
            "Kişisel verilerinizi satmayız. Yasal zorunluluk, hakların ve güvenliğin korunması veya birleşme veya varlık devri (verilerinizin korunmasının sürmesi koşuluyla) hallerinde bilgi açıklanabilir.",
          ],
        },
        {
          title: "5a. Çerezler ve üçüncü taraf hizmetler",
          paragraphs: [
            "Aşağıdaki tabloda sitede kullanılan tüm çerez ve benzer depolama öğeleri, amaçları, sorumlu üçüncü taraf ve saklama süreleriyle listelenmiştir.",
            "| Çerez / Anahtar | Amaç | Yerleştiren | Saklama Süresi |",
            "| nbpdf-access-token | Kimlik doğrulama (JWT) | PDF Platform (birinci taraf) | Oturum |",
            "| nbpdf-refresh-token | Kalıcı oturum | PDF Platform (birinci taraf) | 7 gün (HttpOnly çerez) |",
            "| nbpdf-language | Dil tercihi | PDF Platform (birinci taraf) | Süresiz (localStorage) |",
            "| nbpdf-cookie-consent-v2 | Çerez onay tercihlerinizi kaydeder | PDF Platform (birinci taraf) | Süresiz (localStorage) |",
            "| nb_tool_ratings_v1 | Hangi araca puan verdiğinizi hatırlar (aynı soruyu tekrar sormamak için) | PDF Platform (birinci taraf) | Süresiz (localStorage) |",
            "| _ga, _ga_* | Google Analytics 4 — anonim kullanım istatistikleri | Google LLC | 13 ay |",
            "| sentry-* | Hata izleme ve tanı raporları (yalnızca onayınızla aktif) | Functional Software Inc. (Sentry) | Oturum |",
            "| Cloudflare Turnstile (cf_*, doğrulama verisi) | Giriş ve kayıtta otomatik (bot) kullanım doğrulaması; hesap güvenliği için zorunludur, reklam amacıyla kullanılmaz | Cloudflare, Inc. | Oturum / kısa süreli |",
            "Analitik ve hata izleme onayını istediğiniz zaman alt kısımdaki 'Çerez Ayarları'ndan 'Yalnızca Zorunlu' seçeneğini belirleyerek geri alabilirsiniz.",
          ],
        },
        {
          title: "6. Saklama süresi",
          paragraphs: [
            "Kişisel verileri aşağıda belirtilen süreler boyunca saklarız; süre dolduğunda veriler silinir veya anonimleştirilir:",
            "Hesap verileri: Hesabınız aktif olduğu sürece ve silme talebinin işlenmesinden itibaren 30 gün.",
            "Hesap açılışındaki onay kayıtları (Hizmet Şartları/Gizlilik kabulü, aydınlatma okundu; zaman, sürüm ve IP adresi): hesabınız silinene kadar.",
            "Ödeme öncesi onay kayıtları (Ön Bilgilendirme ve Mesafeli Satış onayı, cayma hakkı feragati, reşit olma / yasal temsilci beyanı; zaman ve metin sürümü): iade ve fatura uyuşmazlıklarında ispat için ilgili ödeme kaydının bir parçası olarak tutulur ve ödeme kayıtları gibi 10 yıl saklanır.",
            "İşlem günlükleri: Oluşturulma tarihinden itibaren 90 gün; sonrasında arşivlenir ve oluşturulmasından 1 yıl sonra silinir.",
            "İndirme günlükleri: Oluşturulma tarihinden itibaren 90 gün (IP adresi ve tarayıcı bilgisi dahil); sonrasında IP adresi ve tarayıcı bilgisi silinir, kayıt oluşturulmasından 1 yıl sonra tamamen silinir.",
            "Çıktı dosyası parmak izleri (sunucumuzda üretilen dosyanın SHA-256 özeti, boyutu, aracı ve planı; dosya içeriği asla saklanmaz): iade ve fatura uyuşmazlıklarının çözümü için oluşturulma tarihinden itibaren 1 yıl, ardından silinir.",
            "Yapay zekâ istek kayıtları (araç, zaman, düşülen hak, sonuç durumu ile girdi ve sonucun SHA-256 özeti; belge metni ve sonucun kendisi asla saklanmaz): iade ve fatura uyuşmazlıklarının çözümü için oluşturulma tarihinden itibaren 1 yıl, ardından silinir.",
            "Fatura ve ödeme kayıtları: 10 yıl. Vergi Usul Kanunu (VUK) Madde 253 5 yıl, Türk Ticaret Kanunu (TTK) Madde 82 10 yıl saklamayı gerektirir; uzun olan süre uygulanır. Fatura için verdiğiniz T.C. kimlik numarası hesabınızla birlikte silinir; vergi numarası, fatura kaydının parçası olarak (şifreli) aynı süre saklanır. Fatura entegratöründeki ve Gelir İdaresi Başkanlığı’ndaki fatura kayıtları ilgili mevzuata tabidir.",
            "Kart kanıtı (yabancı para birimli ödemelerde kartın ilk 6 hanesi — şifreli — ve “yurt içi / yurt dışı / belirlenemedi” sonucu): vergi uygulamasının ispatı için ilgili ödeme ve fatura kaydıyla aynı süre (10 yıl); süre dolduğunda ilk 6 hane silinir. Bu bilgi yalnızca yetkili yönetici tarafından, bir incelemeye veya uyuşmazlığa yanıt vermek gerektiğinde şifresi çözülerek görüntülenir.",
            "Analitik veriler: 13 ay (Google Analytics 4 varsayılan saklama süresiyle uyumlu).",
            "Hata ve tanı günlükleri: 30 gün.",
            "Araç puanlarındaki açıklama metinleri (ve geri dönüş için bırakılan e-posta, hesap bağlantısı ile yanıt metni): 180 gün. Bu sürenin sonunda açıklama ve bu bilgiler silinir; puanın kendisi (yıldız) ortalamayı oluşturduğu için kalır.",
            "Ticari elektronik ileti onay kayıtları: İzin verdiğinizi veya geri aldığınızı ispat edebilmek ve olası itiraz, şikâyet ve denetimlere karşı, kaydın tarihinden itibaren 10 yıl.",
            "Yüklenen dosyalar: Sunucuda işlenen araçlarda yüklediğiniz dosya işlem biter bitmez geçici alandan silinir; ürettiğimiz çıktı dosyası indirebilmeniz için en fazla 24 saat tutulur ve otomatik olarak silinir (araç bazında ayrıntı için 2a. bölümdeki tabloya bakın). İki özellik bunun istisnasıdır ve belgeleri siz silene veya hesabınız silinene kadar saklar: Belge Tarayıcı'da «Hesabıma kaydet» ile sakladığınız taramalar (planınızın tarama sınırını aşan eski taramalar otomatik silinir) ve «İmza İste» ile gönderdiğiniz belgeler ile imzalı kopyaları (imza bağlantısı 14 gün geçerlidir).",
          ],
        },
        {
          title: "6a. Ticari elektronik iletiler (tanıtım e-postaları)",
          paragraphs: [
            "Kampanya, indirim, yenilik duyurusu ve benzeri tanıtım içeren e-postaları yalnızca bunu açıkça kabul eden kullanıcılara göndeririz. Onay, kayıt sırasında işaretlenmesi tamamen isteğe bağlı olan ayrı bir kutu ile alınır; varsayılan olarak işaretli değildir ve onay vermemek hizmetin kullanımını hiçbir şekilde kısıtlamaz.",
            "Onayınızın kanıtı olarak onayın tarihi, alındığı kanal, o sırada size gösterilen metin ve bağlantı bilgileriniz kaydedilir. Bu kayıt, 6563 sayılı Kanun ve ilgili Yönetmelik kapsamındaki ispat yükümlülüğümüzü yerine getirmek için tutulur ve başka bir amaçla kullanılmaz.",
            "Tanıtım e-postalarından çıkmak için e-postanın altındaki bağlantıya tıklamanız yeterlidir; talebiniz anında işlenir, ayrıca bir işlem yapmanız gerekmez. Çıkış yaptıktan sonra size tanıtım e-postası gönderilmez.",
            "İşlem e-postaları bu kapsamda değildir: e-posta doğrulama, parola sıfırlama, güvenlik uyarısı, fatura ve makbuz, abonelik ve tahsilat bildirimleri, imza talepleri ve destek yanıtları hizmetin işleyişinin parçasıdır ve tanıtım aboneliğinden çıksanız da gönderilmeye devam eder. Bu e-postaların içinde tanıtım veya satın almaya özendirme yer almaz.",
          ],
        },
        {
          title: "7. Güvenlik",
          paragraphs: [
            "Kişisel verileri yetkisiz erişim, değişiklik, ifşa veya imhaya karşı korumak için uygun teknik ve idari önlemler uygularız. İnternet üzerinden iletimde mutlak güvenlik yoktur; güçlü parola ve güvenli hesap alışkanlıkları önerilir.",
          ],
        },
        {
          title: "8. Uluslararası aktarım",
          paragraphs: [
            "Hizmet sağlayıcılarımızın bir kısmı verileri Türkiye dışında işler: yapay zekâ sağlayıcımız Anthropic (ABD; yalnızca belge metni), e-posta ve “Google ile giriş” için Google (ABD; e-posta adresi ve giriş bilgileri), barındırma ve depolama sağlayıcılarımız Render (sunucularımız Frankfurt, Almanya’dadır) ve Cloudflare (hesap ve hizmet verileri, çıktı dosyaları, giriş doğrulaması için IP adresi ve tarayıcı bilgisi) ve, yalnızca onayınızla, analitik (Google Analytics) ve hata izleme (Sentry) sağlayıcılarımız. Ödeme (PayTR) ve fatura (BirFatura) sağlayıcılarımız Türkiye’de yerleşik şirketlerdir. Bu aktarımlar 6698 sayılı Kanun’un 9. maddesi kapsamındadır. Yapay zekâ araçlarında aktarım yalnızca siz bir yapay zekâ aracını kullanmayı seçtiğinizde ve yalnızca belge metni için gerçekleşir; cihazda çalışan araçlarda dosyanız cihazınızdan çıkmaz. Aktarıma ilişkin güvence mekanizmaları hakkında bilgi almak için info@pdfplatform.app adresine yazabilirsiniz.",
          ],
        },
        {
          title: "9. Haklarınız",
          paragraphs: [
            "Türkiye’de mukimseniz 6698 sayılı Kanun’un 11. maddesindeki haklarınız (öğrenme, bilgi talep etme, düzeltme, silme, itiraz ve zararın giderilmesi) Aydınlatma Metni’nde sıralanmıştır. Başvurunuza 30 gün içinde yanıt veririz; yanıttan memnun kalmazsanız Kişisel Verileri Koruma Kurumu’na (www.kvkk.gov.tr) şikâyet edebilirsiniz. Diğer ülkelerde mukimseniz bulunduğunuz yerdeki denetim otoritesine başvurma hakkınız da olabilir.",
            "Taleplerinizi info@pdfplatform.app adresine net bir açıklamayla iletebilirsiniz. Yanıt vermeden önce kimliğinizi doğrulamamız gerekebilir.",
          ],
        },
        {
          title: "10. Çocuklar",
          paragraphs: [
            "PDF Platform çocuklara özel olarak yönelik değildir. Anne-baba veya yasal temsilci olarak çocuğunuzun kişisel verilerinin işlendiğini düşünüyorsanız info@pdfplatform.app adresine başvurabilirsiniz; talebiniz incelenir ve uygun olduğunda veriler silinir.",
          ],
        },
        {
          title: "11. Bu politikanın güncellenmesi",
          paragraphs: [
            "Bu Gizlilik Politikasını zaman zaman güncelleyebiliriz. Üstteki yürürlük tarihi değişir; önemli değişikliklerde yasal gereklilik ve uygunluk çerçevesinde ek bildirim sağlarız.",
          ],
        },
        {
          title: "12. İletişim",
          paragraphs: ["Gizlilik soruları: info@pdfplatform.app"],
        },
      ],
    },
    kvkk: {
      title: "Kişisel Verilerin İşlenmesi Hakkında Aydınlatma Metni",
      summary:
        "NB Global Studio markasının sahibi Burak KAYA olarak, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamındaki veri sorumlusu sıfatıyla kişisel verilerinizin güvenliği ve gizliliği konusundaki sorumluluğumuzun bilinciyle hareket etmekteyiz. Bu Aydınlatma Metni, hangi kişisel verilerinizi, hangi amaçlarla, hangi hukuki sebeple işlediğimizi ve KVKK madde 11 kapsamındaki haklarınızı açıklamaktadır.",
      effectiveDateLabel: "Yürürlük tarihi",
      effectiveDate: "19 Kasım 2026",
      sections: [
        {
          title: "1. Veri Sorumlusu",
          paragraphs: [
            "Veri sorumlusu: Burak KAYA (şahıs işletmesi; “NB Global Studio” markasını kullanır) — Hızırbey Vergi Dairesi, Vergi No: 5300847203, Adres: Toklu Mahallesi, Gürpınar Sk. No: 2 A İç Kapı No: 26, Ortahisar/Trabzon (bundan böyle ‘Şirket’ olarak anılacaktır).",
            "İletişim: info@pdfplatform.app — KVKK kapsamındaki tüm başvurularınızı bu adrese iletebilirsiniz.",
          ],
        },
        {
          title: "2. İşlenen Kişisel Veriler",
          paragraphs: [
            "Kimlik ve iletişim bilgileri: Ad, soyad, e-posta adresi; hesap oluşturma ve kimlik doğrulama süreçlerinde işlenir.",
            "Ödeme ve fatura bilgileri: Ad, soyad veya unvan, adres, posta kodu, şehir, ülke, cep telefonu, e-posta; kurumsal faturada vergi kimlik numarası ve vergi dairesi, bireysel faturada (bildirmeniz hâlinde) T.C. kimlik numarası; ödeme altyapısı sağlayıcısına (PayTR) iletilerek güvenli tahsilat amacıyla, fatura entegratörümüze (BirFatura) iletilerek yasal fatura düzenlenmesi amacıyla işlenir. T.C. kimlik ve vergi numaraları sistemimizde şifrelenmiş olarak saklanır. Kart numarası, CVV gibi ödeme aracı bilgileri sistemimizde saklanmaz; doğrudan PayTR’nin PCI DSS uyumlu altyapısında işlenir.",
            "Kart kanıtı (yalnızca yabancı para birimiyle yapılan ödemelerde): Ödeme tamamlandıktan sonra, ödeme kuruluşumuz PayTR’nin bize iletebildiği maskeli kart bilgisinden yalnızca kartın ilk 6 hanesi (banka kimlik numarası – BIN) ve kart markası alınır; ilk 6 haneden kartı çıkaran bankanın ülkesi belirlenir. Kart numarasının kalan hanelerini, CVV’yi ve son kullanma tarihini hiçbir şekilde almaz, kaydetmez ve görmeyiz. İlk 6 hane sistemimizde şifrelenmiş olarak, kartın ülkesi ise “yurt içi / yurt dışı / belirlenemedi” sonucuyla birlikte saklanır.",
            "Teknik ve kullanım verileri: IP adresi, tarayıcı/cihaz bilgisi, oturum bilgileri; güvenlik, sahteciliğin önlenmesi ve sistem performansı amaçlarıyla işlenir.",
            "Yüklenen belgeler: PDF ve diğer dosyalar işlem için geçici olarak sunucularımızda tutulur; işlem tamamlandıktan kısa süre sonra otomatik olarak silinir. Yapısal araçlarda (birleştirme, dönüştürme vb.) belge içeriğine anlamsal analiz uygulanmaz.",
            "Dosya işleme (cihazda ve sunucuda): Cihazda çalışan araçlarda (ör. birleştirme, bölme, döndürme, sayfa silme ve sıralama, görselden PDF, belge tarama ve OCR) dosyanız tarayıcınızdan çıkmaz, sunucumuza yüklenmez. Word/Excel/PowerPoint dönüştürme, sıkıştırma ve PDF Düzenle gibi sunucuda çalışan araçlarda dosya işlem için sunucumuza yüklenir ve bu metindeki saklama sürelerine göre silinir.",
            "Yapay zekâ araç içeriği: Yapay zekâ destekli araçları (özetleme, sohbet, çeviri, veri çıkarma, karşılaştırma, gizleme, sözleşme denetimi) kullandığınızda, belgenizden çıkarılan metin sonucu üretmek amacıyla yapay zekâ sağlayıcımıza (Anthropic, ABD) aktarılır; bu metin dosyanızda mevcutsa kişisel veri içerebilir. Yalnızca belge metni gönderilir, dosyanın kendisi gönderilmez.",
          ],
        },
        {
          title: "2a. İmza İste kapsamında imzalayan kişi",
          paragraphs: [
            "Hesabınız olmasa da size «İmza İste» ile bir belge gönderildiyse; e-posta adresiniz, ad soyadınız, imza görüntünüz, görüntüleme/imza/ret zamanlarınız, onay kaydınız ve bağlantı bilginizin geri döndürülemez özeti işlenir. Amaç, imzanın size ait olduğunu ve belgenin değişmediğini ispat etmek ve imzalı belgeyi göndericiye iletmektir.",
            "Hukuki sebep: sözleşmenin ifası için gerekli olması (KVKK md. 5/2-c) ve bir hakkın tesisi, kullanılması veya korunması için zorunlu olması (md. 5/2-e). Veriler pazarlama amacıyla kullanılmaz ve yurt içi/yurt dışı hizmet sağlayıcılarımız dışında üçüncü kişilerle paylaşılmaz; belge ve imzalı kopya isteği gönderen kullanıcıya iletilir. Saklama: isteği gönderen kullanıcı belgeyi silene veya hesabını kapatana kadar.",
          ],
        },
        {
          title: "3. İşlemenin Amaçları ve Hukuki Sebebi",
          paragraphs: [
            "Sözleşmenin kurulması ve ifası (KVKK md. 5/2-c): Hesap oluşturma, ödeme işlemi, abonelik yönetimi ve hizmetlerin sunulması.",
            "Meşru menfaat (KVKK md. 5/2-f): Hizmetin güvenliğinin sağlanması, dolandırıcılık ve kötüye kullanımın önlenmesi, sistem performansı.",
            "Hukuki yükümlülüğün yerine getirilmesi (KVKK md. 5/2-ç): Vergi mevzuatı ve diğer kanuni yükümlülükler kapsamında fatura ve kayıt tutma; fatura için T.C. kimlik / vergi kimlik numarasının işlenmesi bu kapsamdadır.",
            "Bir hakkın tesisi, kullanılması veya korunması (KVKK md. 5/2-e): İade, itiraz ve fatura uyuşmazlıklarında ispat için ödeme öncesi onay kayıtlarının (sözleşme onayı, cayma hakkı feragati, reşit olma / yasal temsilci beyanı) saklanması.",
            "Kart kanıtının işlenme amacı — hukuki yükümlülük ve hakkın korunması (KVKK md. 5/2-ç ve 5/2-e): Yurt dışındaki müşteriye sunulan hizmette KDV Kanunu md. 11/1-a (hizmet ihracatı) istisnasının uygulanıp uygulanmayacağını belirlemek için kartın yurt içi mi yurt dışı mı olduğunun tespiti. İstisna yalnızca hizmetin yurt dışındaki müşteriye yapılması ve ödemenin yurt dışından gelmesi hâlinde uygulanabildiğinden, bu bilgi vergi mevzuatına uygun fatura düzenlemek için gereklidir. Aynı bilgi, bir vergi incelemesinde ya da uyuşmazlıkta “faturanın neden KDV’siz/KDV’li düzenlendiğini” ispat etmek için saklanır. Kartınız yurt içi çıkmışsa ya da ülkesi belirlenemezse fatura KDV’li düzenlenir. Bu bilgi pazarlama, profilleme veya başka hiçbir amaçla kullanılmaz.",
            "Yapay zekâ destekli araçların sunulması (KVKK md. 5/2-c — sözleşmenin ifası): Bir yapay zekâ aracını kullanmayı seçtiğinizde, talebinizi yerine getirmek üzere belge metninizin yapay zekâ sağlayıcısına aktarılarak sonuç üretilmesi. Bu aktarımın yurt dışına yapılması ayrıca md. 9 kapsamında değerlendirilir (4. bölüm).",
            "Açık rıza (KVKK md. 5/1): Analitik ve pazarlama amaçlı çerezler gibi zorunlu olmayan veri işleme faaliyetleri için ayrıca açık rızanız alınır.",
          ],
        },
        {
          title: "4. Kişisel Verilerin Aktarılması",
          paragraphs: [
            "Kişisel verileriniz; hizmetlerimizin sunulabilmesi için ihtiyaç duyulan ölçüde aşağıdaki alıcı gruplarına aktarılabilir:",
            "Ödeme kuruluşu (PayTR): Ödeme işlemlerinin gerçekleştirilmesi amacıyla gerekli kimlik ve adres bilgileri aktarılır.",
            "Fatura entegratörü (BirFatura): Yasal fatura (e-fatura / e-arşiv) düzenlenmesi ve Gelir İdaresi Başkanlığı sistemine iletilmesi amacıyla ad, soyad veya unvan, adres, e-posta, telefon ve vergi kimlik / T.C. kimlik numarası aktarılır.",
            "Kart ülkesinin belirlenmesi: Kartın ilk 6 hanesi, kendi sunucumuzdaki bir listeyle eşleştirilir; bu bilgi hiçbir üçüncü kişiye, banka listesi sağlayıcısına veya dış servise gönderilmez.",
            "Yapay zekâ sağlayıcısı (Anthropic PBC, ABD) — yurt dışına aktarım: Yapay zekâ destekli araçları kullandığınızda belge metniniz, sonucun üretilmesi amacıyla Anthropic'e aktarılır. Bu, KVKK md. 9 kapsamında yurt dışına aktarım niteliğindedir; yalnızca siz bir yapay zekâ aracını kullanmayı seçtiğinizde gerçekleşir. Yalnızca belge metni gönderilir, dosyanın kendisi gönderilmez ve veriler sağlayıcının model eğitiminde kullanılmaz (yalnızca güvenlik denetimi için en fazla 30 gün saklanabilir). Aktarıma ilişkin güvence mekanizmaları hakkında bilgi için info@pdfplatform.app adresine başvurabilirsiniz.",
            "Bulut altyapısı ve barındırma hizmet sağlayıcıları (Render, Cloudflare ve bulut depolama): Hizmetin çalıştırıldığı sunucu, veritabanı ve depolama altyapısını sunan şirketler; bunların bir kısmı Türkiye dışındadır ve yalnızca hizmeti çalıştırmak için gereken sınırlı erişime sahiptir.",
            "E-posta ve oturum açma hizmeti (Google): Doğrulama, güvenlik ve işlem e-postalarının iletilmesi için e-posta adresiniz; “Google ile giriş” seçeneğini kullanırsanız Google hesabınızdan e-posta adresiniz, adınız ve profil fotoğrafınız.",
            "Giriş doğrulaması (Cloudflare Turnstile): Giriş ve kayıt sırasında otomatik (bot) kullanımı ayırt etmek için IP adresiniz ve tarayıcı bilgileriniz.",
            "Analitik ve hata izleme sağlayıcıları (yalnızca onayınızla — Google Analytics, Sentry): Ürün iyileştirme ve hata giderme amacıyla kullanım ve tanı verileri.",
            "Yurt dışına aktarım özeti (KVKK md. 9): Anthropic (ABD) — belge metni, yalnızca yapay zekâ aracı kullanırsanız; Google (ABD) — e-posta adresi ve “Google ile giriş” bilgileri, onayınızla analitik; Render (sunucular Frankfurt, Almanya’da) ve Cloudflare — hizmetin barındırılması, çıktı dosyaları ve giriş doğrulaması; Sentry — yalnızca onayınızla hata tanı verileri. Aktarımlar yalnızca belirtilen amaçlarla ve gerekli olan en az veriyle yapılır; güvence mekanizmaları hakkında bilgi için info@pdfplatform.app adresine başvurabilirsiniz.",
            "Yasal zorunluluk: Mahkeme kararı veya yetkili kamu kurumu talebi halinde ilgili makamlarla paylaşılabilir.",
          ],
        },
        {
          title: "5. Kişisel Verilerin Saklanma Süresi",
          paragraphs: [
            "Hesap bilgileri: Hesabınız aktif olduğu süre boyunca ve hesap silme talebinin ardından en fazla 30 gün.",
            "Ödeme ve fatura kayıtları: 10 yıl (VUK md. 253 uyarınca 5 yıl, TTK md. 82 uyarınca 10 yıl; uzun olan süre uygulanır). T.C. kimlik numarası hesabınızla birlikte silinir; vergi numarası fatura kaydıyla birlikte (şifreli) aynı süre saklanır.",
            "Teknik günlükler (log): IP adresi ve tarayıcı bilgisi en fazla 90 gün; kimliksiz kayıt iskeleti 1 yıl; güvenlik ihlali şüphesi varsa ilgili soruşturma tamamlanana kadar.",
            "Yüklenen belgeler: Yüklediğiniz dosya işlem biter bitmez silinir; çıktı dosyası en fazla 24 saat tutulur ve otomatik olarak silinir (Belge Tarayıcı'daki «Hesabıma kaydet» taramaları ile «İmza İste» belgeleri bu kuralın istisnasıdır; siz silene veya hesabınız silinene kadar saklanır).",
          ],
        },
        {
          title: "6. KVKK Kapsamındaki Haklarınız",
          paragraphs: [
            "KVKK’nın 11. maddesi uyarınca aşağıdaki haklara sahipsiniz:",
            "a) Kişisel verilerinizin işlenip işlenmediğini öğrenme hakkı.",
            "b) Kişisel verileriniz işlenmişse buna ilişkin bilgi talep etme hakkı.",
            "c) Kişisel verilerinizin işlenme amacını ve bunların amacına uygun kullanılıp kullanılmadığını öğrenme hakkı.",
            "ç) Kişisel verilerinizin yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme hakkı.",
            "d) Kişisel verilerinizin eksik veya yanlış işlenmiş olması hâlinde bunların düzeltilmesini isteme ve bu kapsamda yapılan işlemin aktarıldığı üçüncü kişilere bildirilmesini isteme hakkı.",
            "e) KVKK ve ilgili diğer kanun hükümlerine uygun olarak işlenmiş olmasına rağmen, işlenmesini gerektiren sebeplerin ortadan kalkması hâlinde kişisel verilerinizin silinmesini veya yok edilmesini isteme ve bu kapsamda yapılan işlemin aktarıldığı üçüncü kişilere bildirilmesini isteme hakkı.",
            "f) İşlenen verilerinizin münhasıran otomatik sistemler vasıtasıyla analiz edilmesi suretiyle aleyhinize bir sonucun ortaya çıkmasına itiraz etme hakkı.",
            "g) Kişisel verilerinizin kanuna aykırı olarak işlenmesi sebebiyle zarara uğramanız hâlinde zararın giderilmesini talep etme hakkı.",
          ],
        },
        {
          title: "7. Başvuru Yolu",
          paragraphs: [
            "Yukarıda belirtilen haklarınızı kullanmak için info@pdfplatform.app adresine kimliğinizi doğrulayan bilgilerle birlikte yazılı başvuruda bulunabilirsiniz.",
            "Başvurunuzda; adınız, soyadınız, e-posta adresiniz, talebinizin konusu ve açıklaması yer almalıdır. Kimlik teyidi yapıldıktan sonra talebiniz KVKK’da öngörülen süreler içinde (en geç 30 gün) sonuçlandırılır.",
            "Başvurunuzun olumsuz sonuçlanması veya başvuruya hiç yanıt verilmemesi hâlinde Kişisel Verileri Koruma Kurumu’na (www.kvkk.gov.tr) şikâyette bulunma hakkınız saklıdır.",
          ],
        },
      ],
    },
    "on-bilgilendirme": {
      title: "Ön Bilgilendirme Formu",
      summary:
        "Mesafeli Sözleşmeler Yönetmeliği kapsamında, ödeme öncesinde tüketiciye sunulması zorunlu bilgilendirme formu.",
      effectiveDateLabel: "Yürürlük tarihi",
      effectiveDate: "9 Kasım 2026",
      sections: [
        {
          title: "1. Satıcı Bilgileri",
          paragraphs: [
            "Satıcı: Burak KAYA (şahıs işletmesi; PDF Platform / NB Global Studio markalarının işletmecisi)",
            "Adres: Toklu Mahallesi, Gürpınar Sk. No: 2 A İç Kapı No: 26, Ortahisar/Trabzon",
            "Vergi dairesi / numarası: Hızırbey Vergi Dairesi Müdürlüğü (Ortahisar/Trabzon) — 5300847203",
            "Telefon: 0541 784 9889",
            "E-posta: info@pdfplatform.app",
            "KEP adresi: burak.kaya.061@hs01.kep.tr",
            "Web sitesi: pdfplatform.app",
            "Hizmet: PDF Platform — bulut tabanlı PDF işleme hizmetleri",
          ],
        },
        {
          title: "2. Hizmetin Temel Özellikleri",
          paragraphs: [
            "PDF Platform; PDF birleştirme, bölme, sıkıştırma, dönüştürme, şifreleme ve diğer PDF işleme araçlarını içeren bulut tabanlı bir SaaS (Hizmet Olarak Yazılım) abonelik hizmetidir.",
            "Abonelik planlarına göre farklı işlem limitleri, dosya boyutu limitleri ve özellikler uygulanmaktadır. Detaylar için pdfplatform.app/pricing adresini ziyaret ediniz.",
          ],
        },
        {
          title: "3. Fiyat ve Ödeme",
          paragraphs: [
            "Fiyatlar, seçtiğiniz plana ve ödeme dönemine (aylık/yıllık) göre belirlenmektedir. Türkiye'de mukim kullanıcılar için %20 KDV dahil toplam tutar tahsil edilmektedir.",
            "Ödeme PayTR altyapısı üzerinden kredi kartı veya banka kartı ile gerçekleştirilmektedir.",
            "Abonelik süresi seçtiğiniz plana göre aylıktır veya yıllıktır. Abonelik kendiliğinden yenilenmez: dönem bitmeden size hatırlatma gönderilir ve yeni ödeme yalnızca yenilemeyi onaylarsanız alınır.",
            "Hizmet elektronik ortamda sunulur. Ödemenin onaylanmasının ardından abonelik hemen hesabınızda etkinleştirilir; teslimat veya kargo yoktur. KDV dahil toplam bedel, ödeme ekranında sipariş özetinde ayrıca gösterilir.",
            "Yasanın zorunlu kıldığı haller saklı kalmak üzere, abonelik süresi başladıktan sonra kalan süre için iade yapılmaz; ancak SATICI, yalnızca Plus, Pro ve İşletme abonelikleri için kendi ticari garantisi kapsamında ilk ödeme tarihinden itibaren 7 gün içinde yapılan iade taleplerini gerekçe aranmaksızın karşılar (tekrarlayan veya kötüye kullanıma dayalı taleplerde makul sınırlar saklıdır) (aşağıda «Ticari İade Garantisi»). Bu süre dışındaki iptallerde, ödenmiş dönem sonuna kadar hizmete erişim devam eder; hizmetin hatalı olması veya sunulamaması ile yasal zorunlu haller saklıdır.",
            "7 günlük iade garantisi Plus, Pro ve İşletme abonelik paketi ücretini kapsar (paketle aynı ödemede alınan ek koltuklar dahil). Paket bu 7 gün içinde iade edilir ve hesap Ücretsiz plana geçerse, paketten sonra ayrıca satın alınan ek koltukların ücreti de iade edilir. Bunun dışında sonradan alınan koltuk tek başına iade edilmez; alındığı sürenin sonuna kadar kullanılır. Ek yapay zekâ kredi paketi ödeme onaylanır onaylanmaz hesaba yüklenir; hizmetin ifasına onayınızla hemen başlandığı için kullanılmamış olsa da iade edilmez. Çift çekim ya da kredinin hesaba yüklenmemesi gibi bizden kaynaklanan hatalarda ücret iade edilir veya kredi yüklenir. " + REFUND_SCOPE.tr.excluded + " " + REFUND_SCOPE.tr.singleUse + " 7 Günlük Geçişte kupon ve indirim uygulanmaz; süre dolunca hesabınız otomatik olarak Ücretsiz plana döner.",
            "Pro ve İşletme paketlerinde, paket ödemesinden sonraki ilk 7 gün aylık yapay zekâ hakkının bir kısmı açıktır (Pro: 10, İşletme: 40); kalanı 8. gün açılır. Dilerseniz tamamını hemen açabilirsiniz; bu durumda o ödeme için 7 günlük iade garantisinden vazgeçmiş olursunuz.",
          ],
        },
        {
          title: "4. Cayma Hakkı İstisnası",
          paragraphs: [
            "Mesafeli Sözleşmeler Yönetmeliği Madde 15/1-h uyarınca; tüketicinin onayı ile ifasına başlanan bu hizmet için cayma hakkı uygulanmaz.",
            "Ödeme tamamlandığında ve hizmetin ifasına (abonelik aktivasyonu) başlanması halinde cayma hakkınızı kullanamayacaksınız. Bu durumu onaylıyorsanız ödemeye devam edebilirsiniz.",
            "Kanuni cayma hakkı uygulanmasa da SATICI, ticari garantisi kapsamında (yalnızca Plus, Pro ve İşletme abonelikleri için; Başlangıç paketi ve 7 Günlük Geçiş bu garantinin dışındadır ve hizmet başladığında cayma hakkı sona erer) ilk ödeme tarihinden itibaren 7 gün içinde iletilen iade taleplerini gerekçe aranmaksızın karşılar; iade, talebin ulaşmasından itibaren 3–5 iş günü içinde ödeme yöntemine yapılır.",
            "Teknik sorunlar veya hizmetin hiç kullanılamaması halinde destek ekibimizle iletişime geçebilirsiniz.",
          ],
        },
        {
          title: "5. Şikayet ve İtiraz",
          paragraphs: [
            "Şikayetleriniz için info@pdfplatform.app adresine e-posta gönderebilirsiniz.",
            "Tüketici olarak Tüketici Hakem Heyetlerine ve Tüketici Mahkemelerine başvurma hakkınız saklıdır.",
          ],
        },
      ],
    },
    "mesafeli-satis": {
      title: "Mesafeli Satış Sözleşmesi",
      summary:
        "6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği kapsamında düzenlenen sözleşme.",
      effectiveDateLabel: "Yürürlük tarihi",
      effectiveDate: "Her abonelik satın alımında geçerlidir",
      sections: [
        {
          title: "1. Taraflar",
          paragraphs: [
            "SATICI: Burak KAYA (NB Global Studio), Hızırbey Vergi Dairesi Müd. (Ortahisar/Trabzon), Vergi No: 5300847203, Adres: Toklu Mahallesi, Gürpınar Sk. No: 2 A İç Kapı No: 26, Ortahisar/Trabzon, Telefon: 0541 784 9889, E-posta: info@pdfplatform.app, KEP: burak.kaya.061@hs01.kep.tr, Web sitesi: pdfplatform.app",
            "ALICI: Ödeme adımında beyan edilen ad-soyad (veya unvan), fatura adresi, telefon ve e-posta bilgileriyle tanımlanan kullanıcıdır; vergi mükellefiyse vergi numarası ve vergi dairesi de bu bilgilere dahildir.",
            "İşbu sözleşmede ALICI ve SATICI ayrı ayrı “Taraf”, birlikte “Taraflar” olarak anılır. ALICI, ödeme adımında verdiği bilgilerin doğru ve güncel olduğunu, fatura bilgilerinin eksiksiz olduğunu kabul eder. Siparişi başka bir kişi adına veriyorsa, o kişinin bilgilerinin doğruluğundan ve kişisel verilerin korunması mevzuatı kapsamındaki yükümlülüklerden siparişi veren sorumludur.",
            "ALICI, ödeme adımında 18 yaşını doldurduğunu veya 18 yaşından küçükse bu satın alma için yasal temsilcisinin (anne/baba/vasi) onayının bulunduğunu beyan eder. Yasal temsilcinin onayı olmaksızın reşit olmayan bir kişi tarafından verilen siparişler, emredici mevzuat uyarınca geçerli olmayabilir.",
          ],
        },
        {
          title: "2. Sözleşmenin Konusu, Kapsamı ve Tanımlar",
          paragraphs: [
            "Bu sözleşmenin konusu; ALICI'nın pdfplatform.app adresinden elektronik ortamda sipariş verdiği, ödeme ekranında ve sipariş özetinde temel nitelikleri ile fiyatı belirtilen PDF Platform dijital hizmet aboneliğinin satışı ve sunulmasına ilişkin olarak 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve ilgili mevzuat uyarınca Tarafların hak ve yükümlülüklerini düzenlemektir. Hizmet içeriği ve özellikleri seçilen plana göre değişir.",
            "Bu sözleşmede geçen Hizmet, Dijital İçerik, Tüketici, Mesafeli Sözleşme kavramları; 27 Kasım 2014 tarihli ve 29188 sayılı Resmi Gazete'de yayımlanan Mesafeli Sözleşmeler Yönetmeliği'nin 4. maddesindeki anlamları taşır. ALICI'nın sipariş verirken niteliğine göre onay verdiği diğer belgeler (Ön Bilgilendirme Formu dahil) bu sözleşmenin ayrılmaz parçasıdır.",
            "Bu sözleşme ve Ön Bilgilendirme Formu yalnızca 6502 sayılı Kanun anlamında tüketici sıfatını taşıyan kişilerle yapılan satışlar için geçerlidir. Ticari veya mesleki amaçla yapılan alımlarda, ya da doğrudan veya dolaylı olarak yeniden satış amacı taşıdığı anlaşılan siparişlerde tüketici mevzuatı uygulanmaz; SATICI bu tür siparişleri iptal edip ödenen bedeli iade edebilir.",
          ],
        },
        {
          title: "3. Sipariş Bilgileri, Fiyat ve Ödeme",
          paragraphs: [
            "Hizmetin adı ve temel nitelikleri (plan), abonelik dönemi (aylık/yıllık), adedi, KDV dahil toplam bedeli, ödeme şekli ve sipariş tarihi; ödeme ekranında ve sipariş özetinde ALICI'ya gösterilir ve bu sözleşmenin ayrılmaz parçasıdır. Hizmet elektronik ortamda sunulduğundan teslimat ve kargo bedeli yoktur.",
            "Satış fiyatı KDV dahil olarak gösterilir. Türkiye'de mukim kullanıcılar için (bireysel veya kurumsal) %20 KDV uygulanır. Yurt dışında mukim olup ödemesini yurt dışında çıkarılmış bir kartla yapan kullanıcılara hizmet ihracatı istisnası uygulanabilir; kartın yurt içi olduğu ya da ülkesinin belirlenemediği hâllerde fatura KDV’li düzenlenir.",
            "Ödeme, PayTR altyapısı üzerinden kredi kartı veya banka kartı ile güvenli biçimde yapılır. Kart bilgileri SATICI tarafından saklanmaz. Siparişin ifası için bedelin ödenmiş olması şarttır.",
            "Web sitesinde ilan edilen fiyatlar, güncellenip değiştirilene kadar; süreli ilan edilenler ise belirtilen süre sonuna kadar geçerlidir. SATICI fiyatları ve plan içeriklerini ileriye dönük değiştirebilir; bu değişiklik, ödemesi tamamlanmış sipariş için seçilen dönem boyunca ALICI aleyhine uygulanmaz.",
            "Sistem veya internet kaynaklı teknik hatalar nedeniyle açıkça hatalı yansıyan fiyatlar (ör. sıfır veya aşırı düşük tutar) için SATICI siparişi iptal etme hakkını saklı tutar; bu durumda ALICI'ya ödediği bedel iade edilir.",
            "ALICI'nın kartının yetkisiz kişilerce kullanıldığının tespit edilmesi veya banka ya da finans kuruluşunun bedeli SATICI'ya ödememesi halinde SATICI'nın hizmeti sunma yükümlülüğü sona erer ve hizmete erişim kapatılabilir. Taksit sayısı, taksit tutarı, faiz ve temerrüt faizi konularında yasal muhatap kart sahibinin bankasıdır; SATICI'nın bu konularda sorumluluğu yoktur. ALICI, kartını ve kart şifrelerini korumakla yükümlüdür.",
          ],
        },
        {
          title: "4. Hizmetin Sunulması, Hesap Güvenliği ve Kesintiler",
          paragraphs: [
            "Abonelik, ödeme onayının ardından derhal aktive edilir ve ALICI'nın hesabında kullanıma açılır. Fiziksel teslimat yoktur; hizmetin ifası, aboneliğin hesapta aktif hale gelmesi ile gerçekleşir. SATICI, hizmeti seçilen plana uygun şekilde sunmakla yükümlüdür.",
            "ALICI, hesap bilgilerinin (şifre, doğrulama kodları, e-posta erişimi) gizliliğinden ve güvenliğinden sorumludur. Üçüncü kişilerin hesabı kullanması halinde ortaya çıkan zararlardan ALICI sorumludur; hesabında yetkisiz kullanım şüphesi olan ALICI bunu derhal SATICI'ya bildirmelidir.",
            "Hizmet; planlı bakım, güncelleme, altyapı sağlayıcılarının müdahalesi, yoğun trafik veya mücbir sebepler (doğal afet, siber saldırı, elektrik ve internet kesintisi, global servis kesintileri, erişim engelleri gibi) nedeniyle geçici olarak yavaşlayabilir veya kesilebilir. SATICI bu tür kesintilerin etkisini makul ölçüde azaltmaya çalışır; SATICI'nın kusuru bulunmayan bu hallerden doğan zararlardan sorumlu tutulamaz. Kesinti uzun sürerse ALICI destek ekibine başvurabilir; telafi (ör. ek süre veya iade) SATICI tarafından değerlendirilir.",
            "ALICI, hizmeti kullanabilmesi için gerekli cihaz, tarayıcı ve internet bağlantısını sağlamakla ve hizmetin altyapısına zarar vermemekle yükümlüdür. SATICI, mücbir sebep veya zorunlu hallerde hizmeti süresi içinde sunamayacak olursa bunu öğrendiği tarihten itibaren en geç 3 gün içinde ALICI'ya bildirir.",
          ],
        },
        {
          title: "5. Abonelik ve Yenileme",
          paragraphs: [
            "Abonelik süresi seçilen plana göre belirlenir (aylık/yıllık).",
            "Abonelik otomatik olarak yenilenmez. Dönem sona ermeden önce SATICI tarafından ALICI'ya hatırlatma gönderilir; yenileme için ALICI'nın onayının alınması ve yeni bir ödeme yapılması gerekmektedir. ALICI'nın onayı olmadan ücret tahsil edilmez.",
            "Abonelik süresi dolduğunda ücretli özellikler devre dışı kalır, ücretsiz plana geçiş otomatik olarak gerçekleşir.",
          ],
        },
        {
          title: "6. Cayma Hakkı",
          paragraphs: [
            "Mesafeli Sözleşmeler Yönetmeliği uyarınca tüketici, 14 gün içinde gerekçe göstermeden cayma hakkına sahiptir. Ancak bu hak; Yönetmeliğin 15. maddesindeki istisnalar kapsamında, elektronik ortamda anında ifa edilen hizmetler ile cayma süresi sona ermeden tüketicinin onayıyla ifasına başlanan hizmetler için kullanılamaz (15/1-ğ ve 15/1-h).",
            "ALICI, ödeme adımında; hizmetin ödeme anında derhal ifasına başlanmasını talep ettiğini, ifaya başlanması halinde kanuni cayma hakkını kaybedeceği konusunda önceden bilgilendirildiğini ve bu hakkından feragat ettiğini açıkça beyan etmiştir.",
            "Bununla birlikte SATICI, ticari garantisi kapsamında (yalnızca Plus, Pro ve İşletme abonelikleri için; Başlangıç paketi ve 7 Günlük Geçiş bu garantinin dışındadır ve hizmet başladığında cayma hakkı sona erer) ilk ödeme tarihinden itibaren 7 gün içinde iletilen iade taleplerini gerekçe aranmaksızın karşılar. 7 günlük süre dolduktan sonra, hizmetin hatalı olması veya sunulamaması ile yasal zorunlu haller saklı kalmak üzere, iade yapılmaz; abonelik iptal edilse dahi ödenmiş dönem sonuna kadar hizmete erişim sürer.",
            "7 günlük iade garantisi Plus, Pro ve İşletme abonelik paketi ücretini kapsar (paketle aynı ödemede alınan ek koltuklar dahil). Paket bu 7 gün içinde iade edilir ve hesap Ücretsiz plana geçerse, paketten sonra ayrıca satın alınan ek koltukların ücreti de iade edilir. Bunun dışında sonradan alınan koltuk tek başına iade edilmez; alındığı sürenin sonuna kadar kullanılır. Ek yapay zekâ kredi paketi ödeme onaylanır onaylanmaz hesaba yüklenir; hizmetin ifasına onayınızla hemen başlandığı için kullanılmamış olsa da iade edilmez. Çift çekim ya da kredinin hesaba yüklenmemesi gibi bizden kaynaklanan hatalarda ücret iade edilir veya kredi yüklenir. " + REFUND_SCOPE.tr.excluded + " " + REFUND_SCOPE.tr.singleUse + " 7 Günlük Geçişte kupon ve indirim uygulanmaz; süre dolunca hesabınız otomatik olarak Ücretsiz plana döner.",
            "Pro ve İşletme paketlerinde, paket ödemesinden sonraki ilk 7 gün aylık yapay zekâ hakkının bir kısmı açıktır (Pro: 10, İşletme: 40); kalanı 8. gün açılır. Dilerseniz tamamını hemen açabilirsiniz; bu durumda o ödeme için 7 günlük iade garantisinden vazgeçmiş olursunuz.",
            "Hizmetin tamamen kullanılamaması durumunda SATICI ile iletişime geçilmesi halinde değerlendirme yapılacaktır. ALICI'nın hizmeti kasten kötüye kullanması halinde iade yapılmayabilir.",
          ],
        },
        {
          title: "7. İade Prosedürü",
          paragraphs: [
            "İade gerektiren her durumda (ticari iade garantisi, hizmetin sunulamaması, siparişin iptali, hakem heyeti kararı vb.) iade, ödemenin yapıldığı yöntemle yapılır. İade talebi SATICI'ya ulaştıktan sonra bedel en geç 14 gün içinde ödeme kuruluşuna iade edilir; SATICI uygulamada genellikle 3–5 iş günü içinde iade işlemini başlatır.",
            "Kredi kartı ile yapılan ödemelerde iade, kartın bağlı olduğu bankaya yapılır; nakit olarak ödeme yapılmaz. Taksitli yapılan alışverişlerde banka, iadeyi alışverişteki taksit sayısıyla uyumlu olarak kart hesabına yansıtır. İadenin kart ekstresine yansıma zamanı ve hesap kesim tarihlerine bağlı görünümü bankanın işlemidir.",
            "Hizmet bir fiziksel mal içermediğinden ürün geri gönderimi ve iade faturası gönderimi gerekmez; vergi mevzuatı gereği fatura ve belgeler SATICI tarafından düzenlenir.",
          ],
        },
        {
          title: "8. Kişisel Verilerin Korunması",
          paragraphs: [
            "ALICI'ya ait kişisel veriler 6698 sayılı KVKK kapsamında işlenmektedir. Fatura bilgileri 10 yıl süreyle saklanmaktadır (VUK Madde 253 uyarınca 5 yıl, TTK Madde 82 uyarınca 10 yıl; uzun olan süre uygulanır).",
            "Alışveriş işlemleri kapsamında işlenen kişisel verilere ilişkin aydınlatma metni web sitesinde yer alır; ALICI dilediği zaman inceleyebilir. Ayrıntılı bilgi için Gizlilik Politikası ve KVKK Aydınlatma Metni'ni inceleyiniz.",
          ],
        },
        {
          title: "9. Uyuşmazlıkların Çözümü ve Yetkili Merci",
          paragraphs: [
            "ALICI, siparişe ilişkin şikâyetlerini info@pdfplatform.app adresine veya web sitesindeki iletişim kanallarına iletebilir.",
            "Bu sözleşmeden doğan uyuşmazlıklarda Türk hukuku uygulanır. ALICI'nın tüketici sıfatını taşıdığı hallerde, ALICI'nın yerleşim yerindeki veya tüketici işleminin yapıldığı yerdeki Tüketici Hakem Heyeti ya da Tüketici Mahkemesi görevli ve yetkilidir. Her yıl Ticaret Bakanlığı tarafından ilan edilen parasal sınırın altındaki uyuşmazlıklarda Tüketici Hakem Heyetine başvuru zorunludur; güncel sınır Resmi Gazete'de yayımlanan tebliğle belirlenir. Bu sınırın üzerindeki uyuşmazlıklarda, 6502 sayılı Kanun md. 73/A uyarınca Tüketici Mahkemesine başvurmadan önce arabulucuya başvurulması dava şartıdır.",
            "Tüketici işlemi niteliği taşımayan uyuşmazlıklarda, SATICI'nın bulunduğu yerdeki mahkemeler ve icra daireleri yetkilidir.",
          ],
        },
        {
          title: "10. Delil Sözleşmesi",
          paragraphs: [
            "ALICI, bu sözleşmeden doğabilecek uyuşmazlıklarda SATICI'nın ticari defter ve kayıtlarının, sunucularında tuttuğu elektronik kayıtların (sipariş, ödeme, onay ve erişim kayıtları dahil) ve bilgisayar kayıtlarının geçerli delil teşkil edeceğini kabul eder. Bu madde 6100 sayılı Hukuk Muhakemeleri Kanunu'nun 193. maddesi anlamında delil sözleşmesi niteliğindedir.",
            "Web sitesindeki hizmet açıklamaları, Ön Bilgilendirme Formu, fatura ve banka kayıtları geçerli delil ve bu sözleşmenin ayrılmaz ekleri kabul edilir.",
          ],
        },
        {
          title: "11. Onay ve Yürürlük",
          paragraphs: [
            "ALICI, hizmetin temel nitelikleri, fiyatı, ödeme şekli, cayma hakkı ve istisnaları dahil tüm ön bilgileri, Ön Bilgilendirme Formu'nu ve bu sözleşmeyi okuduğunu ve elektronik ortamda onayladığını kabul ve beyan eder.",
            "Ön Bilgilendirme Formu ve bu sözleşmenin herhangi biri onaylanmazsa sipariş tamamlanmaz ve SATICI herhangi bir taahhüt altına girmez.",
            "Bu sözleşme, ALICI tarafından ödeme adımında elektronik ortamda onaylandığı anda kurulur ve yürürlüğe girer. Sözleşme tarihi, onay anı olarak SATICI'nın kayıtlarına işlenir.",
          ],
        },
      ],
    },
    "iptal-iade": {
      title: "İptal ve İade Koşulları",
      summary:
        "Aboneliğin nasıl iptal edildiği, iadenin hangi durumlarda yapıldığı ve iadenin nasıl ödendiği. Bu sayfa, Mesafeli Satış Sözleşmesi ile Ön Bilgilendirme Formu'ndaki iade kurallarını tek yerde özetler.",
      effectiveDateLabel: "Yürürlük tarihi",
      effectiveDate: "18 Kasım 2026",
      sections: [
        {
          title: "1. Aboneliği iptal etme",
          paragraphs: [
            "Abonelik otomatik olarak yenilenmez. Dönem sona ermeden önce size hatırlatma gönderilir; yeni ödeme yalnızca yenilemeyi onayladıktan sonra alınır.",
            "Yenilemezseniz ücretli özellikler ödenmiş dönemin sonunda devre dışı kalır ve hesabınız otomatik olarak ücretsiz plana geçer. İptal için herhangi bir ücret alınmaz.",
          ],
        },
        {
          title: "2. Kanuni cayma hakkı",
          paragraphs: [
            "Mesafeli Sözleşmeler Yönetmeliği uyarınca tüketici normalde 14 gün içinde gerekçe göstermeden cayabilir. Bu hak; elektronik ortamda anında ifa edilen hizmetler ile cayma süresi dolmadan tüketicinin onayıyla ifasına başlanan hizmetler için uygulanmaz (md. 15/1-ğ ve 15/1-h).",
            "Ödeme adımında, hizmetin hemen başlamasını istediğinizi ve başladıktan sonra kanuni cayma hakkından feragat ettiğinizi onaylamanız istenir. Bu onay olmadan ödeme adımı tamamlanamaz.",
          ],
        },
        {
          title: "3. 7 günlük ticari iade garantisi",
          paragraphs: [
            "Kanuni kuraldan bağımsız olarak PDF Platform, yalnızca Plus, Pro ve İşletme abonelikleri için (Başlangıç paketi ve 7 Günlük Geçiş hariç) ilk ödeme tarihinden itibaren 7 gün içinde iletilen iade taleplerini gerekçe aranmaksızın karşılar. Tekrarlayan veya kötüye kullanıma dayalı taleplerde makul sınırlar uygulanır.",
            "7 günlük iade garantisi Plus, Pro ve İşletme abonelik paketi ücretini kapsar (paketle aynı ödemede alınan ek koltuklar dahil). Paket bu 7 gün içinde iade edilir ve hesap Ücretsiz plana geçerse, paketten sonra ayrıca satın alınan ek koltukların ücreti de iade edilir. Bunun dışında sonradan alınan koltuk tek başına iade edilmez; alındığı sürenin sonuna kadar kullanılır. Ek yapay zekâ kredi paketi ödeme onaylanır onaylanmaz hesaba yüklenir; hizmetin ifasına onayınızla hemen başlandığı için kullanılmamış olsa da iade edilmez. Çift çekim ya da kredinin hesaba yüklenmemesi gibi bizden kaynaklanan hatalarda ücret iade edilir veya kredi yüklenir. " + REFUND_SCOPE.tr.excluded + " " + REFUND_SCOPE.tr.singleUse + " 7 Günlük Geçişte kupon ve indirim uygulanmaz; süre dolunca hesabınız otomatik olarak Ücretsiz plana döner.",
            "Pro ve İşletme paketlerinde, paket ödemesinden sonraki ilk 7 gün aylık yapay zekâ hakkının bir kısmı açıktır (Pro: 10, İşletme: 40); kalanı 8. gün açılır. Dilerseniz tamamını hemen açabilirsiniz; bu durumda o ödeme için 7 günlük iade garantisinden vazgeçmiş olursunuz.",
            "7 günün ardından, hizmetin hatalı olması veya sunulamaması ile yasal zorunlu haller saklı kalmak üzere, iade yapılmaz. İptal etseniz de ödediğiniz dönemin sonuna kadar tüm özelliklere erişiminiz sürer.",
          ],
        },
        {
          title: "4. İade nasıl talep edilir?",
          paragraphs: [
            "Talebinizi hesabınızdan veya hesabınıza kayıtlı e-posta adresinden info@pdfplatform.app adresine iletebilirsiniz. Lütfen ödeme tarihini belirtin.",
          ],
        },
        {
          title: "5. İade nasıl ödenir?",
          paragraphs: [
            "İade, satın almada kullanılan ödeme yöntemine yapılır; nakit ödeme yapılmaz. Talebiniz ulaştıktan sonra tutar en geç 14 gün içinde ödeme kuruluşuna iade edilir; uygulamada iade işlemi genellikle 3–5 iş günü içinde başlatılır.",
            "Kartla yapılan ödemelerde iade, kartı veren bankaya yapılır. Taksitli alışverişlerde banka, iadeyi taksit sayısına uygun olarak yansıtır. İadenin ekstreye ne zaman yansıyacağı bankaya bağlıdır.",
            "Hizmet fiziksel mal içermediğinden geri gönderilecek bir ürün yoktur.",
          ],
        },
        {
          title: "6. Hizmet sorunları ve şikâyet",
          paragraphs: [
            "Hizmetin tamamen kullanılamaması halinde destek ekibimizle iletişime geçebilirsiniz; telafi (ek süre veya iade) duruma göre değerlendirilir. Hizmetin kasten kötüye kullanılması halinde iade yapılmayabilir.",
            "Şikâyetleriniz için info@pdfplatform.app adresine yazabilirsiniz. Tüketici olarak Tüketici Hakem Heyeti'ne ve Tüketici Mahkemesi'ne başvurma hakkınız saklıdır.",
          ],
        },
        {
          title: "7. Teslimat ve kargo koşulları",
          paragraphs: [
            "PDF Platform dijital bir hizmettir; fiziksel ürün gönderilmez. Bu nedenle kargo, adrese teslimat ya da teslimat bedeli yoktur.",
            "Ödemeniz onaylandığı anda satın aldığınız abonelik (veya ek yapay zekâ kredisi, CV Geçişi, ek koltuk) hesabınızda otomatik olarak etkinleştirilir; bu genellikle birkaç saniye içinde olur ve herhangi bir bekleme süresi yoktur.",
            "Ödemeniz alındığı hâlde hizmet hesabınızda etkinleşmediyse info@pdfplatform.app adresine yazın; en kısa sürede çözülür. Faturanız, alıcının e-fatura mükellefi olup olmadığına göre e-fatura veya e-arşiv fatura olarak düzenlenir ve yasal süre içinde iletilir (e-arşiv faturalar e-posta adresinize gönderilir).",
          ],
        },
      ],
    },
    "cerez-politikasi": {
      title: "Çerez Politikası",
      summary:
        "PDF Platform'un hangi çerezleri ve benzeri depolama öğelerini neden kullandığı ve bunları nasıl yönetebileceğiniz.",
      effectiveDateLabel: "Yürürlük tarihi",
      effectiveDate: "9 Kasım 2026",
      sections: [
        {
          title: "1. Çerez nedir?",
          paragraphs: [
            "Çerezler ve benzeri teknolojiler (ör. tarayıcınızın yerel depolaması), cihazınızda saklanan küçük veri parçalarıdır. Oturumunuzu açık tutar, tercihlerinizi hatırlar ve izin verirseniz hizmetin nasıl kullanıldığını ölçmemize yardımcı olur.",
          ],
        },
        {
          title: "2. Kategoriler ve onayınız",
          paragraphs: [
            "Zorunlu (her zaman aktif): giriş oturumunuzu, dil tercihinizi ve çerez tercihinizi saklar. Hizmet bunlar olmadan çalışamaz; bu yüzden onay gerektirmez.",
            "Ödeme işleme (her zaman aktif): abonelik ödemelerinin ödeme sağlayıcımız PayTR üzerinden güvenle işlenmesi için gereklidir.",
            "Analitik (Google Analytics 4): ürünü iyileştirmek için sayfa görüntüleme ve özellik kullanım verileri. Yalnızca kabul ederseniz çalışır.",
            "Hata izleme (Sentry): hataları daha hızlı çözmek için tanı raporları. Yalnızca kabul ederseniz çalışır.",
            "İsteğe bağlı her kategori için ayrı onayınız gerekir. Bunları reddetmeniz hizmeti kısıtlamaz.",
          ],
        },
        {
          title: "3. Kullanılan çerezler ve depolama öğeleri",
          paragraphs: [
            "| Çerez / Anahtar | Amaç | Yerleştiren | Saklama Süresi |",
            "| nbpdf-access-token | Kimlik doğrulama (JWT) | PDF Platform (birinci taraf) | Oturum |",
            "| nbpdf-refresh-token | Kalıcı oturum | PDF Platform (birinci taraf) | 7 gün (HttpOnly çerez) |",
            "| nbpdf-language | Dil tercihi | PDF Platform (birinci taraf) | Süresiz (localStorage) |",
            "| nbpdf-cookie-consent-v2 | Çerez onay tercihlerinizi kaydeder | PDF Platform (birinci taraf) | Süresiz (localStorage) |",
            "| nb_tool_ratings_v1 | Hangi araca puan verdiğinizi hatırlar (aynı soruyu tekrar sormamak için) | PDF Platform (birinci taraf) | Süresiz (localStorage) |",
            "| _ga, _ga_* | Google Analytics 4 — anonim kullanım istatistikleri | Google LLC | 13 ay |",
            "| sentry-* | Hata izleme ve tanı raporları (yalnızca onayınızla aktif) | Functional Software Inc. (Sentry) | Oturum |",
            "| Cloudflare Turnstile (cf_*, doğrulama verisi) | Giriş ve kayıtta otomatik (bot) kullanım doğrulaması; hesap güvenliği için zorunludur, reklam amacıyla kullanılmaz | Cloudflare, Inc. | Oturum / kısa süreli |",
          ],
        },
        {
          title: "4. Tercihinizi değiştirme veya geri alma",
          paragraphs: [
            "Tercihinizi istediğiniz zaman alt kısımdaki 'Çerez Ayarları'ndan 'Yalnızca Zorunlu' seçeneğini belirleyerek değiştirebilir veya geri alabilirsiniz. Tarayıcı ayarlarından çerezleri ve yerel depolamayı da silebilirsiniz; zorunlu öğeler bir sonraki girişinizde yeniden oluşturulur.",
          ],
        },
        {
          title: "5. Daha fazla bilgi",
          paragraphs: [
            "Kişisel verileri nasıl işlediğimiz için Gizlilik Politikası'na ve KVKK Aydınlatma Metni'ne bakabilirsiniz. Sorularınız için: info@pdfplatform.app",
          ],
        },
      ],
    },
    cookieNotice: cookieNoticeCopy.tr,
  },
};
