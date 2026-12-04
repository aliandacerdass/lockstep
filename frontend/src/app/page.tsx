import { Intro } from "@/components/Intro";
import { KineticBand } from "@/components/KineticBand";
import { LogoStage } from "@/components/LogoStage";
import { LadderPlayground } from "@/components/story/LadderPlayground";
import { PhoneStory } from "@/components/story/PhoneStory";
import { Business, Closing, Hero, Manifesto, Problem, Proof, Rules, StackStrip, WhyAvalanche } from "@/components/story/Sections";

/** The story: what LOCKSTEP is, one loan end to end on a scroll-driven phone, the rules, and the live proof. */
export default function StoryPage() {
  return (
    <main id="top">
      <Intro />
      <LogoStage />
      <Hero />
      <StackStrip />
      <Problem />
      <KineticBand words={["Verify the phone", "Fund the loan", "Unlock on payment"]} />
      <PhoneStory />
      <Rules />
      <LadderPlayground />
      <WhyAvalanche />
      <Business />
      <Proof />
      <KineticBand words={["No early lock", "No data wipe", "Emergency calls always"]} reverse />
      <Manifesto />
      <Closing />
    </main>
  );
}
