"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { offerCalf, sellCalf } from "@/app/actions/cows";
import { PAYMENT_STATES } from "@/lib/types";

/**
 * Sell a born calf: to the seller who sold us the mother, or to another buyer
 * if they said no. "Mark offered" records that the seller has been asked.
 */
export function CalfSaleForm({
  cowId,
  cowName,
  seller,
  agreedPrice,
  canOffer,
}: {
  cowId: string;
  cowName: string;
  /** The seller with first claim on the calf; null when anyone can buy it. */
  seller: string | null;
  agreedPrice?: number;
  canOffer: boolean;
}) {
  const [sold, sellAction, selling] = useActionState(sellCalf, {});
  const [offered, offerAction, offering] = useActionState(offerCalf, {});
  const [toOther, setToOther] = useState(!seller);
  const [otherName, setOtherName] = useState("");
  const buyerName = toOther ? otherName.trim() || "buyer" : seller!;
  const error = sold.error ?? offered.error;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const offer = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "offer";
    // Offering only needs the cow; don't let an empty price block it.
    if (!offer && !e.currentTarget.reportValidity()) return;
    startTransition(() => (offer ? offerAction(fd) : sellAction(fd)));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 border-t border-line-soft pt-1">
      <input type="hidden" name="cowId" value={cowId} />
      <input type="hidden" name="buyer" value={toOther ? "other" : "seller"} />
      <span id="calf-buyer-label" className="pt-3 text-[13px] font-semibold">
        Sell {cowName}&rsquo;s calf to
      </span>

      {seller ? (
        <div role="radiogroup" aria-labelledby="calf-buyer-label" className="flex flex-wrap gap-2">
          <BuyerChoice checked={!toOther} onPick={() => setToOther(false)} title={seller} sub={`Sold us ${cowName}`} />
          <BuyerChoice checked={toOther} onPick={() => setToOther(true)} title="Another buyer" sub="Seller said no" />
        </div>
      ) : null}

      {toOther ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="calf-other" className="label">
            Buyer name
          </label>
          <input id="calf-other" name="buyerName" required maxLength={80} placeholder="Name of buyer" value={otherName} onChange={(e) => setOtherName(e.target.value)} className="input" />
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2.5">
        <div className="flex flex-[1_1_140px] flex-col gap-1.5">
          <label htmlFor="calf-price" className="label">
            Calf price (₹)
          </label>
          <input id="calf-price" name="calfPrice" type="number" required min={1} placeholder="e.g. 12000" defaultValue={agreedPrice ?? ""} className="input" />
        </div>
        <div className="flex flex-[1_1_140px] flex-col gap-1.5">
          <label htmlFor="calf-pay" className="label">
            Payment
          </label>
          <select id="calf-pay" name="payment" defaultValue="Received" className="input">
            {PAYMENT_STATES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>

      <p aria-live="polite" className="text-[13px] empty:hidden">
        {error ? <span className="font-semibold text-bad-fg">{error}</span> : null}
      </p>

      <div className="flex flex-wrap gap-2.5">
        <button type="submit" name="intent" value="sell" disabled={selling || offering} className="btn-primary flex-[2_1_180px]">
          {selling ? "Saving…" : `Sell calf to ${buyerName}`}
        </button>
        {canOffer ? (
          <button type="submit" name="intent" value="offer" disabled={selling || offering} className="btn-secondary flex-[1_1_140px]">
            {offering ? "Saving…" : "Mark offered"}
          </button>
        ) : null}
      </div>
      <span className="text-xs text-muted">The sale is added to Profit &amp; Loss as calf sale income.</span>
    </form>
  );
}

function BuyerChoice({ checked, onPick, title, sub }: { checked: boolean; onPick: () => void; title: string; sub: string }) {
  return (
    <label className="flex min-h-14 flex-[1_1_150px] cursor-pointer flex-col items-start justify-center gap-0.5 rounded-[10px] border border-field bg-surface px-3 py-2 text-sm has-checked:border-2 has-checked:border-brand has-checked:bg-[#eef6ec] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
      <input type="radio" name="buyerChoice" checked={checked} onChange={onPick} className="sr-only" />
      <span className="font-semibold">{title}</span>
      <span className="text-xs text-muted">{sub}</span>
    </label>
  );
}
