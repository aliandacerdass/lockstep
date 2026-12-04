"use client";

import { useSyncExternalStore } from "react";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { moneyChain } from "@/config/chain";
import { errorText } from "@/hooks/useTx";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { shortHex } from "@/lib/format";

const COPY: Copy<{
  disconnect: string;
  needsWallet: string;
  connecting: string;
  connect: string;
  wrongNetwork: string;
  switching: string;
  switchToFuji: string;
  connectTo: (action: string) => string;
  switchTo: (action: string) => string;
}> = {
  en: {
    disconnect: "Disconnect",
    needsWallet: "Needs a browser wallet such as MetaMask or Core",
    connecting: "Connecting…",
    connect: "Connect wallet",
    wrongNetwork: "Your wallet is on another network. LOCKSTEP runs on Avalanche Fuji (chain 43113); data below is still live.",
    switching: "Switching…",
    switchToFuji: "Switch to Fuji",
    connectTo: (action) => `Connect a wallet to ${action}.`,
    switchTo: (action) => `Switch your wallet to Fuji to ${action}.`,
  },
  tr: {
    disconnect: "Bağlantıyı kes",
    needsWallet: "MetaMask veya Core gibi bir tarayıcı cüzdanı gerekir",
    connecting: "Bağlanıyor…",
    connect: "Cüzdan bağla",
    wrongNetwork: "Cüzdanınız başka bir ağda. LOCKSTEP, Avalanche Fuji üzerinde çalışır (zincir 43113); aşağıdaki veriler yine canlıdır.",
    switching: "Geçiliyor…",
    switchToFuji: "Fuji'ye geç",
    connectTo: (action) => `${action} için bir cüzdan bağlayın.`,
    switchTo: (action) => `${action} için cüzdanınızı Fuji'ye geçirin.`,
  },
};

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
  const t = useCopy(COPY);

  if (!mounted) return <span className="skeleton inline-block h-9 w-32" />;

  if (isConnected && address) {
    return (
      <button
        type="button"
        onClick={() => disconnect.mutate()}
        title={t.disconnect}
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
        title={hasProvider ? undefined : t.needsWallet}
        className="inline-flex h-9 items-center rounded-full bg-brand px-4 text-sm font-semibold text-white transition-[background-color,transform] hover:bg-brand-ink active:scale-[0.98] disabled:opacity-50"
      >
        {connect.isPending ? t.connecting : t.connect}
      </button>
      {connect.error && <span className="mt-1 max-w-56 text-right text-[11px] text-danger">{errorText(connect.error)}</span>}
    </div>
  );
}

/** Shown under the header when the wallet is on another network. Reads still work; writes need Fuji. */
export function NetworkBanner() {
  const { wrongNetwork } = useWallet();
  const switchChain = useSwitchChain();
  const t = useCopy(COPY);
  if (!wrongNetwork) return null;
  return (
    <div role="status" className="border-b border-junior/40 bg-junior-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm sm:px-6">
        <p className="text-ink">
          {t.wrongNetwork}
        </p>
        <button
          type="button"
          onClick={() => switchChain.mutate({ chainId: moneyChain.id })}
          disabled={switchChain.isPending}
          className="h-8 rounded-md bg-ink px-3 text-sm font-semibold text-paper hover:bg-ink-2 disabled:opacity-50"
        >
          {switchChain.isPending ? t.switching : t.switchToFuji}
        </button>
      </div>
    </div>
  );
}

/** Renders `children` only when a wallet is connected on Fuji; otherwise explains what is missing. */
export function RequireWallet({ children, action }: { children: React.ReactNode; action: string }) {
  const { mounted, isConnected, wrongNetwork } = useWallet();
  const switchChain = useSwitchChain();
  const t = useCopy(COPY);
  if (!mounted) return <span className="skeleton inline-block h-10 w-48" />;
  if (!isConnected)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <span>{t.connectTo(action)}</span>
        <ConnectButton />
      </div>
    );
  if (wrongNetwork)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <span>{t.switchTo(action)}</span>
        <button
          type="button"
          onClick={() => switchChain.mutate({ chainId: moneyChain.id })}
          className="h-9 rounded-md bg-ink px-3 text-sm font-semibold text-paper hover:bg-ink-2"
        >
          {t.switchToFuji}
        </button>
      </div>
    );
  return <>{children}</>;
}
