import { boardSnapshot } from "./work";
import { courseSummary } from "./learning";

export const boardFixture = boardSnapshot.parse({
  board: {
    id: "board-ops",
    slug: "dao-ops",
    name: "DAO Ops",
    description: "Operations for the DAO",
    role: "contributor",
  },
  memberId: "member-fixture",
  members: [{ id: "member-fixture", name: "DAO member" }],
  courses: [],
  sequence: "1",
  tasks: [
    {
      id: "task-fixture",
      boardId: "board-ops",
      creatorMemberId: "member-fixture",
      ownerMemberId: "member-fixture",
      status: "backlog",
      title: "Prepare the roundtable agenda",
      description: "",
      acceptanceCriteria: "",
      priority: "normal",
      labels: ["roundtable"],
      dueAt: null,
      requiredCourseId: null,
      agentEligible: false,
      openForClaim: false,
      rewardPoints: 0,
      skillSlugs: [],
      version: 1,
      position: "1024",
    },
  ],
});

export const courseFixture = courseSummary.parse({
  id: "course-fixture",
  slug: "ai-agents-terminal",
  title: "AI Agents in the Terminal",
  summary: "Submit a tested repository change for review.",
  tier: "free",
  points: 25,
  locked: false,
  enrolled: false,
  completed: false,
  completedLessons: 0,
  totalLessons: 8,
  resumeLesson: null,
});
