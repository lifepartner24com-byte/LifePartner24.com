"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/format";
import { TurnstileField } from "./TurnstileField";
import { BusyButtonContent } from "./UiPrimitives";

export function ContactFormClient() {
  const previewMode =
    process.env.NEXT_PUBLIC_LP_TEMP_DEPLOYMENT_MODE === "true";
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("Matrimony registration enquiry");
  const [message, setMessage] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (previewMode) {
      setError("Submitting enquiries is disabled in this temporary public preview.");
      return;
    }
    setError(null);
    if (!consentAccepted) {
      setError("Please confirm that we may contact you regarding this message.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ id: string }>("/api/forms/contact", {
        method: "POST",
        body: {
          name,
          phone,
          email,
          topic,
          message,
          consentAccepted: true,
          turnstileToken,
          website,
        },
      });
      router.push(`/thank-you?type=contact&ref=${encodeURIComponent(res.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="lp-card space-y-4 p-6 sm:p-8"
      noValidate={false}
    >
      <h2>Send a Message</h2>
      {previewMode ? (
        <div className="lp-alert-error" role="status">
          Enquiry submission is unavailable while this website preview is active.
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="lp-alert-error"
        >
          {error}
        </div>
      ) : null}

      {/* Honeypot field invisible to human visitors */}
      <div className="hidden" aria-hidden="true">
        <label>
          Leave empty
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="lp-label">
          Full Name *
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="lp-input"
          />
        </label>

        <label className="lp-label">
          Mobile Number (India) *
          <input
            type="tel"
            required
            autoComplete="tel"
            inputMode="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="lp-input"
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="lp-label">
          Email (optional)
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="lp-input"
          />
        </label>

        <label className="lp-label">
          Topic *
          <select
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="lp-input"
          >
            <option value="Matrimony registration enquiry">Matrimony registration enquiry</option>
            <option value="Registration desk callback help">Registration desk callback help</option>
            <option value="Event Management">Event Management</option>
            <option value="Privacy or data request">Privacy or data request</option>
            <option value="Other question">Other question</option>
          </select>
        </label>
      </div>

      <label className="lp-label">
        Message *
        <textarea
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="lp-input"
          placeholder="How can our Hyderabad desk help you?"
        />
      </label>

      <label className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
        <input
          type="checkbox"
          required
          checked={consentAccepted}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded"
        />
        <span>
          I consent to Lifepartner24 contacting me by phone or email regarding this message in
          accordance with the draft Privacy Notice.
        </span>
      </label>

      <TurnstileField value={turnstileToken} onChange={setTurnstileToken} />

      <button
        type="submit"
        disabled={busy || previewMode}
        className="lp-btn lp-btn-primary w-full sm:w-auto"
      >
        <BusyButtonContent busy={busy} idleLabel="Send Message" busyLabel="Sending..." />
      </button>
    </form>
  );
}

export function EventEnquiryFormClient() {
  const previewMode =
    process.env.NEXT_PUBLIC_LP_TEMP_DEPLOYMENT_MODE === "true";
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [eventType, setEventType] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [city, setCity] = useState("Hyderabad");
  const [message, setMessage] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (previewMode) {
      setError("Submitting event enquiries is disabled in this temporary public preview.");
      return;
    }
    if (!consentAccepted) {
      setError("Please confirm that we may contact you regarding this event enquiry.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ id: string }>("/api/forms/event-enquiry", {
        method: "POST",
        body: {
          name,
          phone,
          email,
          eventType,
          eventDate,
          city,
          message,
          consentAccepted: true,
          turnstileToken,
          website,
        },
      });
      router.push(`/thank-you?type=event&ref=${encodeURIComponent(res.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit enquiry.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="lp-card space-y-4 p-6 sm:p-8"
    >
      <h2>Request an Event Management Callback</h2>
      {previewMode ? (
        <div className="lp-alert-error" role="status">
          Event enquiry submission is unavailable while this website preview is active.
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="lp-alert-error"
        >
          {error}
        </div>
      ) : null}

      <div className="hidden" aria-hidden="true">
        <label>
          Leave empty
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="lp-label">
          Your Name *
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="lp-input"
          />
        </label>

        <label className="lp-label">
          Mobile Number (India) *
          <input
            type="tel"
            required
            autoComplete="tel"
            inputMode="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="lp-input"
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="lp-label">
          Event Type *
          <input
            type="text"
            required
            minLength={2}
            maxLength={120}
            placeholder="e.g., Engagement, Wedding reception, Family function"
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className="lp-input"
          />
        </label>

        <label className="lp-label">
          Approximate Date
          <input
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="lp-input"
          />
        </label>

        <label className="lp-label">
          City
          <input
            type="text"
            maxLength={100}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="lp-input"
          />
        </label>
      </div>

      <label className="lp-label">
        Email (optional)
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="lp-input"
        />
      </label>

      <label className="lp-label">
        Requirements & Venue / Guest Notes *
        <textarea
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="lp-input"
          placeholder="Tell us the approximate guest count, preferred dates, and arrangements needed."
        />
      </label>

      <label className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
        <input
          type="checkbox"
          required
          checked={consentAccepted}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded"
        />
        <span>
          I consent to Lifepartner24 contacting me about this Event Management enquiry. No online
          payment is ever collected through this site.
        </span>
      </label>

      <TurnstileField value={turnstileToken} onChange={setTurnstileToken} />

      <button
        type="submit"
        disabled={busy || previewMode}
        className="lp-btn lp-btn-primary w-full sm:w-auto"
      >
        <BusyButtonContent busy={busy} idleLabel="Submit Enquiry" busyLabel="Submitting..." />
      </button>
    </form>
  );
}
