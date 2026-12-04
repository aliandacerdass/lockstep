"use client";

import { useSyncExternalStore } from "react";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { moneyChain } from "@/config/chain";
import { errorText } from "@/hooks/useTx";
import { shortHex } from "@/lib/format";

/** True after hydration; wallet state only exists in the browser. */
export function useMounted() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function useWallet() {
  const conn = useConnection();
  const mounted = useMounted();
  const isConnected = mounted && conn.isConnected && !!conn.address;
  return {
    mounted,
    address: isConnected ? conn.address : undefined,
    isConnected,
    wrongNetwork: isConnected && conn.chainId !== moneyChain.id,
  };
}

export function ConnectButton() {
  const { mounted, address, isConnected } = useWallet();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();

  if (!mounted) return <span className="skeleton inline-block h-9 w-32" />;

  if (isConnected && address) {
    return (
      <button
        type="button"
        onClick={() => disconnect.mutate()}
        title="Disconnect"
        className="inline-flex h-9 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 font-mono text-[13px] text-ink transition-colors hover:bg-sunken"
      >
        <span className="size-1.5 rounded-full bg-accent" aria-hidden />
        {shortHex(address)}
      </button>
    );
  }

  const injectedConnector = connectors[0];
  const hasProvider = typeof window !== "undefined" && "ethereum" in window;
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        disabled={!injectedConnector || connect.isPending}
        onClick={() => injectedConnector && connect.mutate({ connector: injectedConnector, chainId: moneyChain.id })}
        className="inline-flex h-9 items-center rounded-md bg-ink px-3.5 text-sm font-semibold text-white transition-[background-color,transform] hover:bg-ink-2 active:scale-[0.98] disabled:opacity-50"
      >
        {connect.isPending ? "Connecting…" : "Connect wallet"}
      </button>
      {!hasProvider && <span className="mt-1 hidden text-[11px] text-muted sm:block">Needs MetaMask or Core</span>}
      {connect.error && <span className="mt-1 max-w-56 text-right text-[11px] text-danger">{errorText(connect.error)}</span>}
    </div>
  );
}

/** Shown under the header when the wallet is on another network. Reads still work; writes need Fuji. */
export function NetworkBanner() {
  const { wrongNetwork } = useWallet();
  const switchChain = useSwitchChain();
  if (!wrongNetwork) return null;
  return (
    <div role="status" className="border-b border-junior/40 bg-junior-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm sm:px-6">
        <p className="text-ink">
          Your wallet is on another network. LOCKSTEP runs on Avalanche Fuji (chain 43113); data below is still live.
        </p>
        <button
          type="button"
          onClick={() => switchChain.mutate({ chainId: moneyChain.id })}
          disabled={switchChain.isPending}
          className="h-8 rounded-md bg-ink px-3 text-sm font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
        >
          {switchChain.isPending ? "Switching…" : "Switch to Fuji"}
        </button>
      </div>
    </div>
  );
}

/** Renders `children` only when a wallet is connected on Fuji; otherwise explains what is missing. */
export function RequireWallet({ children, action }: { children: React.ReactNode; action: string }) {
  const { mounted, isConnected, wrongNetwork } = useWallet();
  const switchChain = useSwitchChain();
  if (!mounted) return <span className="skeleton inline-block h-10 w-48" />;
  if (!isConnected)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <span>Connect a wallet to {action}.</span>
        <ConnectButton />
      </div>
    );
  if (wrongNetwork)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <span>Switch your wallet to Fuji to {action}.</span>
        <button
          type="button"
          onClick={() => switchChain.mutate({ chainId: moneyChain.id })}
          className="h-9 rounded-md bg-ink px-3 text-sm font-semibold text-white hover:bg-ink-2"
        >
          Switch to Fuji
        </button>
      </div>
    );
  return <>{children}</>;
}
