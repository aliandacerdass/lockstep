"use client";

import Link from "next/link";
import { chains, SINGLE_CHAIN } from "@/config/chain";
import { demoTransactions, deployedContracts } from "@/config/contracts";
import { useState } from "react";
import { useEventIndex, usePoolSnapshot } from "@/hooks/useChainData";
import { verifyHeartbeat, type HeartbeatCheck } from "@/lib/verifyHeartbeat";
import { formatInt } from "@/lib/format";
import { collateralMetrics, lastHeartbeats } from "@/lib/metrics";
import { formatUtc } from "@/lib/format";
import { useInView, useTicker } from "@/hooks/useMotion";
import { LogoMark } from "@/components/Logo";
import { Cycler } from "@/components/Cycler";
import { Decode } from "@/components/Decode";
import { Marquee } from "@/components/Marquee";
import { Terminal, type TermLine } from "@/components/Terminal";
import { TypeOn } from "@/components/TypeOn";
import { chainLabel } from "@/i18n/chainLabels";
import { Reveal, RiseHeading } from "@/components/Reveal";
import { Spotlight } from "@/components/Spotlight";
import type { Copy } from "@/i18n/lang";
import { useCopy, useLang } from "@/i18n/LangProvider";
import { LiveFeed } from "./LiveFeed";

const usdc = (v: bigint) => Number(v) / 1e6;

/** "label ........ value" with the dots padded to one column, like the English report lines. */
const row = (k: string, v: string) => `${k} ${".".repeat(23 - k.length)} ${v}`;

type Rule = [string, string];

const COPY: Copy<{
  hero: { h1a: string; h1b: string; cycle: string[]; lede: string; openPool: string; payLoan: string; pool: string; loans: string; fresh: string; junior: string };
  evidence: { aria: string; title: string; sub: string; device: string; backs: string; seq: string; signedAt: string; signature: string; signatureValue: string };
  verify: {
    busy: string; check: string; loading: string; failed: string; valid: string; invalid: string; explain: string;
    returned: (r: string) => string; gas: (g: string) => string; footnote: string;
  };
  stack: string[];
  problem: {
    heading: string; lede: string; device: (id: string, loan: bigint | number | string, seq: bigint | number | string) => string; sigOk: (block: string) => string;
    reading: string; done: string; report: [string, string, string, string, string]; without: string; withLive: string; reportTitle: string;
  };
  rules: { heading: string; lede: string; neverTitle: string; alwaysTitle: string; neverTag: string; alwaysTag: string; never: Rule[]; always: Rule[] };
  avalanche: {
    heading: string; lede: string; bullets: [string, string][]; single: string; deviceChain: (name: string, id: number) => string;
    aria: string; deviceL1: string; cLines: string[]; dLines: string[]; phone: string; readsLevel: string;
  };
  business: { heading: string; lede1: string; lede2: string; fees: [string, string, string][] };
  proof: { heading: string; tests: [string, string, string, string]; footnote: string };
  manifesto: { a: string; b: string; open: string; live: string };
  closing: {
    heading: string; steps: [string, string][];
    also: { pre: string; invest: string; a: string; devices: string; b: string; how: string; c: string };
  };
}> = {
  en: {
    hero: {
      h1a: "The phone is the collateral.",
      h1b: "Now",
      cycle: ["investors can check it.", "lenders can't lock early.", "paying unlocks it."],
      lede: "Phones sold on credit are locked when payments stop. LOCKSTEP puts that lock on Avalanche, where investors can verify it.",
      openPool: "Open the live pool",
      payLoan: "Pay a loan, watch the phone unlock",
      pool: "Pool value",
      loans: "Active loans",
      fresh: "Fresh collateral",
      junior: "Junior buffer",
    },
    evidence: {
      aria: "Latest heartbeat on chain",
      title: "Latest heartbeat accepted",
      sub: "HeartbeatHub, read from Fuji just now",
      device: "Device",
      backs: "Backs loan",
      seq: "Sequence",
      signedAt: "Signed at",
      signature: "Signature",
      signatureValue: "P-256, checked by precompile 0x0100",
    },
    verify: {
      busy: "Asking the precompile…",
      check: "Check the signature yourself",
      loading: "Loading the heartbeat…",
      failed: "failed",
      valid: "Valid: the device key signed this heartbeat.",
      invalid: "Not valid.",
      explain: "What just happened: your browser asked Avalanche's built-in P-256 verifier whether this phone's key signed these exact bytes. It answered with 1.",
      returned: (r) => `returned ${r} = valid`,
      gas: (g) => `gas ${g} (as a transaction, incl. 21,000 base)`,
      footnote: "Run from your browser: the signature comes from the transaction calldata, the hashing is SHA-256 here, and the check is Avalanche's precompile, not LOCKSTEP code.",
    },
    stack: ["Avalanche C-Chain", "P-256 precompile 0x0100", "Teleporter ICM", "Subnet-EVM", "ERC-4626 tranches", "Android Keystore", "OpenZeppelin", "USDC"],
    problem: {
      heading: "The collateral is real. The investor just cannot see it.",
      lede: "Pay-as-you-go lenders lock a phone when a payment is missed. The people funding those loans only get a monthly spreadsheet, so money costs 18% or more. Onchain credit moved the loan onto a blockchain, but never the collateral.",
      device: (id, loan, seq) => `device ${id}…  loan #${loan}  seq ${seq}`,
      sigOk: (block) => `  ✓ P-256 signature valid · block ${block}`,
      reading: "reading HeartbeatHub on Avalanche Fuji…",
      done: "every financed phone answered. collateral: verified",
      report: [
        "phones financed ........ as reported",
        "phones active .......... \"most\"",
        "locks enforced ......... \"yes\"",
        "source ................. lender spreadsheet",
        "✗ cannot verify a single phone",
      ],
      without: "Without LOCKSTEP",
      withLive: "With LOCKSTEP · live from Fuji",
      reportTitle: "example: monthly lender report",
    },
    rules: {
      heading: "Rules the lender cannot break.",
      lede: "Each one is enforced by a contract or by the phone app, not promised in a policy. Hover a rule to see where.",
      neverTitle: "The system can never",
      alwaysTitle: "The borrower always keeps",
      neverTag: "blocked in code",
      alwaysTag: "guaranteed",
      never: [
        ["Lock before the loan's own timetable allows it", "LockRegistry.lockLevelAt is computed from paidUntil and a profile fixed at origination. There is no function that sets a level."],
        ["Wipe or read data: no contacts, photos or location", "The Android app asks for none of those permissions, and no wipe API exists anywhere in the code."],
        ["Touch a phone that is not the one financed", "DeviceRegistry binds one hardware key to one loan; a second loan on the same device reverts."],
        ["Change the timetable after the loan is signed", "Lock profiles are append-only in LockRegistry; a loan keeps its profile id for life."],
        ["Lock a loan that is paid off", "When principal reaches zero the loan is closed for good and the device is released."],
      ],
      always: [
        ["Emergency calls, incoming calls and SMS", "The default dialer, telecom and SMS packages stay on the lock-task allowlist at every level."],
        ["The mobile-money app, so the borrower can pay", "Payment apps are allowlisted while locked, and 'Pay now' opens them."],
        ["Unlock within an hour of payment", "A payment that unlocks later than an hour emits LateUnlock on chain, for anyone to audit."],
        ["A dispute freezes the lock for at least a day", "openDispute sets the level to 0; a servicer can't resolve it for 24 hours."],
        ["No chain contact for 72 hours lifts the lock", "The lock is a lease: the phone drops it after 72 hours without reading the chain."],
      ],
    },
    avalanche: {
      heading: "Money on C-Chain, phones on their own chain",
      lede: "Investors, USDC and the loan book live on Avalanche C-Chain. A million phones checking in every day is a different load, so the device contracts are built to run on a LOCKSTEP L1 with its own gas token, where only allowlisted relayers can send transactions. Avalanche's interchain messaging (ICM) carries every payment from the pool to the device chain.",
      bullets: [
        ["P-256 precompile", " checks the phone's hardware signature on chain."],
        ["Teleporter (ICM)", " delivers payment, dispute and close messages."],
        ["Fail-open", ": the phone unlocks if either chain says the loan is paid."],
      ],
      single: "Today the device contracts run on Fuji C-Chain while the L1 is brought up; the contracts and the ICM path are the same.",
      deviceChain: (name, id) => `Device chain: ${name} (chain ID ${id}).`,
      aria: "Diagram: the pool on C-Chain sends each payment over ICM to the device L1, and the phone reads its lock level there",
      deviceL1: "Device L1",
      cLines: ["LockstepPool, USDC", "Senior + junior vaults", "Borrower pays here"],
      dLines: ["LockRegistry", "HeartbeatHub, P-256", "Gas token STEP"],
      phone: "Phone",
      readsLevel: "reads level",
    },
    business: {
      heading: "Who pays, and why it is worth it",
      lede1: "The lender pays, because collateral that can be checked lowers the price of its money. LOCKSTEP does not lend and does not take credit risk: it is the funding and evidence rail under a licensed lender, who keeps at least 10% of the pool as first loss.",
      lede2: "The rule we price to: our total fee must stay below the lender's funding saving. In our design example, a 4.8-point saving on a $6.6M senior pool, the fee is about 44% of that saving.",
      fees: [
        ["10%", "of senior interest", "Accrues alongside the senior tranche's interest, and cannot be collected while the senior tranche is impaired."],
        ["≤ 0.5%", "origination fee", "Fixed in the pool contract and financed into the loan, so it is disclosed before signing."],
        ["$1–2", "per device per year", "Verification service for phones financed outside the pool (planned)."],
      ],
    },
    proof: {
      heading: "Running on Fuji, not in a slide",
      tests: [
        "contract tests, including fuzz and invariant tests",
        "contracts deployed and verified on Fuji",
        "gas for a transaction that only asks the P-256 precompile, including the 21,000 base cost",
        "Android unit tests: the phone signs the exact bytes the contract hashes",
      ],
      footnote: "Declared stand-ins: mobile money (test USDC instead), KYC (set by an admin), the demo's time scale (one day is 30 seconds), device resale value, and in the recorded run a software key in place of the phone's chip.",
    },
    manifesto: { a: "A lock you can audit.", b: "A loan you can fund.", open: "Open the live pool", live: "Live on Avalanche Fuji" },
    closing: {
      heading: "Try it in two minutes",
      steps: [
        ["Check a phone's signature", "Back at the top, ask Avalanche's P-256 precompile whether the latest heartbeat is genuine. No wallet needed."],
        ["Make a phone go dark", "On the pool page, silence a device and watch fresh collateral fall and the junior tranche take the hit."],
        ["Pay a late loan", "With a Fuji wallet, pay loan 1's amount due and watch the lock level fall to zero, with the unlock time stamped."],
      ],
      also: {
        pre: "Also see ",
        invest: "Invest",
        a: " for the two tranches, ",
        devices: "Devices",
        b: " for every phone's heartbeats, and ",
        how: "How it works",
        c: " for the contracts and the declared mocks.",
      },
    },
  },
  tr: {
    hero: {
      h1a: "Teminat, telefonun kendisi.",
      h1b: "Artık",
      cycle: ["yatırımcı doğrulayabilir.", "erken kilit mümkün değil.", "ödeme kilidi anında açar."],
      lede: "Kredili satılan telefonlar, ödeme durunca kilitlenir. LOCKSTEP bu kilidi Avalanche'a taşır; yatırımcı onu orada doğrulayabilir.",
      openPool: "Canlı havuzu aç",
      payLoan: "Taksiti öde, kilidin açılışını izle",
      pool: "Havuz değeri",
      loans: "Aktif krediler",
      fresh: "Canlı teminat",
      junior: "Ast dilim tamponu",
    },
    evidence: {
      aria: "Zincirdeki son sinyal",
      title: "Kabul edilen son sinyal",
      sub: "HeartbeatHub, Fuji'den az önce okundu",
      device: "Cihaz",
      backs: "Bağlı kredi",
      seq: "Sıra no",
      signedAt: "İmza zamanı",
      signature: "İmza",
      signatureValue: "P-256, 0x0100 precompile ile doğrulandı",
    },
    verify: {
      busy: "Precompile'a soruluyor…",
      check: "İmzayı kendin doğrula",
      loading: "Sinyal yükleniyor…",
      failed: "başarısız",
      valid: "Geçerli: bu sinyali cihaz anahtarı imzaladı.",
      invalid: "Geçerli değil.",
      explain: "Az önce olan şu: tarayıcınız, Avalanche'ın yerleşik P-256 doğrulayıcısına bu baytları tam olarak bu telefonun anahtarının imzalayıp imzalamadığını sordu. Yanıt 1 oldu.",
      returned: (r) => `dönen ${r} = geçerli`,
      gas: (g) => `gas ${g} (işlem olarak, 21.000 taban dahil)`,
      footnote: "Tarayıcınızda çalıştı: imza işlemin calldata'sından gelir, özet burada SHA-256 ile alınır, doğrulamayı LOCKSTEP kodu değil Avalanche'ın precompile'ı yapar.",
    },
    stack: ["Avalanche C-Chain", "P-256 precompile 0x0100", "Teleporter ICM", "Subnet-EVM", "ERC-4626 dilimleri", "Android Keystore", "OpenZeppelin", "USDC"],
    problem: {
      heading: "Teminat gerçek. Yatırımcı sadece onu göremiyor.",
      lede: "Kullandıkça öde modelindeki kredi verenler, taksit kaçınca telefonu kilitler. Bu kredileri fonlayanlar ise yalnızca aylık bir tablo görür; bu yüzden fonlama maliyeti %18 ve üzerindedir. Zincir üstü kredi, krediyi blokzincire taşıdı ama teminatı hiç taşımadı.",
      device: (id, loan, seq) => `cihaz ${id}…  kredi #${loan}  sıra ${seq}`,
      sigOk: (block) => `  ✓ P-256 imzası geçerli · blok ${block}`,
      reading: "Avalanche Fuji'de HeartbeatHub okunuyor…",
      done: "finanse edilen her telefon yanıt verdi. teminat: doğrulandı",
      report: [
        row("finanse edilen", "bildirildiği gibi"),
        row("aktif telefon", "\"çoğu\""),
        row("uygulanan kilit", "\"evet\""),
        row("kaynak", "kredi verenin tablosu"),
        "✗ tek bir telefon bile doğrulanamıyor",
      ],
      without: "LOCKSTEP olmadan",
      withLive: "LOCKSTEP ile · Fuji'den canlı",
      reportTitle: "örnek: aylık kredi veren raporu",
    },
    rules: {
      heading: "Kredi verenin aşamayacağı kurallar.",
      lede: "Her biri bir politikada vaat edilmez; bir sözleşme ya da telefon uygulaması tarafından uygulanır. Nerede olduğunu görmek için bir kuralın üzerine gelin.",
      neverTitle: "Sistem asla yapamaz",
      alwaysTitle: "Borçlu her zaman korur",
      neverTag: "kodda engelli",
      alwaysTag: "garanti",
      never: [
        ["Kredinin kendi takviminden önce kilitlemek", "LockRegistry.lockLevelAt, paidUntil'den ve kredi açılışında sabitlenen bir profilden hesaplanır. Seviye atayan bir fonksiyon yoktur."],
        ["Veri silmek ya da okumak: rehber, fotoğraf, konum yok", "Android uygulaması bu izinlerin hiçbirini istemez; kodun hiçbir yerinde silme API'si yoktur."],
        ["Finanse edilen telefon dışında bir cihaza dokunmak", "DeviceRegistry tek bir donanım anahtarını tek bir krediye bağlar; aynı cihaza açılan ikinci kredi revert edilir."],
        ["Kredi imzalandıktan sonra takvimi değiştirmek", "Kilit profilleri LockRegistry'de yalnızca eklenebilir; bir kredi, profil kimliğini ömür boyu korur."],
        ["Ödenmiş bir krediyi kilitlemek", "Anapara sıfıra indiğinde kredi kalıcı olarak kapanır ve cihaz serbest bırakılır."],
      ],
      always: [
        ["Acil arama, gelen arama ve SMS", "Varsayılan arama, telekom ve SMS paketleri her seviyede lock-task izin listesinde kalır."],
        ["Ödeme yapabilmesi için mobil para uygulaması", "Ödeme uygulamaları kilitliyken de izin listesindedir; 'Şimdi öde' onları açar."],
        ["Ödemeden sonra bir saat içinde kilit açılır", "Bir saatten geç açılan kilit, zincirde LateUnlock olayı yayar; herkes denetleyebilir."],
        ["İtiraz, kilidi en az bir gün dondurur", "openDispute seviyeyi 0'a çeker; servis sağlayıcı 24 saat boyunca itirazı çözemez."],
        ["72 saat zincir teması yoksa kilit kalkar", "Kilit bir kiralamadır: telefon 72 saat zinciri okuyamazsa kilidi bırakır."],
      ],
    },
    avalanche: {
      heading: "Para C-Chain'de, telefonlar kendi zincirinde",
      lede: "Yatırımcılar, USDC ve kredi defteri Avalanche C-Chain'de durur. Her gün sinyal gönderen bir milyon telefon ise bambaşka bir yük. Bu yüzden cihaz sözleşmeleri, kendi gas token'ı olan ve yalnızca izinli relayer'ların işlem gönderebildiği bir LOCKSTEP L1 üzerinde çalışacak şekilde tasarlandı. Avalanche'ın zincirler arası mesajlaşması (ICM), her ödemeyi havuzdan cihaz zincirine taşır.",
      bullets: [
        ["P-256 precompile", " telefonun donanım imzasını zincirde doğrular."],
        ["Teleporter (ICM)", " ödeme, itiraz ve kapanış mesajlarını taşır."],
        ["Fail-open", ": zincirlerden biri kredinin ödendiğini söylerse telefonun kilidi açılır."],
      ],
      single: "L1 devreye alınana kadar cihaz sözleşmeleri bugün Fuji C-Chain'de çalışıyor; sözleşmeler ve ICM yolu aynı.",
      deviceChain: (name, id) => `Cihaz zinciri: ${name} (zincir kimliği ${id}).`,
      aria: "Diyagram: C-Chain'deki havuz her ödemeyi ICM üzerinden cihaz L1'ine gönderir; telefon kilit seviyesini orada okur",
      deviceL1: "Cihaz L1",
      cLines: ["LockstepPool, USDC", "Kıdemli + ast kasalar", "Borçlu burada öder"],
      dLines: ["LockRegistry", "HeartbeatHub, P-256", "Gas token'ı STEP"],
      phone: "Telefon",
      readsLevel: "seviyeyi okur",
    },
    business: {
      heading: "Kim öder, neden değer",
      lede1: "Ücreti kredi veren öder, çünkü doğrulanabilir teminat, parasının maliyetini düşürür. LOCKSTEP kredi vermez ve kredi riski almaz: lisanslı bir kredi verenin altındaki fonlama ve kanıt altyapısıdır. Kredi veren, havuzun en az %10'unu ilk zarar olarak tutar.",
      lede2: "Fiyatlamadaki kuralımız: toplam ücretimiz, kredi verenin fonlama tasarrufunun altında kalmalı. Tasarım örneğimizde, 6,6 milyon dolarlık kıdemli havuzda 4,8 puanlık tasarruf var; ücret bu tasarrufun yaklaşık %44'ü kadar.",
      fees: [
        ["%10", "kıdemli faizin", "Kıdemli dilimin faiziyle birlikte tahakkuk eder; kıdemli dilim zarardayken tahsil edilemez."],
        ["≤ %0,5", "kredi açılış ücreti", "Havuz sözleşmesinde sabittir ve krediye eklenerek finanse edilir; böylece imzadan önce açıklanır."],
        ["$1–2", "cihaz başına yıllık", "Havuz dışında finanse edilen telefonlar için doğrulama hizmeti (planlanıyor)."],
      ],
    },
    proof: {
      heading: "Slaytta değil, Fuji'de çalışıyor",
      tests: [
        "sözleşme testi, fuzz ve invariant testleri dahil",
        "Fuji'de yayında ve doğrulanmış sözleşme",
        "yalnızca P-256 precompile'ını sorgulayan bir işlemin gas'ı, 21.000 taban maliyet dahil",
        "Android birim testi: telefon, sözleşmenin hash'lediği baytların aynısını imzalar",
      ],
      footnote: "Beyan edilen yer tutucular: mobil para (yerine test USDC), KYC (bir admin tarafından atanır), demonun zaman ölçeği (bir gün 30 saniye), cihazın ikinci el değeri ve kayıtlı çalıştırmada telefon çipi yerine bir yazılım anahtarı.",
    },
    manifesto: { a: "Denetlenebilir bir kilit.", b: "Fonlanabilir bir kredi.", open: "Canlı havuzu aç", live: "Avalanche Fuji'de canlı" },
    closing: {
      heading: "İki dakikada deneyin",
      steps: [
        ["Bir telefonun imzasını doğrulayın", "Sayfanın başında, Avalanche'ın P-256 precompile'ına son sinyalin gerçek olup olmadığını sorun. Cüzdan gerekmez."],
        ["Bir telefonu susturun", "Havuz sayfasında bir cihazı susturun; canlı teminatın düştüğünü ve zararı ast dilimin üstlendiğini izleyin."],
        ["Gecikmiş bir krediyi ödeyin", "Bir Fuji cüzdanıyla 1 numaralı kredinin vadesi gelen tutarını ödeyin; kilit seviyesinin sıfıra indiğini ve kilit açılma zamanının damgalandığını izleyin."],
      ],
      also: {
        pre: "İki dilim için ",
        invest: "Yatırım",
        a: ", her telefonun sinyalleri için ",
        devices: "Cihazlar",
        b: ", sözleşmeler ve beyan edilen simülasyonlar için ",
        how: "Nasıl çalışır",
        c: " sayfalarına da bakın.",
      },
    },
  },
};

// ---------------------------------------------------------------- hero

export function Hero() {
  const snap = usePoolSnapshot();
  const s = snap.data;
  const collateral = s ? collateralMetrics(s, lastHeartbeats(s, null)) : null;
  const pool = useTicker(s ? usdc(s.poolValue) : null);
  const fresh = useTicker(collateral?.freshRatio != null ? collateral.freshRatio * 100 : null);
  const t = useCopy(COPY).hero;

  return (
    <section data-pose="idle" className="relative overflow-hidden">
      <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:pb-24">
        <h1 className="font-serif text-[46px] leading-[0.95] tracking-[-0.05em] text-ink sm:text-[60px] lg:text-[70px] xl:text-[78px]">
          <span className="block"><RiseWords text={t.h1a} /></span>
          <span className="block text-ink-2 lg:whitespace-nowrap">
            <RiseWords text={t.h1b} offset={t.h1a.split(" ").length} />
            <Cycler phrases={t.cycle} className="text-brand-ink" />
          </span>
        </h1>

        <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div>
            <TypeOn className="max-w-[40ch] text-[20px] leading-snug text-ink-2" text={t.lede} />
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <Link href="/pool" className="inline-flex h-12 items-center rounded-full bg-brand px-6 text-[15px] font-semibold text-white shadow-[0_8px_30px_-8px_rgb(227_16_15/0.6)] transition-transform hover:-translate-y-0.5 active:translate-y-0">
                {t.openPool}
              </Link>
              <Link href="/borrower" className="text-[15px] font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                {t.payLoan}
              </Link>
            </div>
            <dl className="mt-14 grid max-w-xl grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
              <Stat label={t.pool} value={pool === null ? null : `${pool.toFixed(2)}`} unit="USDC" />
              <Stat label={t.loans} value={s ? String(s.activeLoanIds.length) : null} />
              <Stat label={t.fresh} value={fresh === null ? null : `${fresh.toFixed(0)}%`} />
              <Stat label={t.junior} value={s && s.poolValue > 0n ? `${((usdc(s.juniorValue) / usdc(s.poolValue)) * 100).toFixed(1)}%` : null} />
            </dl>
          </div>
          <EvidenceCard />
        </div>
      </div>
    </section>
  );
}

/** The hero headline rises in word by word, once, on load (the page's one orchestrated moment). */
function RiseWords({ text, offset = 0 }: { text: string; offset?: number }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={`${w}-${i}`} className="inline-block overflow-hidden pb-[0.08em] align-top">
          <span className="word-rise inline-block" style={{ animationDelay: `${120 + (i + offset) * 60}ms` }}>
            {w}
          </span>
          {"\u00a0"}
        </span>
      ))}
    </>
  );
}

/** The latest heartbeat the chain accepted, shown as a stamped receipt. */
function EvidenceCard() {
  const snap = usePoolSnapshot();
  const s = snap.data;
  const latest = s?.loans.filter((l) => l.heartbeat.lastSeen > 0).sort((a, b) => b.heartbeat.lastSeen - a.heartbeat.lastSeen)[0];
  const t = useCopy(COPY).evidence;
  return (
    <aside aria-label={t.aria} className="relative self-start">
      <div className="evidence-card beam relative rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_0_rgb(255_255_255)_inset,0_24px_48px_-28px_rgb(19_32_28/0.45)]">
        <p className="text-sm font-semibold text-ink">{t.title}</p>
        <p className="mt-1 text-xs text-muted">{t.sub}</p>
        <dl className="mt-5 space-y-3 text-sm">
          <Line k={t.device} v={latest ? <Decode text={`${latest.deviceId.slice(0, 10)}…${latest.deviceId.slice(-4)}`} /> : null} mono />
          <Line k={t.backs} v={latest ? `#${latest.id}` : null} />
          <Line k={t.seq} v={latest ? String(latest.heartbeat.lastSeq) : null} />
          <Line k={t.signedAt} v={latest ? formatUtc(latest.heartbeat.lastSeen) : null} />
          <Line k={t.signature} v={t.signatureValue} />
        </dl>
        <VerifyButton deviceId={latest?.deviceId} />
        <div className="mt-5 border-t border-line pt-4"><LiveFeed /></div>
      </div>
    </aside>
  );
}

/** Re-runs the latest heartbeat's signature check against the precompile, from the visitor's browser. */
function VerifyButton({ deviceId }: { deviceId?: string }) {
  const events = useEventIndex();
  const [state, setState] = useState<{ status: "idle" | "busy" } | { status: "done"; check: HeartbeatCheck } | { status: "error"; message: string }>({ status: "idle" });
  const beat = deviceId ? events.data?.heartbeats.filter((h) => h.deviceId.toLowerCase() === deviceId.toLowerCase()).at(-1) : undefined;
  const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;
  const t = useCopy(COPY).verify;

  async function run() {
    if (!beat) return;
    setState({ status: "busy" });
    try {
      setState({ status: "done", check: await verifyHeartbeat(beat.transactionHash, beat.loanId) });
    } catch (e) {
      setState({ status: "error", message: e instanceof Error ? e.message.split("\n")[0] ?? t.failed : t.failed });
    }
  }

  return (
    <div className="mt-5">
      <button
        type="button"
        onClick={run}
        disabled={!beat || state.status === "busy"}
        className="inline-flex h-10 w-full items-center justify-center rounded-full border border-ink text-sm font-semibold text-ink transition-colors hover:bg-ink hover:text-paper disabled:border-line-strong disabled:text-muted disabled:hover:bg-transparent"
      >
        {state.status === "busy" ? t.busy : beat ? t.check : t.loading}
      </button>
      {state.status === "done" && (
        <div className="screen-in mt-4 rounded-xl bg-sunken p-4 font-mono text-[11.5px] leading-relaxed text-ink-2" aria-live="polite">
          <p className="font-sans text-sm font-semibold text-ink">
            {state.check.valid ? t.valid : t.invalid}
          </p>
          <p className="mt-1 font-sans text-xs leading-relaxed text-ink-2">{t.explain}</p>
          <p className="mt-2">eth_call 0x…0100</p>
          <p>digest {short(state.check.digest)}</p>
          <p>r {short(state.check.r)} · s {short(state.check.s)}</p>
          <p className="font-semibold text-accent-ink">{t.returned(short(state.check.result))}</p>
          <p>{t.gas(state.check.gas.toLocaleString("en-US"))}</p>
          <p className="mt-2 font-sans text-xs text-muted">{t.footnote}</p>
        </div>
      )}
      {state.status === "error" && <p className="mt-3 text-sm text-danger">{state.message}</p>}
    </div>
  );
}

function Line({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-dashed border-line pb-2.5 last:border-0">
      <dt className="text-muted">{k}</dt>
      <dd className={`text-right text-ink ${mono ? "font-mono text-[12.5px]" : ""}`}>{v ?? <span className="skeleton inline-block w-24">…</span>}</dd>
    </div>
  );
}

function Stat({ label, value, unit, hint }: { label: string; value: string | null; unit?: string; hint?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-serif text-3xl text-ink">
        {value === null ? <span className="skeleton inline-block w-20">…</span> : value}
        {unit && value !== null && <span className="ml-1 font-sans text-sm text-muted">{unit}</span>}
      </dd>
      {hint && <p className="mt-1 text-xs leading-snug text-muted">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- stack strip

export function StackStrip() {
  const t = useCopy(COPY);
  return (
    <div className="border-y border-line bg-surface/60 py-6">
      <Marquee
        className="text-2xl font-extrabold tracking-[-0.03em] text-ink-2 sm:text-3xl"
        items={t.stack}
      />
    </div>
  );
}

// ---------------------------------------------------------------- problem

export function Problem() {
  const ev = useEventIndex();
  const beats = (ev.data?.heartbeats ?? []).slice(-3).reverse();
  const t = useCopy(COPY).problem;
  const live: TermLine[] = [
    { text: "lockstep verify --all-devices", tone: "cmd" },
    ...(beats.length
      ? beats.flatMap((h) => [
          { text: t.device(h.deviceId.slice(0, 10), h.loanId, h.seq), tone: "plain" as const },
          { text: t.sigOk(formatInt(h.blockNumber)), tone: "ok" as const },
        ])
      : [{ text: t.reading, tone: "dim" as const }]),
    { text: t.done, tone: "ok" },
  ];
  const report: TermLine[] = [
    { text: "lender report --month=november", tone: "cmd" },
    { text: t.report[0], tone: "plain" },
    { text: t.report[1], tone: "plain" },
    { text: t.report[2], tone: "plain" },
    { text: t.report[3], tone: "dim" },
    { text: t.report[4], tone: "bad" },
  ];
  return (
    <section data-pose="wave" className="relative overflow-hidden py-24 lg:py-32">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <RiseHeading className="max-w-[18ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text={t.heading} />
        <TypeOn
          className="mt-6 max-w-[60ch] text-[19px] leading-relaxed text-ink-2"
          text={t.lede}
        />
        <div className="mt-14 grid gap-6 lg:grid-cols-2">
          <div>
            <p className="mb-3 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.1em] text-brand-ink">
              <span className="size-1.5 rounded-full bg-brand" /> {t.without}
            </p>
            <Terminal title={t.reportTitle} lines={report} />
          </div>
          <div>
            <p className="mb-3 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.1em] text-accent-ink">
              <span className="live-dot size-1.5 rounded-full bg-accent" /> {t.withLive}
            </p>
            <Terminal title="lockstep — avalanche fuji" lines={live} loop />
          </div>
        </div>
      </div>
    </section>
  );
}


// ---------------------------------------------------------------- rules

export function Rules() {
  const t = useCopy(COPY).rules;
  return (
    <section id="rules" data-pose="flip" className="relative scroll-mt-20 overflow-hidden border-y border-line py-24 lg:py-32">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <RiseHeading className="max-w-[16ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text={t.heading} />
        <TypeOn
          className="mt-6 max-w-[56ch] text-[19px] leading-relaxed text-ink-2"
          text={t.lede}
        />
        <div className="mt-14 grid gap-6 lg:grid-cols-2">
          <RulePanel title={t.neverTitle} tag={t.neverTag} items={t.never} tone="never" />
          <RulePanel title={t.alwaysTitle} tag={t.alwaysTag} items={t.always} tone="always" />
        </div>
      </div>
    </section>
  );
}

function RulePanel({ title, tag, items, tone }: { title: string; tag: string; items: Rule[]; tone: "never" | "always" }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const color = tone === "never" ? "var(--color-brand-ink)" : "var(--color-accent-ink)";
  return (
    <div ref={ref} className="rounded-3xl border border-white/10 bg-[#121212] p-3">
      <p className="flex items-center justify-between px-4 pb-3 pt-3">
        <span className="text-2xl font-black tracking-[-0.03em] text-ink">{title}</span>
        <span className="font-mono text-[11px] uppercase tracking-[0.1em]" style={{ color }}>{tag}</span>
      </p>
      <ul className="space-y-1.5">
        {items.map(([rule, how], i) => (
          <li
            key={rule}
            tabIndex={0}
            className="group rounded-2xl border border-transparent bg-white/[0.02] px-4 py-4 outline-none transition-[background-color,border-color,opacity,transform] duration-500 hover:border-white/10 hover:bg-white/[0.05] focus-visible:border-white/20"
            style={{ opacity: seen ? 1 : 0, transform: seen ? "none" : "translateX(-16px)", transitionDelay: seen ? `${i * 80}ms` : "0ms" }}
          >
            <div className="flex items-center gap-4">
              <span className="font-mono text-xs text-white/35">{String(i + 1).padStart(2, "0")}</span>
              <span className="grid size-7 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}>
                <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
                  {tone === "never" ? (
                    <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  ) : (
                    <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  )}
                </svg>
              </span>
              <span className="text-[18px] font-bold leading-snug tracking-[-0.01em] text-ink transition-transform duration-300 group-hover:translate-x-1">{rule}</span>
            </div>
            <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-500 ease-[cubic-bezier(.16,1,.3,1)] group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr]">
              <p className="overflow-hidden pl-[4.25rem] font-mono text-[12.5px] leading-relaxed text-white/60">
                <span className="block pt-2">{how}</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- avalanche

export function WhyAvalanche() {
  const [ref, seen] = useInView<HTMLDivElement>();
  const t = useCopy(COPY).avalanche;
  return (
    <section data-pose="mountain" className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-32">
      <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div>
          <RiseHeading className="max-w-[16ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text={t.heading} />
          <TypeOn className="mt-6 max-w-[54ch] text-[18px] leading-relaxed text-ink-2" text={t.lede} />
          <ul className="mt-6 space-y-2 text-[15px] text-ink-2">
            {t.bullets.map(([b, rest]) => (
              <li key={b}><strong className="font-semibold text-ink">{b}</strong>{rest}</li>
            ))}
          </ul>
          <p className="mt-5 text-sm text-muted">
            {SINGLE_CHAIN
              ? t.single
              : t.deviceChain(chains.device.chain.name, chains.device.chain.id)}
          </p>
        </div>
        <div ref={ref}>
          <ChainDiagram play={seen} />
        </div>
      </div>
    </section>
  );
}

/** C-Chain → ICM → device L1 → phone, with a message travelling the path. */
function ChainDiagram({ play }: { play: boolean }) {
  const icm = "M232 150 C 270 150, 290 150, 318 150";
  const read = "M548 150 C 570 150, 584 150, 604 150";
  const t = useCopy(COPY).avalanche;
  const node = (x: number, title: string, lines: string[], accent: string) => (
    <g>
      <rect x={x} y="60" width="230" height="180" rx="20" fill="var(--color-surface)" stroke="var(--color-line-strong)" />
      <rect x={x} y="60" width="230" height="8" rx="4" fill={accent} />
      <text x={x + 22} y="102" fontSize="17" fontWeight="600" fill="var(--color-ink)">{title}</text>
      {lines.map((l, i) => (
        <text key={l} x={x + 22} y={132 + i * 24} fontSize="14" fill="var(--color-ink-2)">{l}</text>
      ))}
    </g>
  );
  return (
    <svg viewBox="0 0 700 300" className="w-full" role="img" aria-label={t.aria}>
      <g fontFamily="var(--font-sans)">
        {node(2, "C-Chain", t.cLines, "var(--color-senior)")}
        {node(318, t.deviceL1, t.dLines, "var(--color-accent)")}

        <rect x="610" y="78" width="84" height="150" rx="16" fill="#2a2a2a" stroke="var(--color-line-strong)" />
        <rect x="619" y="92" width="66" height="112" rx="9" fill="var(--color-brand)" />
        <rect x="638" y="84" width="28" height="4" rx="2" fill="#3a3528" />
        <text x="652" y="262" fontSize="14" textAnchor="middle" fill="var(--color-ink-2)">{t.phone}</text>

        <path d={icm} fill="none" stroke="var(--color-senior)" strokeWidth="2.5" strokeDasharray="5 6" />
        <path d={read} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeDasharray="5 6" />
        <text x="275" y="40" fontSize="13" textAnchor="middle" fill="var(--color-muted)">ICM</text>
        <path d="M275 46v90" stroke="var(--color-line-strong)" strokeDasharray="2 4" />
        <text x="578" y="40" fontSize="13" textAnchor="middle" fill="var(--color-muted)">{t.readsLevel}</text>
        <path d="M578 46v90" stroke="var(--color-line-strong)" strokeDasharray="2 4" />

        {play && (
          <>
            <circle r="7" fill="var(--color-senior)">
              <animateMotion dur="2.4s" repeatCount="indefinite" path={icm} />
            </circle>
            <circle r="6" fill="var(--color-accent)">
              <animateMotion dur="2.4s" begin="1.2s" repeatCount="indefinite" path={read} />
            </circle>
          </>
        )}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- business

export function Business() {
  const t = useCopy(COPY).business;
  const fees = t.fees;
  return (
    <section data-pose="walk" className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div>
          <RiseHeading className="max-w-[16ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text={t.heading} />
          <TypeOn className="mt-6 max-w-[54ch] text-[18px] leading-relaxed text-ink-2" text={t.lede1} />
          <TypeOn className="mt-4 max-w-[54ch] text-[18px] leading-relaxed text-ink-2" text={t.lede2} />
        </div>
        <Reveal><dl className="grid gap-px self-start overflow-hidden rounded-2xl border border-line bg-line">
          {fees.map(([n, unit, body]) => (
            <div key={unit} className="group grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-4 bg-surface px-6 py-5 transition-colors hover:bg-sunken">
              <dt className="font-serif text-4xl text-ink transition-colors group-hover:text-brand-ink">{n}</dt>
              <dd>
                <p className="text-[15px] font-semibold text-ink">{unit}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">{body}</p>
              </dd>
            </div>
          ))}
        </dl></Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- proof

export function Proof() {
  const t = useCopy(COPY).proof;
  const { lang } = useLang();
  const tests: [string, string][] = [
    ["109", t.tests[0]],
    [String(deployedContracts.length), t.tests[1]],
    ["~31k", t.tests[2]],
    ["23", t.tests[3]],
  ];
  return (
    <section data-pose="bounce" className="border-t border-line bg-sunken/30">
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <RiseHeading className="max-w-[22ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text={t.heading} />
        <Reveal><dl className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {tests.map(([n, label]) => (
            <div key={label} className="border-t-2 border-ink pt-4">
              <dt className="font-serif text-6xl text-ink"><CountUp value={n} /></dt>
              <dd className="mt-2 text-[15px] leading-snug text-ink-2">{label}</dd>
            </div>
          ))}
        </dl></Reveal>
        <Reveal><div className="mt-14 overflow-hidden rounded-2xl border border-line bg-surface">
          <ul className="divide-y divide-line">
            {demoTransactions.map((tx) => (
              <li key={tx.txHash}>
                <a
                  href={chains[tx.chain].explorer.tx(tx.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center justify-between gap-6 px-5 py-3.5 transition-colors hover:bg-paper"
                >
                  <span className="text-[15px] text-ink">{chainLabel(tx.what, lang)}</span>
                  <span className="shrink-0 font-mono text-xs text-muted group-hover:text-ink"><Decode text={`${tx.txHash.slice(0, 10)}…`} ms={900} /></span>
                </a>
              </li>
            ))}
          </ul>
        </div></Reveal>
        <p className="mt-4 text-sm text-muted">{t.footnote}</p>
      </div>
    </section>
  );
}

/** Counts a stat up from zero the first time it scrolls into view; keeps any prefix like "~" and suffix like "k". */
function CountUp({ value }: { value: string }) {
  const m = value.match(/^(\D*)(\d+)(.*)$/);
  const [ref, seen] = useInView<HTMLSpanElement>();
  const target = m ? Number(m[2]) : 0;
  const shown = useTicker(seen ? target : 0, 1200) ?? 0;
  if (!m) return <span>{value}</span>;
  return (
    <span ref={ref}>
      {m[1]}
      {Math.round(shown)}
      {m[3]}
    </span>
  );
}

// ---------------------------------------------------------------- closing

/** The closing statement: one brand-red block with the mark, as loud as the page gets. */
export function Manifesto() {
  const t = useCopy(COPY).manifesto;
  return (
    <section data-pose="hide" className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <div className="relative overflow-hidden rounded-[28px] bg-brand px-8 py-14 text-white sm:px-14 sm:py-20">
        <LogoMark className="absolute -right-10 -top-6 h-[130%] w-auto opacity-[0.16]" color="#000" />
        <p className="relative text-[44px] font-extrabold leading-[0.98] tracking-[-0.045em] sm:text-[72px]">
          <span className="block">{t.a}</span>
          <span className="block text-[#0c0c0c]">{t.b}</span>
        </p>
        <div className="relative mt-10 flex flex-wrap items-center gap-4">
          <Link href="/pool" className="inline-flex h-12 items-center rounded-full bg-black px-6 text-[15px] font-semibold text-white transition-transform hover:-translate-y-0.5">
            {t.open}
          </Link>
          <span className="font-mono text-[13px] text-white/85">{t.live}</span>
        </div>
      </div>
    </section>
  );
}

export function Closing() {
  const t = useCopy(COPY).closing;
  const hrefs = ["/#top", "/pool", "/borrower"];
  const steps: [string, string, string][] = t.steps.map(([title, body], i) => [hrefs[i] ?? "/", title, body]);
  return (
    <section data-pose="wave" className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-28">
      <RiseHeading className="font-serif text-4xl text-ink sm:text-5xl" text={t.heading} />
      <Reveal><ol className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-3">
        {steps.map(([href, title, body], i) => (
          <li key={href} className="bg-surface">
            <Spotlight className="h-full">
            <Link href={href} className="group flex h-full flex-col p-7">
              <span className="font-serif text-3xl text-accent">{i + 1}</span>
              <span className="mt-4 flex items-center justify-between gap-3 text-lg font-semibold text-ink">
                {title}
                <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-1 group-hover:text-ink" aria-hidden>
                  <path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="mt-2 text-[16.5px] leading-relaxed text-ink-2">{body}</span>
            </Link>
            </Spotlight>
          </li>
        ))}
      </ol></Reveal>
      <p className="mt-6 text-sm text-muted">
        {t.also.pre}<Link href="/invest" className="underline underline-offset-2 hover:text-ink">{t.also.invest}</Link>{t.also.a}
        <Link href="/devices" className="underline underline-offset-2 hover:text-ink">{t.also.devices}</Link>{t.also.b}
        <Link href="/how-it-works" className="underline underline-offset-2 hover:text-ink">{t.also.how}</Link>{t.also.c}
      </p>
    </section>
  );
}
