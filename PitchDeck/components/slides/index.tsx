import type { SlideMeta } from "@/components/presentation/presentation";
import CoverSlide from "./01-cover";
import ProblemSlide from "./02-problem";
import InsightSlide from "./03-insight";
import SolutionSlide from "./04-solution";
import HowItWorksSlide from "./05-how-it-works";
import WorkedExampleSlide from "./06-worked-example";
import WhatsBuiltSlide from "./07-whats-built";
import TechnologySlide from "./08-technology";
import PrinciplesSlide from "./09-principles";
import TeamSlide from "./10-team";
import RoadmapSlide from "./11-roadmap";
import ClosingSlide from "./12-closing";

export const slideIds = [
  "cover",
  "problem",
  "insight",
  "solution",
  "how-it-works",
  "worked-example",
  "whats-built",
  "technology",
  "principles",
  "team",
  "roadmap",
  "closing",
] as const;

export const slides: SlideMeta[] = [
  { id: "cover", num: "01", title: "Cover", component: () => <CoverSlide /> },
  { id: "problem", num: "02", title: "The Problem", component: () => <ProblemSlide /> },
  { id: "insight", num: "03", title: "The Insight", component: () => <InsightSlide /> },
  { id: "solution", num: "04", title: "The Solution", component: () => <SolutionSlide /> },
  { id: "how-it-works", num: "05", title: "How It Works", component: () => <HowItWorksSlide /> },
  { id: "worked-example", num: "06", title: "A Worked Example", component: () => <WorkedExampleSlide /> },
  { id: "whats-built", num: "07", title: "What’s Built", component: () => <WhatsBuiltSlide /> },
  { id: "technology", num: "08", title: "Technology", component: () => <TechnologySlide /> },
  { id: "principles", num: "09", title: "Principles", component: () => <PrinciplesSlide /> },
  { id: "team", num: "10", title: "The Team", component: () => <TeamSlide /> },
  { id: "roadmap", num: "11", title: "Roadmap", component: () => <RoadmapSlide /> },
  { id: "closing", num: "12", title: "Closing", component: () => <ClosingSlide /> },
];
