import { useCallback, useEffect, useReducer, useRef } from "react";
import {
  useInitializeFiatPaymentMutation,
  useLazyGetPaymentStatusQuery,
  type FiatProvider,
  type InitializeFiatPaymentResult,
  type PaymentStatusResult,
} from "../store/api/paymentsApi";
import { getErrorMessage } from "../utils/errors";

/**
 * Fiat payment state machine. It never decides a payment succeeded on its own:
 * "success" is only reached when the backend reports a status it verified with
 * the provider (charge webhook / verify call).
 *
 *   idle -> initializing -> (redirecting | awaiting-transfer) -> verifying -> success
 *                                                                     ↘ failed / expired
 */
export type FiatPaymentStep =
  | "idle"
  | "initializing"
  | "redirecting" // sending the buyer to the provider's hosted page
  | "awaiting-transfer" // virtual account shown; waiting for the bank transfer
  | "verifying" // polling the backend for the verified result
  | "success"
  | "error";

export const PENDING_PAYMENT_KEY = "dezenfoods_pending_payment";
const POLL_MS = 4000;
const POLL_MAX_MS = 10 * 60 * 1000;
/** Consecutive failed status checks (network / 5xx / timeout) before giving up. */
const MAX_POLL_FAILURES = 5;

interface State {
  step: FiatPaymentStep;
  error: string | null;
  session: InitializeFiatPaymentResult | null;
}

type Action =
  | { type: "INIT" }
  | { type: "SESSION"; session: InitializeFiatPaymentResult; step: "redirecting" | "awaiting-transfer" }
  | { type: "VERIFYING" }
  | { type: "SUCCESS" }
  | { type: "ERROR"; error: string }
  | { type: "RESET" };

const initialState: State = { step: "idle", error: null, session: null };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "INIT":
      return { ...initialState, step: "initializing" };
    case "SESSION":
      return { step: action.step, error: null, session: action.session };
    case "VERIFYING":
      return { ...state, step: "verifying", error: null };
    case "SUCCESS":
      return { ...state, step: "success", error: null };
    case "ERROR":
      return { ...state, step: "error", error: action.error };
    case "RESET":
      return initialState;
  }
}

/** Only ever send the buyer to an http(s) page the backend handed us. */
export function isSafeCheckoutUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || (import.meta.env.DEV && u.protocol === "http:");
  } catch {
    return false;
  }
}

export function useFiatPayment() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [initialize] = useInitializeFiatPaymentMutation();
  const [fetchStatus] = useLazyGetPaymentStatusQuery();
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopped = useRef(false);
  const activePoll = useRef(0);

  useEffect(() => {
    stopped.current = false;
    return () => {
      stopped.current = true;
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);

  const reset = useCallback(() => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    activePoll.current++; // drop any poll still waiting on a response
    dispatch({ type: "RESET" });
  }, []);

  /** Poll the backend until it reports a final, provider-verified status. */
  const pollUntilSettled = useCallback(
    (
      reference: string,
      onSettled?: (r: PaymentStatusResult) => void,
      // The callback page wants the "confirming" screen; the bank-transfer screen
      // must stay on the account details while it waits, so it passes false.
      showVerifying = true,
      // How long to keep waiting. A bank transfer can legitimately take until
      // the one-time account expires, so that screen passes its expiry.
      maxWaitMs = POLL_MAX_MS,
    ) => {
      // Only one poll loop at a time: a second call (StrictMode remount, retry)
      // replaces the first instead of running alongside it.
      if (pollTimer.current) clearTimeout(pollTimer.current);
      const pollId = ++activePoll.current;
      const isCurrent = () => !stopped.current && activePoll.current === pollId;

      const startedAt = Date.now();
      let failures = 0;
      const tick = async () => {
        if (!isCurrent()) return;
        const res = await fetchStatus(reference, false);
        if (!isCurrent()) return;

        if (res.error) {
          const code = (res.error as { status?: unknown }).status;
          // The backend answers 404 both for an unknown reference and for a
          // payment that belongs to someone else (e.g. the session expired).
          // Retrying will never fix either, so stop instead of spinning.
          if (code === 404 || code === 401 || code === 403) {
            dispatch({
              type: "ERROR",
              error:
                code === 404
                  ? "We couldn't find this payment. If you've paid, check your order - it updates automatically once the money arrives."
                  : "Your session has expired. Log in again and open your order to see its payment status.",
            });
            return;
          }
          // Network blips / 5xx / timeouts: keep trying, but not silently forever.
          if (++failures >= MAX_POLL_FAILURES) {
            dispatch({
              type: "ERROR",
              error: "We can't reach the server to confirm your payment. If money left your account it will be applied to your order automatically - check your order in a few minutes.",
            });
            return;
          }
          pollTimer.current = setTimeout(tick, POLL_MS);
          return;
        }
        failures = 0;
        const data = res.data;
        if (data?.status === "success") {
          try { sessionStorage.removeItem(PENDING_PAYMENT_KEY); } catch { /* noop */ }
          dispatch({ type: "SUCCESS" });
          onSettled?.(data);
          return;
        }
        if (data?.status === "failed" || data?.status === "expired") {
          dispatch({
            type: "ERROR",
            error:
              data.status === "expired"
                ? "This payment expired before it was completed."
                : "The payment was not successful. You have not been charged.",
          });
          onSettled?.(data);
          return;
        }
        if (Date.now() - startedAt > maxWaitMs) {
          dispatch({
            type: "ERROR",
            error: "We haven't received confirmation yet. If money left your account it will be applied to your order automatically - check your order in a few minutes.",
          });
          return;
        }
        pollTimer.current = setTimeout(tick, POLL_MS);
      };
      if (showVerifying) dispatch({ type: "VERIFYING" });
      void tick();
    },
    [fetchStatus],
  );

  const startFiatPayment = useCallback(
    async (params: { orderId: string; provider: FiatProvider; email: string }) => {
      dispatch({ type: "INIT" });
      try {
        const returnUrl = `${window.location.origin}/payment/callback?orderId=${encodeURIComponent(params.orderId)}`;
        const session = await initialize({ ...params, returnUrl }).unwrap();

        try {
          sessionStorage.setItem(
            PENDING_PAYMENT_KEY,
            JSON.stringify({ reference: session.reference, orderId: params.orderId }),
          );
        } catch { /* storage blocked - the callback URL still carries the order id */ }

        if (session.virtualAccount?.accountNumber) {
          dispatch({ type: "SESSION", session, step: "awaiting-transfer" });
          // Wait until the account expires (plus a little grace for a late
          // transfer); the backend reports "expired" itself after that.
          const expiresAt = Date.parse(session.virtualAccount.expiresAt ?? "");
          const untilExpiry = Number.isFinite(expiresAt) ? expiresAt - Date.now() + 2 * 60 * 1000 : 0;
          pollUntilSettled(session.reference, undefined, false, Math.max(untilExpiry, POLL_MAX_MS));
          return;
        }
        if (!isSafeCheckoutUrl(session.checkoutUrl)) {
          dispatch({ type: "ERROR", error: "We couldn't open the payment page. Please try again." });
          return;
        }
        dispatch({ type: "SESSION", session, step: "redirecting" });
        window.location.assign(session.checkoutUrl);
      } catch (err) {
        dispatch({ type: "ERROR", error: getErrorMessage(err) || "Could not start payment. Please try again." });
      }
    },
    [initialize, pollUntilSettled],
  );

  return { state, startFiatPayment, pollUntilSettled, reset };
}
