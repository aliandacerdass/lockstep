"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BaseError, type Hash } from "viem";
import { publicClient } from "@/lib/client";

export type TxState =
  | { status: "idle" }
  | { status: "signing"; label: string }
  | { status: "pending"; label: string; hash: Hash }
  | { status: "success"; label: string; hash: Hash }
  | { status: "error"; label: string; message: string; hash?: Hash };

/** Short, readable error text from a viem/wallet error. */
export function errorText(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => (x as { name?: string }).name === "UserRejectedRequestError")) return "You rejected the request in your wallet.";
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : String(e);
}

/**
 * Runs one wallet transaction: sign → wait for the receipt on Fuji → refresh all chain queries.
 * `send` returns the tx hash (from wagmi's writeContract).
 */
export function useTx() {
  const [state, setState] = useState<TxState>({ status: "idle" });
  const queryClient = useQueryClient();

  async function run(label: string, send: () => Promise<Hash>): Promise<boolean> {
    let hash: Hash | undefined;
    try {
      setState({ status: "signing", label });
      hash = await send();
      setState({ status: "pending", label, hash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
      if (receipt.status !== "success") throw new Error("The transaction reverted on chain.");
      setState({ status: "success", label, hash });
      await queryClient.invalidateQueries();
      return true;
    } catch (e) {
      setState({ status: "error", label, message: errorText(e), hash });
      return false;
    }
  }

  return { state, run, busy: state.status === "signing" || state.status === "pending", reset: () => setState({ status: "idle" }) };
}
