// 보통 웹사이트에서는 바로 내려받고, 미리보기 창 안에서는 창이 제공하는 저장 기능을 쓴다.
type Host = { claude?: { use?: (name: string) => Promise<{ save: (f: { filename: string; data: Blob }) => Promise<unknown> } | null> } };

export async function saveFile(filename: string, data: Blob): Promise<"saved" | "declined" | "unavailable"> {
  const host = (window as unknown as Host).claude;
  if (host?.use) {
    const downloads = await host.use("downloads").catch(() => null);
    if (!downloads) return "unavailable";
    try {
      await downloads.save({ filename, data });
      return "saved";
    } catch (e) {
      return (e as { code?: string })?.code === "declined" ? "declined" : "unavailable";
    }
  }
  const url = URL.createObjectURL(data), a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "saved";
}
