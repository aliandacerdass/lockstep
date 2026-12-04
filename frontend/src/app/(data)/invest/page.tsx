"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { erc20Abi, maxUint256, type Address } from "viem";
import { useWriteContract } from "wagmi";
import { faucetAbi } from "@/abi/Faucet";
import { investorRegistryAbi } from "@/abi/InvestorRegistry";
import { trancheVaultAbi } from "@/abi/TrancheVault";
import { TrancheOverview } from "@/components/TrancheOverview";
import { RequireWallet, useWallet } from "@/components/Wallet";
import { AddressLink, Button, CopyButton, ErrorState, ExtLink, MockBadge, Panel, Row, Skeleton, TxStatus } from "@/components/ui";
import { explorer, moneyChain } from "@/config/chain";
import { USDC_FAUCET, contracts } from "@/config/contracts";
import { usePoolSnapshot } from "@/hooks/useChainData";
import { useTx } from "@/hooks/useTx";
import { publicClient } from "@/lib/client";
import { formatUsdc, formatUtc, parseUsdc, usdcToInput } from "@/lib/format";

const TIER_NAMES = ["Not verified", "Tier 1: senior", "Tier 2: junior (qualified)"] as const;

interface Tranche {
  key: "senior" | "junior";
  name: string;
  vault: Address;
  tier: 1 | 2;
  blurb: string;
}

const TRANCHES: Tranche[] = [
  {
    key: "senior",
    name: "Senior tranche",
    vault: contracts.seniorVault,
    tier: 1,
    blurb: "Paid first. Target 12% APR (senior claim accrues on chain). Loses money only after the junior tranche is gone.",
  },
  {
    key: "junior",
    name: "Junior tranche",
    vault: contracts.juniorVault,
    tier: 2,
    blurb: "First loss. Absorbs defaults before senior and keeps the residual. The lender must hold at least 10% of the pool here.",
  },
];

async function readInvestor(address: Address) {
  const vaultReads = (vault: Address) =>
    [
      { address: vault, abi: trancheVaultAbi, functionName: "balanceOf", args: [address] },
      { address: vault, abi: trancheVaultAbi, functionName: "maxWithdraw", args: [address] },
      { address: vault, abi: trancheVaultAbi, functionName: "maxDeposit", args: [address] },
      { address: contracts.usdc, abi: erc20Abi, functionName: "allowance", args: [address, vault] },
    ] as const;
  const [kyc, usdcBalance, nextClaimAt, ...rest] = await publicClient.multicall({
    allowFailure: false,
    contracts: [
      { address: contracts.investorRegistry, abi: investorRegistryAbi, functionName: "investors", args: [address] },
      { address: contracts.usdc, abi: erc20Abi, functionName: "balanceOf", args: [address] },
      { address: USDC_FAUCET, abi: faucetAbi, functionName: "nextClaimAt", args: [address] },
      ...vaultReads(contracts.seniorVault),
      ...vaultReads(contracts.juniorVault),
    ],
  });
  const [block, seniorPosition, juniorPosition] = await Promise.all([
    publicClient.getBlock(),
    publicClient.readContract({ address: contracts.seniorVault, abi: trancheVaultAbi, functionName: "convertToAssets", args: [rest[0] as bigint] }),
    publicClient.readContract({ address: contracts.juniorVault, abi: trancheVaultAbi, functionName: "convertToAssets", args: [rest[4] as bigint] }),
  ]);
  const vault = (o: number, position: bigint) => {
    const [shares, maxWithdraw, maxDeposit, allowance] = rest.slice(o, o + 4) as bigint[];
    return { shares: shares ?? 0n, maxWithdraw: maxWithdraw ?? 0n, maxDeposit: maxDeposit ?? 0n, allowance: allowance ?? 0n, position };
  };
  const [tier, expiry] = kyc;
  return {
    now: Number(block.timestamp),
    tier,
    expiry: Number(expiry),
    usdcBalance,
    nextClaimAt: Number(nextClaimAt),
    senior: vault(0, seniorPosition),
    junior: vault(4, juniorPosition),
  };
}

type InvestorData = Awaited<ReturnType<typeof readInvestor>>;

export default function InvestPage() {
  const { address } = useWallet();
  const pool = usePoolSnapshot();
  const q = useQuery({
    queryKey: ["investor", address],
    queryFn: () => readInvestor(address as Address),
    enabled: !!address,
    refetchInterval: 10_000,
  });

  return (
    <div className="space-y-8">
      <header className="max-w-2xl">
        <h1 className="font-serif text-4xl tracking-[-0.01em] text-ink sm:text-5xl">Invest</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Deposit test USDC into the senior or junior tranche of the live Fuji pool. Both tranches are ERC-4626 vaults; their value is
          read from the pool, and withdrawals are limited by pool cash and the 20% junior floor.
        </p>
      </header>

      <TrancheOverview />

      <h2 className="pt-2 font-serif text-2xl text-ink">Your account</h2>
      <RequireWallet action="see your KYC tier and invest">
        {q.isError && !q.data ? (
          <ErrorState title="Could not read your account from Fuji." detail={q.error.message} onRetry={() => q.refetch()} />
        ) : (
          <div className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              <KycPanel address={address} data={q.data} />
              <UsdcPanel address={address} data={q.data} />
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              {TRANCHES.map((t) => (
                <TranchePanel
                  key={t.key}
                  tranche={t}
                  data={q.data}
                  trancheValue={pool.data ? (t.key === "senior" ? pool.data.seniorValue : pool.data.juniorValue) : undefined}
                />
              ))}
            </div>
          </div>
        )}
      </RequireWallet>
    </div>
  );
}

function KycPanel({ address, data }: { address?: Address; data?: InvestorData }) {
  const expired = data ? data.tier > 0 && data.expiry <= data.now : false;
  return (
    <Panel title="Your KYC tier" aside={<MockBadge title="KYC provider is mocked: an admin sets tiers in InvestorRegistry by hand. Production: a licensed KYC/KYB provider." />}>
      {!data ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <>
          <p className={`font-serif text-2xl ${data.tier > 0 && !expired ? "text-accent-ink" : "text-ink"}`}>
            {TIER_NAMES[data.tier] ?? `Tier ${data.tier}`}
            {expired && <span className="ml-2 text-base text-danger">expired</span>}
          </p>
          {data.tier > 0 && <p className="mt-1 text-sm text-muted">Valid until {formatUtc(data.expiry)}</p>}
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            Senior needs tier 1, junior needs tier 2. Vault shares can only move between verified addresses (ERC-7943-style{" "}
            <code className="font-mono text-[13px]">canTransfer</code>). In this demo an admin sets the tier on{" "}
            <ExtLink href={explorer.address(contracts.investorRegistry)}>InvestorRegistry</ExtLink>.
          </p>
          {(data.tier === 0 || expired) && address && (
            <p className="mt-3 flex flex-wrap items-center gap-1 rounded-md bg-sunken px-3 py-2 text-sm text-ink-2">
              Send this address to the team to be verified: <span className="font-mono text-[13px]">{address}</span>
              <CopyButton value={address} />
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

function UsdcPanel({ address, data }: { address?: Address; data?: InvestorData }) {
  const tx = useTx();
  const write = useWriteContract();
  const canClaim = data ? data.nextClaimAt <= data.now : false;
  return (
    <Panel title="Test USDC" aside={<AddressLink address={contracts.usdc} />}>
      {!data ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <>
          <p className="font-serif text-2xl text-ink">
            {formatUsdc(data.usdcBalance)} <span className="font-sans text-sm text-muted">USDC in your wallet</span>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            The pool uses the organisers&apos; test USDC. Their faucet (<ExtLink href={explorer.address(USDC_FAUCET)}>contract</ExtLink>) sends a
            fixed amount to each address once every 24 hours.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              disabled={!canClaim || tx.busy || !address}
              onClick={() =>
                tx.run("Get test USDC", () =>
                  write.mutateAsync({ address: USDC_FAUCET, abi: faucetAbi, functionName: "claim", chainId: moneyChain.id }),
                )
              }
            >
              Get test USDC
            </Button>
            {!canClaim && <span className="text-sm text-muted">Next claim {formatUtc(data.nextClaimAt)}</span>}
          </div>
          <TxStatus state={tx.state} />
        </>
      )}
    </Panel>
  );
}

function TranchePanel({ tranche, data, trancheValue }: { tranche: Tranche; data?: InvestorData; trancheValue?: bigint }) {
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [input, setInput] = useState("");
  const tx = useTx();
  const write = useWriteContract();
  const { address } = useWallet();

  const v = data?.[tranche.key];
  const amount = parseUsdc(input);
  const verified = data ? data.tier >= tranche.tier && data.expiry > data.now : false;
  const limit = v ? (mode === "deposit" ? (v.maxDeposit < (data?.usdcBalance ?? 0n) ? v.maxDeposit : (data?.usdcBalance ?? 0n)) : v.maxWithdraw) : 0n;
  // Senior deposit room and junior withdrawal room shrink every second as the senior claim
  // accrues, so "Max" leaves 0.1% headroom there; a limit set by the wallet balance needs none.
  const moving = !!v && (mode === "deposit" ? tranche.key === "senior" && limit === v.maxDeposit : tranche.key === "junior");
  const maxInput = moving ? limit - limit / 1000n : limit;
  const needsApproval = mode === "deposit" && !!v && amount !== null && amount > v.allowance;

  let problem: string | null = null;
  if (data && !verified) problem = `Needs KYC tier ${tranche.tier}.`;
  else if (amount === null && input) problem = "Enter an amount with up to 6 decimals.";
  else if (amount !== null && amount === 0n) problem = "Enter an amount above zero.";
  else if (amount !== null && v && amount > limit)
    problem =
      mode === "deposit"
        ? v.maxDeposit < (data?.usdcBalance ?? 0n)
          ? `Senior deposits are capped at ${formatUsdc(v.maxDeposit)} USDC to keep junior ≥ 20% of the pool.`
          : "More than your USDC balance."
        : `You can withdraw at most ${formatUsdc(v.maxWithdraw)} USDC now (maxWithdraw: pool cash and the junior floor).`;

  const disabled = !address || !v || amount === null || amount === 0n || !!problem || tx.busy;

  async function submit() {
    if (!address || amount === null) return;
    if (mode === "deposit") {
      if (needsApproval) {
        const ok = await tx.run("Approve USDC", () =>
          write.mutateAsync({
            address: contracts.usdc,
            abi: erc20Abi,
            functionName: "approve",
            args: [tranche.vault, amount],
            chainId: moneyChain.id,
          }),
        );
        if (!ok) return;
      }
      const ok = await tx.run(`Deposit into ${tranche.key}`, () =>
        write.mutateAsync({ address: tranche.vault, abi: trancheVaultAbi, functionName: "deposit", args: [amount, address], chainId: moneyChain.id }),
      );
      if (ok) setInput("");
    } else {
      const ok = await tx.run(`Withdraw from ${tranche.key}`, () =>
        write.mutateAsync({
          address: tranche.vault,
          abi: trancheVaultAbi,
          functionName: "withdraw",
          args: [amount, address, address],
          chainId: moneyChain.id,
        }),
      );
      if (ok) setInput("");
    }
  }

  return (
    <Panel title={tranche.name} aside={<AddressLink address={tranche.vault} />}>
      <p className="text-sm leading-relaxed text-ink-2">{tranche.blurb}</p>
      <dl className="mt-3">
        <Row label="Tranche value">{trancheValue !== undefined ? `${formatUsdc(trancheValue)} USDC` : <Skeleton className="w-20" />}</Row>
        <Row label="Your position">{v ? `${formatUsdc(v.position)} USDC` : <Skeleton className="w-20" />}</Row>
        <Row label="Withdrawable now" hint="maxWithdraw">{v ? `${formatUsdc(v.maxWithdraw)} USDC` : <Skeleton className="w-20" />}</Row>
      </dl>

      <div className="mt-4 inline-flex rounded-md border border-line p-0.5 text-sm" role="tablist" aria-label={`${tranche.name} action`}>
        {(["deposit", "withdraw"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            type="button"
            onClick={() => {
              setMode(m);
              setInput("");
              tx.reset();
            }}
            className={`rounded px-3 py-1 capitalize transition-colors ${mode === m ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
          >
            {m}
          </button>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Amount in USDC</span>
          <input
            inputMode="decimal"
            placeholder="0.00"
            value={input}
            onChange={(e) => setInput(e.target.value.replace(",", "."))}
            className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 pr-24 text-sm text-ink outline-none focus:border-accent"
          />
          <span className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-2 text-xs text-muted">
            USDC
            <button
              type="button"
              disabled={!v || limit === 0n || limit === maxUint256}
              onClick={() => setInput(usdcToInput(maxInput))}
              className="font-semibold text-accent disabled:text-muted"
            >
              Max
            </button>
          </span>
        </label>
        <Button disabled={disabled} onClick={submit}>
          {mode === "deposit" ? (needsApproval ? "Approve and deposit" : "Deposit") : "Withdraw"}
        </Button>
      </div>
      {problem && <p className="mt-2 text-sm text-danger">{problem}</p>}
      {needsApproval && !problem && <p className="mt-2 text-xs text-muted">Two wallet steps: approve exactly this amount, then deposit.</p>}
      <TxStatus state={tx.state} />
    </Panel>
  );
}
