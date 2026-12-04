import { Intro } from "@/components/Intro";
import { KineticBand } from "@/components/KineticBand";
import { LogoStage } from "@/components/LogoStage";
import { LadderPlayground } from "@/components/story/LadderPlayground";
import { PhoneStory } from "@/components/story/PhoneStory";
import { Business, Closing, Hero, Manifesto, Problem, Proof, Rules, StackStrip, WhyAvalanche } from "@/components/story/Sections";
import type { Copy } from "@/i18n/lang";
import { getCopy } from "@/i18n/server";

const COPY: Copy<{ band1: string[]; band2: string[] }> = {
  en: { band1: ["Verify the phone", "Fund the loan", "Unlock on payment"], band2: ["No early lock", "No data wipe", "Emergency calls always"] },
  tr: { band1: ["Telefonu doğrula", "Krediyi fonla", "Ödeyince kilit açılır"], band2: ["Erken kilit yok", "Veri silme yok", "Acil arama her zaman"] },
};

/** The story: what LOCKSTEP is, one loan end to end on a scroll-driven phone, the rules, and the live proof. */
export default async function StoryPage() {
  const t = await getCopy(COPY);
  return (
    <main id="top">
      <Intro />
      <LogoStage />
      <Hero />
      <StackStrip />
      <Problem />
      <KineticBand words={t.band1} />
      <PhoneStory />
      <Rules />
      <LadderPlayground />
      <WhyAvalanche />
      <Business />
      <Proof />
      <KineticBand words={t.band2} reverse />
      <Manifesto />
      <Closing />
    </main>
  );
}
