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
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { publicClient } from "@/lib/client";
import { formatUsdc, formatUtc, parseUsdc, usdcToInput } from "@/lib/format";

interface Tranche {
  key: "senior" | "junior";
  vault: Address;
  tier: 1 | 2;
}

const TRANCHES: Tranche[] = [
  { key: "senior", vault: contracts.seniorVault, tier: 1 },
  { key: "junior", vault: contracts.juniorVault, tier: 2 },
];

type Mode = "deposit" | "withdraw";

const COPY: Copy<{
  title: string;
  intro: string;
  account: string;
  requireAction: string;
  accountError: string;
  tierNames: readonly string[];
  tierN: (n: number) => string;
  kycTitle: string;
  kycMock: string;
  expired: string;
  validUntil: (date: string) => string;
  kycBody: [string, string, string];
  sendAddress: string;
  usdcTitle: string;
  inWallet: string;
  faucet: [string, string, string];
  getUsdc: string;
  nextClaim: (date: string) => string;
  tranches: Record<Tranche["key"], { name: string; blurb: string }>;
  trancheValue: string;
  position: string;
  withdrawable: string;
  actionLabel: (name: string) => string;
  modes: Record<Mode, string>;
  amount: string;
  max: string;
  approveAndDeposit: string;
  deposit: string;
  withdraw: string;
  needsTier: (tier: number) => string;
  badAmount: string;
  zeroAmount: string;
  seniorCap: (amount: string) => string;
  overBalance: string;
  maxWithdraw: (amount: string) => string;
  approveTx: string;
  depositTx: (key: Tranche["key"]) => string;
  withdrawTx: (key: Tranche["key"]) => string;
  twoSteps: string;
}> = {
  en: {
    title: "Invest",
    intro:
      "Deposit test USDC into the senior or junior tranche of the live Fuji pool. Both tranches are ERC-4626 vaults; their value is read from the pool, and withdrawals are limited by pool cash and the 20% junior floor.",
    account: "Your account",
    requireAction: "see your KYC tier and invest",
    accountError: "Could not read your account from Fuji.",
    tierNames: ["Not verified", "Tier 1: senior", "Tier 2: junior (qualified)"],
    tierN: (n) => `Tier ${n}`,
    kycTitle: "Your KYC tier",
    kycMock: "KYC provider is mocked: an admin sets tiers in InvestorRegistry by hand. Production: a licensed KYC/KYB provider.",
    expired: "expired",
    validUntil: (date) => `Valid until ${date}`,
    kycBody: [
      "Senior needs tier 1, junior needs tier 2. Vault shares can only move between verified addresses (ERC-7943-style",
      "). In this demo an admin sets the tier on",
      ".",
    ],
    sendAddress: "Send this address to the team to be verified:",
    usdcTitle: "Test USDC",
    inWallet: "USDC in your wallet",
    faucet: ["The pool uses the organisers' test USDC. Their faucet (", "contract", ") sends a fixed amount to each address once every 24 hours."],
    getUsdc: "Get test USDC",
    nextClaim: (date) => `Next claim ${date}`,
    tranches: {
      senior: {
        name: "Senior tranche",
        blurb: "Paid first. Target 12% APR (senior claim accrues on chain). Loses money only after the junior tranche is gone.",
      },
      junior: {
        name: "Junior tranche",
        blurb: "First loss. Absorbs defaults before senior and keeps the residual. The lender must hold at least 10% of the pool here.",
      },
    },
    trancheValue: "Tranche value",
    position: "Your position",
    withdrawable: "Withdrawable now",
    actionLabel: (name) => `${name} action`,
    modes: { deposit: "deposit", withdraw: "withdraw" },
    amount: "Amount in USDC",
    max: "Max",
    approveAndDeposit: "Approve and deposit",
    deposit: "Deposit",
    withdraw: "Withdraw",
    needsTier: (tier) => `Needs KYC tier ${tier}.`,
    badAmount: "Enter an amount with up to 6 decimals.",
    zeroAmount: "Enter an amount above zero.",
    seniorCap: (amount) => `Senior deposits are capped at ${amount} USDC to keep junior ≥ 20% of the pool.`,
    overBalance: "More than your USDC balance.",
    maxWithdraw: (amount) => `You can withdraw at most ${amount} USDC now (maxWithdraw: pool cash and the junior floor).`,
    approveTx: "Approve USDC",
    depositTx: (key) => `Deposit into ${key}`,
    withdrawTx: (key) => `Withdraw from ${key}`,
    twoSteps: "Two wallet steps: approve exactly this amount, then deposit.",
  },
  tr: {
    title: "Yatırım",
    intro:
      "Canlı Fuji havuzunun kıdemli ya da ast dilimine test USDC yatırın. İki dilim de ERC-4626 kasasıdır; değerleri havuzdan okunur. Çekimler havuz nakdi ve %20 ast dilim tabanıyla sınırlıdır.",
    account: "Hesabınız",
    requireAction: "KYC seviyenizi görmek ve yatırım yapmak",
    accountError: "Hesabınız Fuji'den okunamadı.",
    tierNames: ["Doğrulanmadı", "Seviye 1: kıdemli", "Seviye 2: ast (nitelikli)"],
    tierN: (n) => `Seviye ${n}`,
    kycTitle: "KYC seviyeniz",
    kycMock: "KYC sağlayıcısı simüle: seviyeleri InvestorRegistry'de bir yönetici elle belirler. Üretimde: lisanslı bir KYC/KYB sağlayıcısı.",
    expired: "süresi doldu",
    validUntil: (date) => `Geçerlilik: ${date} tarihine kadar`,
    kycBody: [
      "Kıdemli dilim seviye 1, ast dilim seviye 2 ister. Kasa payları yalnızca doğrulanmış adresler arasında aktarılabilir (ERC-7943 tarzı",
      "). Bu demoda seviyeyi bir yönetici şurada belirler:",
      ".",
    ],
    sendAddress: "Doğrulanmak için bu adresi ekibe gönderin:",
    usdcTitle: "Test USDC",
    inWallet: "USDC cüzdanınızda",
    faucet: ["Havuz, organizatörlerin test USDC'sini kullanır. Musluk (", "sözleşme", ") her adrese 24 saatte bir sabit bir miktar gönderir."],
    getUsdc: "Test USDC al",
    nextClaim: (date) => `Sonraki talep ${date}`,
    tranches: {
      senior: {
        name: "Kıdemli dilim",
        blurb: "Önce ödenir. Hedef yıllık %12 (kıdemli alacak zincir üzerinde tahakkuk eder). Yalnızca ast dilim tükendikten sonra zarar eder.",
      },
      junior: {
        name: "Ast dilim",
        blurb: "İlk zarar. Temerrütleri kıdemliden önce karşılar ve kalan getiriyi alır. Kredi veren havuzun en az %10'unu burada tutmak zorundadır.",
      },
    },
    trancheValue: "Dilim değeri",
    position: "Pozisyonunuz",
    withdrawable: "Şu an çekilebilir",
    actionLabel: (name) => `${name} işlemi`,
    modes: { deposit: "yatır", withdraw: "çek" },
    amount: "USDC cinsinden tutar",
    max: "Maks.",
    approveAndDeposit: "Onayla ve yatır",
    deposit: "Yatır",
    withdraw: "Çek",
    needsTier: (tier) => `KYC seviye ${tier} gerekli.`,
    badAmount: "En fazla 6 ondalık basamaklı bir tutar girin.",
    zeroAmount: "Sıfırdan büyük bir tutar girin.",
    seniorCap: (amount) => `Ast dilimin havuzun ≥ %20'si kalması için kıdemli yatırımlar ${amount} USDC ile sınırlıdır.`,
    overBalance: "USDC bakiyenizden fazla.",
    maxWithdraw: (amount) => `Şu an en fazla ${amount} USDC çekebilirsiniz (maxWithdraw: havuz nakdi ve ast dilim tabanı).`,
    approveTx: "USDC onayı",
    depositTx: (key) => (key === "senior" ? "Kıdemli dilime yatır" : "Ast dilime yatır"),
    withdrawTx: (key) => (key === "senior" ? "Kıdemli dilimden çek" : "Ast dilimden çek"),
    twoSteps: "İki cüzdan adımı: önce tam bu tutarı onaylayın, sonra yatırın.",
  },
};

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
  const t = useCopy(COPY);
  const q = useQuery({
    queryKey: ["investor", address],
    queryFn: () => readInvestor(address as Address),
    enabled: !!address,
    refetchInterval: 10_000,
  });

  return (
    <div className="space-y-8">
      <header className="max-w-2xl">
        <h1 className="font-serif text-4xl tracking-[-0.01em] text-ink sm:text-5xl">{t.title}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          {t.intro}
        </p>
      </header>

      <TrancheOverview />

      <h2 className="pt-2 font-serif text-2xl text-ink">{t.account}</h2>
      <RequireWallet action={t.requireAction}>
        {q.isError && !q.data ? (
          <ErrorState title={t.accountError} detail={q.error.message} onRetry={() => q.refetch()} />
        ) : (
          <div className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              <KycPanel address={address} data={q.data} />
              <UsdcPanel address={address} data={q.data} />
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              {TRANCHES.map((tr) => (
                <TranchePanel
                  key={tr.key}
                  tranche={tr}
                  data={q.data}
                  trancheValue={pool.data ? (tr.key === "senior" ? pool.data.seniorValue : pool.data.juniorValue) : undefined}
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
  const t = useCopy(COPY);
  return (
    <Panel title={t.kycTitle} aside={<MockBadge title={t.kycMock} />}>
      {!data ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <>
          <p className={`font-serif text-2xl ${data.tier > 0 && !expired ? "text-accent-ink" : "text-ink"}`}>
            {t.tierNames[data.tier] ?? t.tierN(data.tier)}
            {expired && <span className="ml-2 text-base text-danger">{t.expired}</span>}
          </p>
          {data.tier > 0 && <p className="mt-1 text-sm text-muted">{t.validUntil(formatUtc(data.expiry))}</p>}
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            {t.kycBody[0]}{" "}
            <code className="font-mono text-[13px]">canTransfer</code>{t.kycBody[1]}{" "}
            <ExtLink href={explorer.address(contracts.investorRegistry)}>InvestorRegistry</ExtLink>{t.kycBody[2]}
          </p>
          {(data.tier === 0 || expired) && address && (
            <p className="mt-3 flex flex-wrap items-center gap-1 rounded-md bg-sunken px-3 py-2 text-sm text-ink-2">
              {t.sendAddress} <span className="font-mono text-[13px]">{address}</span>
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
  const t = useCopy(COPY);
  return (
    <Panel title={t.usdcTitle} aside={<AddressLink address={contracts.usdc} />}>
      {!data ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <>
          <p className="font-serif text-2xl text-ink">
            {formatUsdc(data.usdcBalance)} <span className="font-sans text-sm text-muted">{t.inWallet}</span>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            {t.faucet[0]}<ExtLink href={explorer.address(USDC_FAUCET)}>{t.faucet[1]}</ExtLink>{t.faucet[2]}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              disabled={!canClaim || tx.busy || !address}
              onClick={() =>
                tx.run(t.getUsdc, () =>
                  write.mutateAsync({ address: USDC_FAUCET, abi: faucetAbi, functionName: "claim", chainId: moneyChain.id }),
                )
              }
            >
              {t.getUsdc}
            </Button>
            {!canClaim && <span className="text-sm text-muted">{t.nextClaim(formatUtc(data.nextClaimAt))}</span>}
          </div>
          <TxStatus state={tx.state} />
        </>
      )}
    </Panel>
  );
}

function TranchePanel({ tranche, data, trancheValue }: { tranche: Tranche; data?: InvestorData; trancheValue?: bigint }) {
  const [mode, setMode] = useState<Mode>("deposit");
  const [input, setInput] = useState("");
  const tx = useTx();
  const write = useWriteContract();
  const { address } = useWallet();
  const t = useCopy(COPY);
  const name = t.tranches[tranche.key].name;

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
  if (data && !verified) problem = t.needsTier(tranche.tier);
  else if (amount === null && input) problem = t.badAmount;
  else if (amount !== null && amount === 0n) problem = t.zeroAmount;
  else if (amount !== null && v && amount > limit)
    problem =
      mode === "deposit"
        ? v.maxDeposit < (data?.usdcBalance ?? 0n)
          ? t.seniorCap(formatUsdc(v.maxDeposit))
          : t.overBalance
        : t.maxWithdraw(formatUsdc(v.maxWithdraw));

  const disabled = !address || !v || amount === null || amount === 0n || !!problem || tx.busy;

  async function submit() {
    if (!address || amount === null) return;
    if (mode === "deposit") {
      if (needsApproval) {
        const ok = await tx.run(t.approveTx, () =>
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
      const ok = await tx.run(t.depositTx(tranche.key), () =>
        write.mutateAsync({ address: tranche.vault, abi: trancheVaultAbi, functionName: "deposit", args: [amount, address], chainId: moneyChain.id }),
      );
      if (ok) setInput("");
    } else {
      const ok = await tx.run(t.withdrawTx(tranche.key), () =>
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
    <Panel title={name} aside={<AddressLink address={tranche.vault} />}>
      <p className="text-sm leading-relaxed text-ink-2">{t.tranches[tranche.key].blurb}</p>
      <dl className="mt-3">
        <Row label={t.trancheValue}>{trancheValue !== undefined ? `${formatUsdc(trancheValue)} USDC` : <Skeleton className="w-20" />}</Row>
        <Row label={t.position}>{v ? `${formatUsdc(v.position)} USDC` : <Skeleton className="w-20" />}</Row>
        <Row label={t.withdrawable} hint="maxWithdraw">{v ? `${formatUsdc(v.maxWithdraw)} USDC` : <Skeleton className="w-20" />}</Row>
      </dl>

      <div className="mt-4 inline-flex rounded-md border border-line p-0.5 text-sm" role="tablist" aria-label={t.actionLabel(name)}>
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
            className={`rounded px-3 py-1 capitalize transition-colors ${mode === m ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
          >
            {t.modes[m]}
          </button>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">{t.amount}</span>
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
              {t.max}
            </button>
          </span>
        </label>
        <Button disabled={disabled} onClick={submit}>
          {mode === "deposit" ? (needsApproval ? t.approveAndDeposit : t.deposit) : t.withdraw}
        </Button>
      </div>
      {problem && <p className="mt-2 text-sm text-danger">{problem}</p>}
      {needsApproval && !problem && <p className="mt-2 text-xs text-muted">{t.twoSteps}</p>}
      <TxStatus state={tx.state} />
    </Panel>
  );
}
