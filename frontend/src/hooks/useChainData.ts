"use client";

import { useQuery } from "@tanstack/react-query";
import { deviceClient, publicClient } from "@/lib/client";
import { fetchEventIndex } from "@/lib/events";
import { fetchPoolSnapshot } from "@/lib/snapshot";

/** Whole-pool state pinned to one block; refreshed every 15 s. */
export function usePoolSnapshot() {
  return useQuery({
    queryKey: ["pool-snapshot"],
    queryFn: fetchPoolSnapshot,
    refetchInterval: 15_000,
  });
}

/** Event index from the deploy block to head; cached and extended every 30 s. */
export function useEventIndex() {
  return useQuery({
    queryKey: ["event-index"],
    queryFn: async () => {
      const [money, device] = await Promise.all([publicClient.getBlockNumber(), deviceClient.getBlockNumber()]);
      return fetchEventIndex({ money: money - 2n, device: device > 2n ? device - 2n : device });
    },
    refetchInterval: 30_000,
    retry: 1,
  });
}
