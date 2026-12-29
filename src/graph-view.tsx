import { Action, ActionPanel, environment, Icon, List, LocalStorage } from "@raycast/api";
import { useFetch, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { playerGraph, Range } from "./player-graph";
import { communityIconUrl, History, playersUrl, PlayersResponse, savedHistory, steamDbUrl, StoreItem } from "./steam";

type Game = { game: StoreItem; history: History; icon?: string };

async function loadPinnedGames(): Promise<Game[]> {
  const pins: StoreItem[] = JSON.parse((await LocalStorage.getItem<string>("pinned-games")) ?? "[]");
  return Promise.all(
    pins.map(async (game) => ({
      game,
      history: (await savedHistory(game.id)) ?? [],
      icon: await communityIconUrl(game.id).catch(() => undefined),
    })),
  );
}

function GraphItem({ game, history, icon, range, onToggle }: Game & { range: Range; onToggle: () => void }) {
  // Same request and options as the search list's rows.
  const { data, isLoading } = useFetch<PlayersResponse>(playersUrl(game.id), {
    onError: () => {},
    keepPreviousData: true,
  });
  const { markdown } = playerGraph(history, data?.response?.player_count, {
    range,
    appearance: environment.appearance,
    isLoading,
  });
  return (
    <List.Item
      id={String(game.id)}
      title={game.name}
      icon={icon ? { source: icon, fallback: game.tiny_image } : game.tiny_image}
      detail={<List.Item.Detail markdown={markdown} />}
      actions={
        <ActionPanel>
          <Action
            title={range === "48h" ? "Show Last 7 Days" : "Show Last 48 Hours"}
            icon={Icon.LineChart}
            onAction={onToggle}
          />
          <Action.OpenInBrowser title="Open in SteamDB" url={steamDbUrl(game.id)} />
        </ActionPanel>
      }
    />
  );
}

// The pinned games on the left, the selected one's player graph on the right. `appid` is the game to start on.
export function PlayerGraphs({ appid }: { appid: number }) {
  const { data: games, isLoading, revalidate } = usePromise(loadPinnedGames);
  const [range, setRange] = useState<Range>("48h");
  // Only for the first selection: cleared once made, so later renders can't pull the selection back to it.
  const [startOn, setStartOn] = useState<string | undefined>(String(appid));
  // Reloads the readings, and the live counts with them, every minute.
  useEffect(() => {
    const timer = setInterval(revalidate, 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!!games?.length}
      selectedItemId={games ? startOn : undefined}
      onSelectionChange={(id) => id === startOn && setStartOn(undefined)}
      searchBarPlaceholder="Filter pinned games..."
    >
      <List.EmptyView
        title={isLoading ? "Loading your pinned games" : "No pinned games"}
        description={isLoading ? undefined : "Pin one from the actions menu in Steam Player Trends"}
      />
      {games?.map((item) => (
        <GraphItem
          key={item.game.id}
          {...item}
          range={range}
          onToggle={() => setRange(range === "48h" ? "7d" : "48h")}
        />
      ))}
    </List>
  );
}
