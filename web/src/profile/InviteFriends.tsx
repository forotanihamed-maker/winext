import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { Icon } from "../components/Icon";
import { invitationUrl, sampleInviteCode } from "./sample";
import type { Language } from "./sample";

declare global {
  interface Window {
    WinextInvite?: { share: (url: string) => void; saveQr: (png: string) => void };
  }
}

function qrPng(text: string) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const size = qr.getModuleCount();
  const canvas = document.createElement("canvas");
  const scale = 12;
  canvas.width = canvas.height = (size + 8) * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0a1014";
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++)
      if (qr.isDark(row, col)) ctx.fillRect((col + 4) * scale, (row + 4) * scale, scale, scale);
  return canvas.toDataURL("image/png");
}

export function InviteFriends({ language, embedded }: { language: Language; embedded: boolean }) {
  const english = language === "en";
  const t = (fa: string, en: string) => english ? en : fa;
  const input = useRef<HTMLInputElement>(null);
  const [invitation, setInvitation] = useState<{ url: string; png: string } | null>(null);
  const [failure, setFailure] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    void sampleInviteCode().then(code => {
      // The bundled WebView origin is private to the APK. Its invitation must open the web app.
      const base = embedded ? new URL(import.meta.env.VITE_PUBLIC_APP_URL || "https://forotanihamed-maker.github.io/winext/") : new URL(location.href);
      const url = invitationUrl(code, base);
      if (active) setInvitation({ url, png: qrPng(url) });
    }).catch(() => { if (active) setFailure(true); });
    return () => { active = false; };
  }, [embedded]);

  async function copy() {
    if (!invitation) return;
    try {
      if (!navigator.clipboard?.writeText) throw Error();
      await navigator.clipboard.writeText(invitation.url);
    } catch {
      input.current?.focus(); input.current?.select();
      let copied = false;
      try { copied = document.execCommand("copy"); } catch { /* Leave the link selected for manual copy. */ }
      if (!copied) {
        setNotice(t("لینک انتخاب شد. آن را از منوی مرورگر کپی کنید.", "Link selected. Choose Copy in your browser.")); return;
      }
    }
    setNotice(t("لینک دعوت کپی شد.", "Invitation link copied."));
  }
  async function share() {
    if (!invitation) return;
    if (embedded && window.WinextInvite) { window.WinextInvite.share(invitation.url); return; }
    if (!navigator.share) { await copy(); return; }
    try { await navigator.share({ title: "WINEXT", url: invitation.url }); }
    catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) await copy(); }
  }

  if (!invitation) return <p role={failure ? "alert" : "status"}>{failure ?
    t("ساخت دعوت ممکن نشد. دسترسی به حافظهٔ دستگاه را بررسی کنید.", "Could not create an invitation. Check device storage.") :
    t("در حال ساخت دعوت…", "Preparing invitation…")}</p>;
  return <div className="person-invitation">
    <div className="invite-pair">
      <section className="person-panel invite-link-card"><h2><Icon name="link"/>{t("کپی لینک", "Invitation link")}</h2>
        <input ref={input} aria-label={t("لینک دعوت", "Invitation URL")} dir="ltr" readOnly value={invitation.url} onFocus={e => e.target.select()}/>
        <button className="person-action" onClick={() => void copy()}><Icon name="copy"/>{t("کپی لینک", "Copy link")}</button>
      </section>
      <section className="person-panel invite-qr-card"><h2><Icon name="qr"/>{t("کد QR", "QR code")}</h2>
        <img className="person-qr" src={invitation.png} alt={t("کد QR همین لینک دعوت", "QR code for this invitation URL")}/>
        <a className="person-action" download="WINEXT-invitation.png" href={invitation.png} onClick={event => {
          if (embedded && window.WinextInvite) { event.preventDefault(); window.WinextInvite.saveQr(invitation.png.split(",")[1]); }
        }}><Icon name="download"/>{t("دانلود QR", "Download QR")}</a>
      </section>
    </div>
    <section className="person-panel invite-share" aria-label={t("ارسال دعوت‌نامه", "Share invitation")}><p>{t("همچنین می‌توانید از طریق شبکه‌های اجتماعی دعوت‌نامه را ارسال کنید.", "You can also share your invitation on social media.")}</p>
      <div>
        {!embedded && <>
          <a target="_blank" rel="noopener noreferrer" aria-label="Telegram" href={"https://t.me/share/url?url=" + encodeURIComponent(invitation.url)}><Icon name="send"/></a>
          <a target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" href={"https://wa.me/?text=" + encodeURIComponent(invitation.url)}><Icon name="chat"/></a>
        </>}
        <button type="button" aria-label={t("اشتراک‌گذاری دعوت", "Share invitation")} onClick={() => void share()}><Icon name="share"/></button>
      </div>
    </section>
    {notice && <p role="status" className="person-status">{notice}</p>}
    <p className="person-note">{t("این دعوت برای تست است. پذیرش و امتیاز با حساب آنلاین ثبت می‌شود.", "This is a test invitation. Acceptance and rewards require an online account.")}</p>
    <footer className="invite-motto">{t("با هم قوی‌تر می‌شیم…", "We grow stronger together…")}</footer>
  </div>;
}
