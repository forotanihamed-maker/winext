import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AuthError } from "./auth-error.ts";
import { billingPlans, checkout, orderHistory, orderReceipt, verifyOrder } from "./billing.ts";
import type { Authenticate } from "./duel-http.ts";
import type { PaymentGateway } from "./payment-gateway.ts";
import { readBody } from "./read-body.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function handleBilling(req: IncomingMessage, res: ServerResponse, pool: Pool,
    authenticate: Authenticate, gateway: PaymentGateway | null, path: string) {
  const callback = /^\/billing\/callback\/([^/]+)$/.exec(path);
  const order = /^\/billing\/orders\/([^/]+)(\/verify)?$/.exec(path);
  const plans = path === "/billing/plans";
  const finance = path === "/admin/billing/orders";
  const history = finance || path === "/billing/orders";
  const id = (callback?.[1] ?? order?.[1] ?? "").toLowerCase();
  const query = new URLSearchParams(req.url?.split("?")[1]);
  const json = (status: number, value: unknown) => res.writeHead(status).end(JSON.stringify(value));
  const message = (status: number, value: string) =>
    res.writeHead(status, {"Content-Type":"text/plain; charset=utf-8", "Referrer-Policy":"no-referrer"}).end(value);
  try {
    if (!plans && !history && !callback && !order) throw new AuthError(404, "not_found");
    const methods = order ? (order[2] ? ["POST"] : ["GET","PUT"]) : ["GET"];
    if (!methods.includes(req.method ?? "")) {
      res.setHeader("Allow", methods.join(", "));
      throw new AuthError(405, "method_not_allowed");
    }
    if ((order || callback) && !uuid.test(id)) throw new AuthError(400, "invalid_id");
    if (plans) {
      json(200, {plans:await billingPlans(pool), checkoutAvailable:gateway !== null});
      return;
    }
    if (callback) {
      const authority = query.get("Authority"), status = query.get("Status");
      if (!authority || authority.length > 128 || query.getAll("Authority").length !== 1 ||
          query.getAll("Status").length !== 1 || (status !== "OK" && status !== "NOK")) {
        throw new AuthError(400, "invalid_payment_return");
      }
      // The public return is a prompt to check the PSP. Even NOK is not proof of failure.
      const receipt = await verifyOrder(pool, gateway, id, {returnedAuthority:authority});
      message(200, receipt.status === "paid" ? "پرداخت اشتراک ثبت شد. به وینکست برگردید و اهداف خود را تنظیم کنید." :
        "درگاه این پرداخت را تأیید نکرده است. می‌توانید به وینکست برگردید.");
      return;
    }
    const user = (await authenticate(req))?.toLowerCase();
    if (!user || !uuid.test(user)) throw new AuthError(401, "unauthenticated");
    if (history) json(200, await orderHistory(pool, user, finance, query.get("before")));
    else if (req.method === "PUT") {
      const {plan} = await readBody(req, ["plan"]);
      json(200, await checkout(pool, gateway, user, id, plan));
    } else if (req.method === "POST") {
      if (req.headers["transfer-encoding"] || Number(req.headers["content-length"]) > 0) await readBody(req, []);
      json(200, await verifyOrder(pool, gateway, id, {owner:user}));
    } else json(200, await orderReceipt(pool, id, user));
  } catch (error) {
    let status = 500, code = "internal_error";
    if (error instanceof AuthError) { status = error.status; code = error.message; }
    else if (error instanceof Error && "code" in error) {
      if (error.code === "23505") { status = 409; code = "payment_reference_conflict"; }
      if (error.code === "55P03" || error.code === "57014") { status = 503; code = "payment_retry"; }
    }
    if (status === 500 || code === "payment_reference_conflict" || code === "payment_mismatch") {
      console.error("Billing operation needs review", {code, method:req.method, orderId:uuid.test(id) ? id : undefined});
    }
    if (callback) message(status, status === 400 || status === 404 ? "اطلاعات بازگشت پرداخت معتبر نیست." :
      "نتیجهٔ پرداخت هنوز قطعی نشده است. همین پرداخت را از سابقهٔ خرید دوباره بررسی کنید.");
    else json(status, {error:code});
  }
}
