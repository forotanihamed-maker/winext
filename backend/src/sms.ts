export type SendCode = (phone: string, code: string) => Promise<void>;

export function kavenegarSender(apiKey?: string, template?: string): SendCode | undefined {
  if (!apiKey || !template) return undefined;
  return async (phone, code) => {
    const response = await fetch(
      `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/verify/lookup.json`,
      { method: "POST", redirect: "error", signal: AbortSignal.timeout(7000),
        body: new URLSearchParams({ receptor: "0" + phone.slice(3), token: code, template }) },
    );
    if (!response.ok || (await response.json()).return?.status !== 200) {
      throw new Error("SMS delivery failed");
    }
  };
}
