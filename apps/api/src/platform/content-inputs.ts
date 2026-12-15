import { z } from "zod";
import {
  TALENT_SORT_COLUMNS,
  TALENT_STATUS_FILTERS,
} from "@services/talent/types";

export const documentChanges = z
  .strictObject({
    name: z.string(),
    description: z.string().nullable(),
    category: z.string().nullable(),
    tags: z.string().nullable(),
    isPublic: z.boolean(),
  })
  .partial();
export const projectChanges = z
  .strictObject({
    title: z.string(),
    description: z.string(),
    githubRepo: z.string(),
    intent: z.string(),
    benefitToFortWorth: z.string(),
    tags: z.string().nullable(),
    status: z.string(),
  })
  .partial();
const bountyFields = z
  .strictObject({
    title: z.string().nullable(),
    problemStatement: z.string().nullable(),
    useCase: z.string().nullable(),
    currentState: z.string().nullable(),
    commonToolsUsed: z.string().nullable(),
    desiredOutcome: z.string().nullable(),
    technicalRequirements: z.json(),
    constraints: z.string().nullable(),
    deliverables: z.string().nullable(),
    category: z.string().nullable(),
    bountyAmount: z
      .union([z.number().int(), z.string().regex(/^\d*$/)])
      .nullable(),
    bountyType: z.string().nullable(),
    deadline: z.union([z.string(), z.date()]).nullable(),
    tags: z.string().nullable(),
    organizationType: z.string().nullable(),
    organizationName: z.string().nullable(),
    organizationContact: z.string().nullable(),
    organizationWebsite: z.string().nullable(),
    organizationSize: z.string().nullable(),
    organizationIndustry: z.string().nullable(),
    organizationAddress: z.string().nullable(),
    organizationCity: z.string().nullable(),
    organizationState: z.string().nullable(),
    organizationZip: z.string().nullable(),
    sponsorFirstName: z.string().nullable(),
    sponsorLastName: z.string().nullable(),
    sponsorEmail: z.string().nullable(),
    sponsorPhone: z.string().nullable(),
    sponsorTitle: z.string().nullable(),
    sponsorDepartment: z.string().nullable(),
    sponsorLinkedIn: z.string().nullable(),
    isAnonymous: z.boolean(),
  })
  .partial();
export const bountyInput = bountyFields.extend({
  title: z.string().trim().min(1),
});
export const bountyChanges = bountyFields.extend({
  status: z.string().optional(),
  screeningNotes: z.string().nullable().optional(),
});
export const talentParams = z
  .strictObject({
    search: z.string(),
    status: z.enum(TALENT_STATUS_FILTERS),
    interests: z.array(z.string()),
    preferences: z.array(z.string()),
    sort: z.enum(TALENT_SORT_COLUMNS),
    dir: z.enum(["asc", "desc"]),
    page: z.number(),
    pageSize: z.number(),
  })
  .partial();
