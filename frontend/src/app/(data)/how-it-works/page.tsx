import { chainLabel } from "@/i18n/chainLabels";
import type { Metadata } from "next";
import { AddressLink, ExtLink, MockBadge, TxLink } from "@/components/ui";
import { demoTransactions, deployedContracts, explorerFor } from "@/config/contracts";
import type { Copy } from "@/i18n/lang";
import { getCopy, getLang } from "@/i18n/server";

type Rule = { rule: string; code: string };
type Mock = { what: string; why: string; production: string };
type Arch = { title: string; sub: string; items: string[] };

const COPY: Copy<{
  meta: string;
  title: string;
  intro: string;
  architecture: string;
  target: string;
  rulesTitle: string;
  rules: Rule[];
  failOpenLead: string;
  failOpenRest: string;
  mockedTitle: string;
  mockHead: [string, string, string];
  mocks: Mock[];
  realOnFuji: string;
  contractsTitle: string;
  contractsHead: [string, string, string, string];
  demoTitle: string;
  money: Arch;
  device: Arch;
  phone: Arch;
  arrowIcm: string;
  arrowPhone: string;
}> = {
  en: {
    meta: "How it works",
    title: "How it works",
    intro:
      "Pay-as-you-go phone lenders already use a remote lock as their collateral. Their investors cannot see whether the phones exist or whether the lock is enforced. LOCKSTEP puts that evidence on Avalanche: each phone signs a daily heartbeat with a key in its secure hardware, the lock level is computed by contract, and investor money flows through a senior/junior pool. LOCKSTEP does not lend; it is the funding and evidence rail beneath a licensed lender.",
    architecture: "Architecture",
    target:
      "Target: the device contracts run on LOCKSTEP's own Avalanche L1 and the pool sends payment messages over ICM (Teleporter). Today the device contracts are deployed on Fuji C-Chain and a LocalNotifier delivers the same messages on the same chain; LockRegistry handles both paths with one code path.",
    rulesTitle: "Consumer rules enforced in code",
    rules: [
      { rule: "Only the financed device, only for that device's loan.", code: "One device binds to one loan (DeviceRegistry.bind); lockLevel reads only that loan." },
      { rule: "Restriction is gradual: notice, then partial, then full.", code: "Timings live in a lock profile fixed per loan at origination; profiles can never be edited." },
      { rule: "Emergency calls, incoming calls and SMS, government alerts and the payment app always work.", code: "Partial restriction limits apps only; the kiosk keeps the emergency dialer and Pay now." },
      { rule: "Unlock within 1 hour of payment.", code: "LockRegistry emits LateUnlock(loanId, delay) when a payment message lands after the 1-hour window." },
      { rule: "No personal data.", code: "No contacts, media or location permissions; only salted hashes on chain; a new key per loan." },
      { rule: "Cost caps at origination.", code: "originate reverts if total interest > principal or APR > the rate cap; the fee is fixed at deploy." },
      { rule: "When the loan closes, the lock is gone for good.", code: "closed is terminal; the device is released and lockLevel returns 0 forever." },
      { rule: "A dispute freezes the lock.", code: "openDispute sets level 0 for up to 7 days, at most 2 disputes per loan." },
    ],
    failOpenLead: "Fail-open: the phone reads both the device-chain lock level and the pool's",
    failOpenRest:
      ", and unlocks if either says paid. The lock is a 72-hour lease. An emergency role can unlock every loan but can never lock anyone. No data is ever wiped.",
    mockedTitle: "What is mocked",
    mockHead: ["Mock", "In the demo", "In production"],
    mocks: [
      { what: "Mobile money → USDC", why: "No live M-Pesa rail in the demo; the Pay button sends test USDC directly.", production: "Kotani Pay or Fonbnk on-ramp" },
      { what: "KYC provider", why: "The InvestorRegistry contract is real; an admin sets tiers by hand.", production: "Licensed KYC/KYB provider" },
      { what: "Time scale", why: "The DEMO lock profile treats 1 day as 30 seconds. Same contract logic.", production: "Real profile timings (e.g. KE-PAYGO: partial +3 days, full +7 days)" },
      { what: "Repossessed device resale value", why: "Entered as a parameter in the stress test (default 30%).", production: "Refurbished-phone marketplace data" },
    ],
    realOnFuji:
      "Real on Fuji: the P-256 signature check, the pool, both tranches, the lock ladder and the payment-to-unlock message flow. The demo phone key is a software stand-in enrolled without hardware attestation.",
    contractsTitle: "Verified contracts on Fuji",
    contractsHead: ["Contract", "Role", "Address", "Deploy tx"],
    demoTitle: "Demo transactions",
    money: { title: "C-Chain", sub: "Money: USDC", items: ["LockstepPool + LoanNFT", "SeniorVault / JuniorVault", "InvestorRegistry, OriginatorRegistry"] },
    device: { title: "Device chain", sub: "Own Avalanche L1 (now: Fuji C-Chain fallback)", items: ["DeviceRegistry", "HeartbeatHub (precompile 0x0100)", "LockRegistry → lockLevel"] },
    phone: { title: "Phone", sub: "Android Device Owner app", items: ["P-256 key in StrongBox/TEE", "signs daily heartbeat", "applies lock level"] },
    arrowIcm: "ICM / Teleporter: payment, close, dispute",
    arrowPhone: "phone reads its level; heartbeats come back via the relayer",
  },
  tr: {
    meta: "Nasıl çalışır",
    title: "Nasıl çalışır",
    intro:
      "Kullandıkça öde telefon kredisi verenler, uzaktan kilidi zaten teminat olarak kullanıyor. Yatırımcıları ise telefonların gerçekten var olup olmadığını ya da kilidin uygulanıp uygulanmadığını göremiyor. LOCKSTEP bu kanıtı Avalanche'a taşır: her telefon, güvenli donanımındaki bir anahtarla günlük bir sinyal imzalar; kilit seviyesi sözleşme tarafından hesaplanır; yatırımcı parası kıdemli/ast dilimli bir havuzdan akar. LOCKSTEP kredi vermez; lisanslı bir kredi verenin altındaki fonlama ve kanıt altyapısıdır.",
    architecture: "Mimari",
    target:
      "Hedef: cihaz sözleşmeleri LOCKSTEP'in kendi Avalanche L1'inde çalışır ve havuz ödeme mesajlarını ICM (Teleporter) üzerinden gönderir. Bugün cihaz sözleşmeleri Fuji C-Chain'de kurulu ve aynı mesajları aynı zincirde bir LocalNotifier iletiyor; LockRegistry iki yolu da tek bir kod yoluyla işler.",
    rulesTitle: "Kodla uygulanan tüketici kuralları",
    rules: [
      { rule: "Yalnızca finanse edilen cihaz, yalnızca o cihazın kredisi için.", code: "Bir cihaz tek bir krediye bağlanır (DeviceRegistry.bind); lockLevel yalnızca o krediyi okur." },
      { rule: "Kısıtlama kademelidir: önce uyarı, sonra kısmi, sonra tam.", code: "Süreler, kredi açılışında sabitlenen bir kilit profilinde tutulur; profiller asla değiştirilemez." },
      { rule: "Acil aramalar, gelen arama ve SMS'ler, resmi uyarılar ve ödeme uygulaması her zaman çalışır.", code: "Kısmi kısıtlama yalnızca uygulamaları sınırlar; kiosk, acil arama tuşlarını ve Şimdi öde düğmesini açık tutar." },
      { rule: "Ödemeden sonra en geç 1 saat içinde kilit açılır.", code: "Bir ödeme mesajı 1 saatlik süreden sonra ulaşırsa LockRegistry LateUnlock(loanId, delay) yayar." },
      { rule: "Kişisel veri yok.", code: "Rehber, medya veya konum izni yok; zincirde yalnızca tuzlanmış hash'ler var; her kredi için yeni bir anahtar." },
      { rule: "Kredi açılışında maliyet sınırları.", code: "Toplam faiz > anapara veya APR > faiz sınırı ise originate geri döner; ücret kurulumda sabitlenir." },
      { rule: "Kredi kapandığında kilit kalıcı olarak kalkar.", code: "closed son durumdur; cihaz serbest bırakılır ve lockLevel sonsuza dek 0 döner." },
      { rule: "İtiraz kilidi dondurur.", code: "openDispute seviyeyi 7 güne kadar 0'a çeker; kredi başına en fazla 2 itiraz." },
    ],
    failOpenLead: "Arızada açık: telefon hem cihaz zincirindeki kilit seviyesini hem de havuzun",
    failOpenRest:
      " değerini okur ve ikisinden biri ödendi diyorsa kilidi açar. Kilit 72 saatlik bir kiralamadır. Acil durum rolü tüm kredilerin kilidini açabilir ama kimseyi kilitleyemez. Hiçbir veri silinmez.",
    mockedTitle: "Neler simüle ediliyor",
    mockHead: ["Simülasyon", "Demoda", "Üretimde"],
    mocks: [
      { what: "Mobil para → USDC", why: "Demoda canlı bir M-Pesa altyapısı yok; Öde düğmesi doğrudan test USDC'si gönderir.", production: "Kotani Pay veya Fonbnk on-ramp" },
      { what: "KYC sağlayıcısı", why: "InvestorRegistry sözleşmesi gerçek; seviyeleri bir yönetici elle belirler.", production: "Lisanslı KYC/KYB sağlayıcısı" },
      { what: "Zaman ölçeği", why: "DEMO kilit profili 1 günü 30 saniye sayar. Sözleşme mantığı aynıdır.", production: "Gerçek profil süreleri (ör. KE-PAYGO: kısmi +3 gün, tam +7 gün)" },
      { what: "Geri alınan cihazın yeniden satış değeri", why: "Stres testinde parametre olarak girilir (varsayılan %30).", production: "Yenilenmiş telefon pazarı verileri" },
    ],
    realOnFuji:
      "Fuji'de gerçek olanlar: P-256 imza doğrulaması, havuz, iki dilim, kilit merdiveni ve ödemeden kilit açmaya mesaj akışı. Demo telefonun anahtarı, donanım doğrulaması olmadan kaydedilmiş bir yazılım yedeğidir.",
    contractsTitle: "Fuji'de doğrulanmış sözleşmeler",
    contractsHead: ["Sözleşme", "Rol", "Adres", "Kurulum işlemi"],
    demoTitle: "Demo işlemleri",
    money: { title: "C-Chain", sub: "Para: USDC", items: ["LockstepPool + LoanNFT", "SeniorVault / JuniorVault", "InvestorRegistry, OriginatorRegistry"] },
    device: { title: "Cihaz zinciri", sub: "Kendi Avalanche L1'i (şimdilik: Fuji C-Chain yedeği)", items: ["DeviceRegistry", "HeartbeatHub (precompile 0x0100)", "LockRegistry → lockLevel"] },
    phone: { title: "Telefon", sub: "Android Device Owner uygulaması", items: ["StrongBox/TEE içinde P-256 anahtarı", "günlük sinyal imzalar", "kilit seviyesini uygular"] },
    arrowIcm: "ICM / Teleporter: ödeme, kapanış, itiraz",
    arrowPhone: "telefon seviyesini okur; sinyaller relayer üzerinden geri gelir",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getCopy(COPY);
  return { title: t.meta };
}

export default async function HowItWorksPage() {
  const t = await getCopy(COPY);
  const lang = await getLang();
  return (
    <div className="space-y-14">
      <header className="max-w-2xl">
        <h1 className="font-serif text-4xl tracking-[-0.01em] text-ink sm:text-5xl">{t.title}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          {t.intro}
        </p>
      </header>

      <section>
        <h2 className="text-lg font-semibold text-ink">{t.architecture}</h2>
        <Architecture t={t} />
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
          {t.target}
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-ink">{t.rulesTitle}</h2>
        <ol className="mt-4 grid gap-x-10 gap-y-5 md:grid-cols-2">
          {t.rules.map((r, i) => (
            <li key={r.rule} className="grid grid-cols-[2rem_1fr] gap-x-2">
              <span className="font-serif text-2xl leading-none text-accent">{i + 1}</span>
              <div>
                <p className="text-[15px] font-medium text-ink">{r.rule}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{r.code}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-6 max-w-2xl rounded-md border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-ink-2">
          {t.failOpenLead} <code className="font-mono text-[13px]">paidUntil</code>{t.failOpenRest}
        </p>
      </section>

      <section>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
          {t.mockedTitle} <MockBadge />
        </h2>
        <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-medium">{t.mockHead[0]}</th>
                <th className="px-4 py-2.5 font-medium">{t.mockHead[1]}</th>
                <th className="px-4 py-2.5 font-medium">{t.mockHead[2]}</th>
              </tr>
            </thead>
            <tbody>
              {t.mocks.map((m) => (
                <tr key={m.what} className="border-b border-line/70 align-top last:border-b-0">
                  <td className="px-4 py-3 font-medium text-ink">{m.what}</td>
                  <td className="px-4 py-3 text-ink-2">{m.why}</td>
                  <td className="px-4 py-3 text-muted">{m.production}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">
          {t.realOnFuji}
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-ink">{t.contractsTitle}</h2>
        <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-medium">{t.contractsHead[0]}</th>
                <th className="px-4 py-2.5 font-medium">{t.contractsHead[1]}</th>
                <th className="px-4 py-2.5 font-medium">{t.contractsHead[2]}</th>
                <th className="px-4 py-2.5 font-medium">{t.contractsHead[3]}</th>
              </tr>
            </thead>
            <tbody>
              {deployedContracts.map((c) => (
                <tr key={c.name} className="border-b border-line/70 align-top last:border-b-0">
                  <td className="px-4 py-3 font-medium text-ink">
                    <ExtLink href={`${explorerFor(c.address).address(c.address)}#code`}>{c.name}</ExtLink>
                  </td>
                  <td className="px-4 py-3 text-ink-2">{chainLabel(c.role, lang)}</td>
                  <td className="whitespace-nowrap px-4 py-3"><AddressLink address={c.address} /></td>
                  <td className="whitespace-nowrap px-4 py-3"><TxLink hash={c.deployTx} chain={c.chain} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-ink">{t.demoTitle}</h2>
        <ol className="mt-4 space-y-2.5">
          {demoTransactions.map((d, i) => (
            <li key={d.txHash} className="grid grid-cols-[1.5rem_1fr] gap-x-2 text-sm sm:grid-cols-[1.5rem_1fr_auto]">
              <span className="text-muted">{i + 1}.</span>
              <span className="text-ink-2">{chainLabel(d.what, lang)}</span>
              <span className="col-start-2 sm:col-start-3"><TxLink hash={d.txHash} chain={d.chain} /></span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Box({ title, sub, items, tone = "plain" }: { title: string; sub: string; items?: string[]; tone?: "plain" | "accent" }) {
  return (
    <div className={`rounded-lg border px-4 py-3 ${tone === "accent" ? "border-accent/40 bg-accent-soft/50" : "border-line bg-surface"}`}>
      <p className="font-semibold text-ink">{title}</p>
      <p className="text-xs text-muted">{sub}</p>
      {items && (
        <ul className="mt-2 space-y-0.5 font-mono text-[12px] text-ink-2">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Arrow({ label, dir = "right" }: { label: string; dir?: "right" | "left" }) {
  return (
    <div className="flex flex-col items-center justify-center px-1 py-2 text-center lg:py-0">
      <span className="text-[11px] leading-tight text-muted">{label}</span>
      <svg viewBox="0 0 64 12" className={`mt-1 hidden h-3 w-16 lg:block ${dir === "left" ? "rotate-180" : ""}`} aria-hidden>
        <path d="M0 6h58M52 1l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-line-strong" />
      </svg>
      <svg viewBox="0 0 12 28" className={`mt-1 h-6 w-3 lg:hidden ${dir === "left" ? "rotate-180" : ""}`} aria-hidden>
        <path d="M6 0v22M1 17l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-line-strong" />
      </svg>
    </div>
  );
}

function Architecture({ t }: { t: (typeof COPY)["en"] }) {
  // Same order as the story page: money on C-Chain, phones' chain in the middle, the phone on the right.
  return (
    <div className="mt-4 grid items-stretch gap-1 lg:grid-cols-[1.3fr_auto_1.3fr_auto_1fr]">
      <Box
        title={t.money.title}
        sub={t.money.sub}
        items={t.money.items}
      />
      <Arrow label={t.arrowIcm} />
      <Box
        title={t.device.title}
        sub={t.device.sub}
        items={t.device.items}
        tone="accent"
      />
      <Arrow label={t.arrowPhone} />
      <Box title={t.phone.title} sub={t.phone.sub} items={t.phone.items} />
    </div>
  );
}
