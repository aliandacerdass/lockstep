import type { Lang } from "./lang";

/*
  Turkish for the human-readable labels stored in deployments/fuji.json (demo transactions and contract
  roles). The JSON stays the English source of truth; a label without a translation falls back to it.
*/
const TR: Record<string, string> = {
  "Junior (first-loss) tranche deposit, 200 USDC": "Ast dilime (ilk zarar) 200 USDC yatırma",
  "Senior tranche deposit, 600 USDC": "Kıdemli dilime 600 USDC yatırma",
  "Enroll device P-256 public key (software stand-in, no attestation)": "Cihazın P-256 açık anahtarının kaydı (yazılım ikamesi, attestation yok)",
  "Originate loan 1: 120 USDC phone paid straight to the distributor, DEMO lock profile": "1. kredinin açılışı: 120 USDC doğrudan distribütöre ödendi, DEMO kilit profili",
  "Device heartbeat verified onchain by the P-256 precompile": "Cihaz sinyali P-256 precompile ile zincirde doğrulandı",
  "Borrower pays the amount due; lock level 3 -> 0 (Unlocked)": "Borçlu ödenecek tutarı öder; kilit seviyesi 3 -> 0 (kilit açıldı)",
  "Relayer enrolls a second device key through /api/relay/enroll": "Relayer ikinci cihaz anahtarını /api/relay/enroll üzerinden kaydeder",
  "Originate loan 2 on the KE-PAYGO profile (daily instalments, partial lock after 3 days, full after 7)": "2. kredinin KE-PAYGO profiliyle açılışı (günlük taksit, 3 gün sonra kısmi, 7 gün sonra tam kilit)",
  "Device-signed P-256 heartbeat relayed through /api/relay/heartbeat": "Cihazın P-256 ile imzaladığı sinyal /api/relay/heartbeat üzerinden iletildi",
  "Anyone re-sends loan 2's state to the device chain (resync, repairs a lost notification)": "Herhangi biri 2. kredinin durumunu cihaz zincirine yeniden gönderir (resync, kaybolan bildirimi onarır)",
  "Device chain: enrolls hardware P-256 keys, blocks double financing": "Cihaz zinciri: donanım P-256 anahtarlarını kaydeder, çifte finansmanı engeller",
  "Device chain: verifies P-256 phone heartbeats and lock receipts (precompile 0x0100)": "Cihaz zinciri: telefon sinyallerini ve kilit makbuzlarını P-256 ile doğrular (precompile 0x0100)",
  "Device chain: receives pool notifications, computes lock levels, disputes, late unlocks, unlock-only emergency role": "Cihaz zinciri: havuz bildirimlerini alır; kilit seviyelerini, itirazları ve geç açılışları hesaplar; yalnızca kilit açabilen acil durum rolü",
  "KYC tiers and expiry for tranche investors": "Dilim yatırımcıları için KYC seviyeleri ve süreleri",
  "Lenders, distributors, per-lender limits, model price caps": "Kredi verenler, distribütörler, kredi veren başına limitler, model fiyat tavanları",
  "Loan book: originations, repayments, NAV, loss waterfall, notifications": "Kredi defteri: açılışlar, geri ödemeler, NAV, zarar şelalesi, bildirimler",
  "ERC-721 per loan, transferable only to pool or recovery address": "Kredi başına ERC-721; yalnızca havuza veya kurtarma adresine devredilebilir",
  "ERC-4626 senior tranche (KYC tier 1)": "ERC-4626 kıdemli dilim (KYC seviye 1)",
  "ERC-4626 junior first-loss tranche (KYC tier 2)": "ERC-4626 ast dilim, ilk zarar (KYC seviye 2)",
  "Same-chain notifier from pool to LockRegistry (L1 fallback mode)": "Havuzdan LockRegistry'ye aynı zincir bildiricisi (L1 yedek modu)",
};

export const chainLabel = (text: string, lang: Lang) => (lang === "tr" ? (TR[text] ?? text) : text);
