import { environment, getPreferenceValues, LaunchType, LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { syncCloudRecorder } from "./cloud-recorder";
import { deleteOldReadings, fetchCount, recordCount } from "./steam";

// Runs in the background on the manifest interval: saves the current count of every pinned and recent game.
export default async function RecordCounts() {
  const lists = await Promise.all(
    ["pinned-games", "recent-games"].map(async (key) => JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]")),
  );
  const ids = new Set<number>(lists.flat().map((g: { id: number }) => g.id));
  await deleteOldReadings();
  // allSettled: one game failing (offline, no stats) must not stop the others.
  const results = await Promise.allSettled(
    [...ids].map(async (id) => {
      const count = await fetchCount(id);
      if (count !== undefined) await recordCount(id, count);
    }),
  );
  const failed = results.filter((r) => r.status === "rejected");
  // Only when run by hand: an offline computer would otherwise raise this every 10 minutes.
  if (failed.length && environment.launchType === LaunchType.UserInitiated)
    await showFailureToast(failed[0].reason, { title: `Couldn't save ${failed.length} of ${ids.size} games` });
  const { cloudRecorder } = getPreferenceValues<Preferences.RecordCounts>();
  if (!cloudRecorder) return;
  try {
    await syncCloudRecorder(cloudRecorder, [...ids]);
  } catch (error) {
    if (environment.launchType === LaunchType.UserInitiated)
      await showFailureToast(error, { title: "Cloud recorder problem" });
  }
}
