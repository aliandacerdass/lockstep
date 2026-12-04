import { LadderPlayground } from "@/components/story/LadderPlayground";
import { PhoneStory } from "@/components/story/PhoneStory";
import { Business, Closing, Hero, Manifesto, Problem, Proof, Rules, StackStrip, WhyAvalanche } from "@/components/story/Sections";

/** The story: what LOCKSTEP is, one loan end to end on a scroll-driven phone, the rules, and the live proof. */
export default function StoryPage() {
  return (
    <main id="top">
      <Hero />
      <StackStrip />
      <Problem />
      <PhoneStory />
      <Rules />
      <LadderPlayground />
      <WhyAvalanche />
      <Business />
      <Proof />
      <Manifesto />
      <Closing />
    </main>
  );
}
