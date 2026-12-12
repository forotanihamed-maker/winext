import { createHash } from "node:crypto";
import { AuthError } from "./auth-error.ts";

export type GatewayOrder = { id: string; amountRial: number };
type Verification = { paid: false } | { paid: true; reference: string | null };
export type PaymentGateway = {
  mode: "sandbox" | "live";
  merchantKey: string;
  open(order: GatewayOrder): Promise<string>;
  verify(order: GatewayOrder, authority: string): Promise<Verification>;
  checkoutUrl(authority: string): string;
};

const authorityFormat = /^[AS][A-Za-z0-9]{35}$/;
const unavailable = () => new AuthError(503, "payment_gateway_unavailable");
const mismatch = () => new AuthError(409, "payment_mismatch");
type GatewayData = {code?: unknown; authority?: unknown; ref_id?: unknown; amount?: unknown;
  order_id?: unknown; currency?: unknown; metadata?: {order_id?: unknown} | null};

// Only the application boot configuration selects a host or merchant. The transport
// parameter lets tests exercise the real protocol without contacting a payment service.
export function configuredGateway(env: NodeJS.ProcessEnv = process.env, transport: typeof fetch = fetch): PaymentGateway | null {
  const mode = env.WINEXT_PAYMENT_MODE;
  if (!mode || mode === "off") return null;
  if (mode !== "sandbox" && mode !== "live") throw new Error("Invalid WINEXT_PAYMENT_MODE");
  const merchant = env.ZARINPAL_MERCHANT_ID?.toLowerCase();
  if (!merchant || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(merchant)) {
    throw new Error("A valid ZARINPAL_MERCHANT_ID is required");
  }
  let base: URL;
  try { base = new URL(env.WINEXT_PAYMENT_CALLBACK_BASE ?? ""); }
  catch { throw new Error("Invalid WINEXT_PAYMENT_CALLBACK_BASE"); }
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash ||
      !base.pathname.endsWith("/billing/callback/")) throw new Error("Invalid WINEXT_PAYMENT_CALLBACK_BASE");
  const host = mode === "live" ? "https://payment.zarinpal.com" : "https://sandbox.zarinpal.com";
  const merchantKey = "zarinpal/" + mode + "/" + createHash("sha256").update(merchant).digest("hex");

  async function post(action: "request" | "verify", fields: Record<string, unknown>) {
    try {
      const response = await transport(host + "/pg/v4/payment/" + action + ".json", {
        method:"POST", headers:{"content-type":"application/json", accept:"application/json"},
        body:JSON.stringify({merchant_id:merchant, ...fields}), redirect:"error", signal:AbortSignal.timeout(4000),
      });
      if (response.status >= 500) throw unavailable();
      const body = await response.json() as {data?: GatewayData; errors?: {code?: number}};
      if (response.ok && typeof body.data?.code === "number") return body.data;
      if (typeof body.errors?.code === "number" && body.errors.code < 0) return {code:body.errors.code};
    } catch { throw unavailable(); }
    throw unavailable();
  }

  return {
    mode, merchantKey,
    checkoutUrl: authority => host + "/pg/StartPay/" + encodeURIComponent(authority),
    async open(order) {
      const data = await post("request", {amount:order.amountRial, currency:"IRR",
        description:"اشتراک WINEXT", callback_url:new URL(order.id, base).href, metadata:{order_id:order.id}});
      if (data.code !== 100 || typeof data.authority !== "string" || !authorityFormat.test(data.authority)) throw unavailable();
      return data.authority;
    },
    async verify(order, authority) {
      if (!authorityFormat.test(authority)) throw mismatch();
      const data = await post("verify", {amount:order.amountRial, authority});
      if (data.code === -51) return {paid:false};
      if (data.code === -50 || data.code === -54) throw mismatch();
      if (data.code !== 100 && data.code !== 101) throw unavailable();
      if ((data.amount != null && String(data.amount) !== String(order.amountRial)) ||
          (data.currency != null && data.currency !== "IRR") ||
          (data.authority != null && data.authority !== authority) ||
          (data.order_id != null && data.order_id !== order.id) ||
          (data.metadata?.order_id != null && data.metadata.order_id !== order.id)) throw mismatch();
      if (data.ref_id == null && data.code === 101) return {paid:true, reference:null};
      const ref = data.ref_id;
      if ((typeof ref !== "string" && !(typeof ref === "number" && Number.isSafeInteger(ref))) ||
          !/^[1-9]\d{0,39}$/.test(String(ref))) throw unavailable();
      return {paid:true, reference:String(ref)};
    },
  };
}
