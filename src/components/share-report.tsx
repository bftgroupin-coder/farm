"use client";

import { useState } from "react";

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
    </svg>
  );
}

/** The file name the report route sends, so the shared file keeps it. */
function fileName(res: Response, fallback: string) {
  const match = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "");
  return match?.[1] ?? fallback;
}

function save(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Shares the report file itself (WhatsApp, email, Drive…) through the
 * device's share sheet. The report link needs the owner's login, so sharing
 * the link would be no use to anyone else. Where the browser can't share
 * files, the file is downloaded instead and we say so.
 */
export function ShareReport({ href, title, className = "btn-secondary" }: { href: string; title: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function share() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error(String(res.status));
      const file = new File([await res.blob()], fileName(res, "report.pdf"), { type: "application/pdf" });
      const data = { files: [file], title };
      if (typeof navigator.canShare === "function" && navigator.canShare(data)) {
        try {
          await navigator.share(data);
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
      } else {
        save(file);
        setNote("This browser can't share files, so the report was downloaded. Attach it from your downloads.");
      }
    } catch {
      setNote("Couldn't share the report. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="relative inline-flex">
      <button type="button" onClick={share} disabled={busy} className={`${className} inline-flex items-center gap-2`}>
        <ShareIcon />
        {busy ? "Preparing…" : "Share"}
      </button>
      {note ? (
        <span role="status" className="absolute right-0 top-full z-10 mt-2 w-64 rounded-lg border border-line bg-surface p-3 text-xs shadow-sm">
          {note}
        </span>
      ) : null}
    </span>
  );
}
