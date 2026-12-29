"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { inr } from "@/lib/format";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

/**
 * Payment card on the devotee portal. With Razorpay TEST keys configured on
 * the server it opens the real Razorpay checkout (test mode, no real money);
 * otherwise it runs a clearly-labelled UPI simulator so the flow is always
 * demoable. A successful payment produces a receipt page.
 */
export function PaySection({
  bookingId,
  amount,
  devoteeName,
}: {
  bookingId: string;
  amount: number;
  devoteeName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upiId, setUpiId] = useState("");
  // "sim" (no keys), "test" (rzp_test keys) or "live" (rzp_live keys) - the
  // note under the button says which one is actually running.
  const [mode, setMode] = useState<"sim" | "test" | "live">("sim");

  async function startRealOrSim(): Promise<{
    orderId: string;
    keyId: string | null;
    gateway: string;
    mode: "sim" | "test" | "live";
  } | null> {
    const res = await fetch("/api/payments/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Could not start the payment");
      return null;
    }
    const mode: "sim" | "test" | "live" = data.mode ?? "sim";
    setMode(mode);
    return {
      orderId: data.payment.gateway_order_id,
      keyId: data.keyId,
      gateway: data.payment.gateway,
      mode,
    };
  }

  async function confirm(payload: Record<string, unknown>) {
    const res = await fetch("/api/payments/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId, method: "upi", ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Payment failed");
      return false;
    }
    router.push(`/receipt/${bookingId}`);
    return true;
  }

  async function pay() {
    setBusy(true);
    setError(null);
    const order = await startRealOrSim();
    if (!order) {
      setBusy(false);
      return;
    }
    if (order.gateway === "razorpay" && order.keyId) {
      // Real Razorpay checkout (TEST mode keys => no real charge).
      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "https://checkout.razorpay.com/v1/checkout.js";
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("load"));
          document.body.appendChild(s);
        }).catch(() => setError("Could not load the Razorpay checkout"));
      }
      if (window.Razorpay) {
        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: amount * 100,
          currency: "INR",
          name: "Aaradhya Setu",
          description: `Puja booking ${bookingId}`,
          order_id: order.orderId,
          prefill: { name: devoteeName },
          theme: { color: "#e07b00" },
          handler: (resp: {
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            confirm({
              gatewayPaymentId: resp.razorpay_payment_id,
              signature: resp.razorpay_signature,
            });
          },
          modal: { ondismiss: () => setBusy(false) },
        });
        rzp.open();
        return;
      }
      setBusy(false);
      return;
    }
    // Simulator path: show the fake-but-honest UPI modal.
    setOpen(true);
    setBusy(false);
  }

  async function simPay() {
    setBusy(true);
    setError(null);
    const ok = await confirm({
      gatewayPaymentId: `pay_sim_${Date.now().toString(36)}`,
    });
    if (!ok) setBusy(false);
  }

  return (
    <div className="pay-section">
      <button className="btn btn-block" onClick={pay} disabled={busy}>
        {busy ? "Starting checkout..." : `Pay ${inr(amount)} with UPI`}
      </button>
      <p className="muted pay-note">
        {mode === "live"
          ? "Secured by Razorpay - UPI, cards and netbanking. You will get a receipt."
          : mode === "test"
            ? "Razorpay test mode - no real money is charged."
            : "Test checkout - no real money is charged."}
      </p>
      {error && <p className="login-error">{error}</p>}

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal sim-pay" onClick={(e) => e.stopPropagation()}>
            <div className="sim-pay-head">
              <span className="brand-mark">🪔</span>
              <div>
                <strong>Aaradhya Setu</strong>
                <div className="muted">Razorpay TEST simulator</div>
              </div>
            </div>
            <div className="sim-pay-amount">{inr(amount)}</div>
            <p className="muted">
              Simulated UPI collect request for booking{" "}
              <span className="mono">{bookingId}</span>. No real payment is
              made.
            </p>
            <label>
              Your UPI ID
              <input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@upi"
              />
            </label>
            <div className="request-actions">
              <button className="btn" onClick={simPay} disabled={busy}>
                {busy ? "Paying..." : `Pay ${inr(amount)}`}
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
