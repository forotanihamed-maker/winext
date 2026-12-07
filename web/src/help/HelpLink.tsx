import type { AnchorHTMLAttributes } from "react";
import { pushHelp, readHelp } from "./navigation";
import type { HelpSection } from "./navigation";

export function HelpLink({ section, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { section: HelpSection }) {
  const url = new URL(location.href);
  url.searchParams.set("help", section);
  return <a {...props} href={url.href} onClick={event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (readHelp() === section) return;
    event.currentTarget.focus({ preventScroll: true });
    pushHelp(url);
  }}>{children}</a>;
}
