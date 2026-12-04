"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/format";
import { TurnstileField } from "./TurnstileField";
import { BusyButtonContent } from "./UiPrimitives";

export function ContactFormClient() {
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
    setError(null);
    if (!consentAccepted) {
      setError("Please confirm that we may contact you regarding this message.");
      return;
    }
    if (!turnstileToken) {
      setError("Please complete the verification check.");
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
      className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8"
      noValidate={false}
    >
      <h2 className="font-display text-2xl font-semibold">Send a Message</h2>
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-danger)]/40 bg-red-500/10 p-3 text-sm text-[var(--status-danger)]"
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
        <label className="block text-sm font-medium">
          Full Name *
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-medium">
          Mobile Number (India) *
          <input
            type="tel"
            required
            autoComplete="tel"
            inputMode="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Email (optional)
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-medium">
          Topic *
          <select
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          >
            <option value="Matrimony registration enquiry">Matrimony registration enquiry</option>
            <option value="Registration desk callback help">Registration desk callback help</option>
            <option value="Event Management">Event Management</option>
            <option value="Privacy or data request">Privacy or data request</option>
            <option value="Other question">Other question</option>
          </select>
        </label>
      </div>

      <label className="block text-sm font-medium">
        Message *
        <textarea
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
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
        disabled={busy}
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50 sm:w-auto"
      >
        <BusyButtonContent busy={busy} idleLabel="Send Message" busyLabel="Sending..." />
      </button>
    </form>
  );
}

export function EventEnquiryFormClient() {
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
    if (!consentAccepted) {
      setError("Please confirm that we may contact you regarding this event enquiry.");
      return;
    }
    if (!turnstileToken) {
      setError("Please complete the verification check.");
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
      className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8"
    >
      <h2 className="font-display text-2xl font-semibold">Request an Event Management Callback</h2>
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-danger)]/40 bg-red-500/10 p-3 text-sm text-[var(--status-danger)]"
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
        <label className="block text-sm font-medium">
          Your Name *
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-medium">
          Mobile Number (India) *
          <input
            type="tel"
            required
            autoComplete="tel"
            inputMode="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm font-medium">
          Event Type *
          <input
            type="text"
            required
            minLength={2}
            maxLength={120}
            placeholder="e.g., Engagement, Wedding reception, Family function"
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-medium">
          Approximate Date
          <input
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-medium">
          City
          <input
            type="text"
            maxLength={100}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
          />
        </label>
      </div>

      <label className="block text-sm font-medium">
        Email (optional)
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
        />
      </label>

      <label className="block text-sm font-medium">
        Requirements & Venue / Guest Notes *
        <textarea
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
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
        disabled={busy}
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50 sm:w-auto"
      >
        <BusyButtonContent busy={busy} idleLabel="Submit Enquiry" busyLabel="Submitting..." />
      </button>
    </form>
  );
}
