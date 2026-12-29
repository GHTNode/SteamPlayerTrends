import { LocalStorage } from "@raycast/api";
import { type History, historyKey } from "./steam";

// Adds the recorder's readings to the saved ones, except those within 5 minutes of one this computer saved itself.
export function mergeReadings(own: History, cloud: History): History {
  const missing = cloud.filter(([time]) => !own.some(([t]) => Math.abs(t - time) < 5 * 60_000));
  return [...own, ...missing].sort((a, b) => a[0] - b[0]);
}

// Tells the user's own Cloudflare recorder (.github/recorder) which games to follow and saves the readings it has.
export async function syncCloudRecorder(url: string, ids: number[]) {
  // The newest reading received so far, kept per address so a new recorder starts from the beginning.
  const saved = JSON.parse((await LocalStorage.getItem<string>("cloud-synced")) ?? "{}");
  let since: number = saved.url === url ? saved.since : 0;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, since }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`The recorder answered with error ${res.status}. Check its address and password`);
  const { readings, error } = (await res.json()) as { readings: Record<string, History>; error?: string };
  for (const [id, cloud] of Object.entries(readings)) {
    const key = historyKey(Number(id));
    const own: History = JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]");
    await LocalStorage.setItem(key, JSON.stringify(mergeReadings(own, cloud)));
    since = Math.max(since, ...cloud.map(([time]) => time));
  }
  await LocalStorage.setItem("cloud-synced", JSON.stringify({ url, since }));
  if (error) throw new Error(`The recorder couldn't save every game: ${error}`);
}
