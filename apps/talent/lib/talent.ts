import { z } from "zod";
import { type TalentInputName, validateTalentInput } from "./talent-validation";

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const validatedInput = (name: TalentInputName) =>
  z.preprocess(
    (value) => (value == null ? "" : value),
    z.string().trim().superRefine((value, context) => {
      const message = validateTalentInput(name, value);
      if (message) context.addIssue({ code: "custom", message });
    }),
  );

const optionalValidatedInput = (name: TalentInputName) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    validatedInput(name).optional(),
  );

export const talentSubmissionSchema = z.object({
  fullName: validatedInput("fullName"),
  email: validatedInput("email").transform((value) => value.toLowerCase()),
  phone: optionalValidatedInput("phone"),
  location: validatedInput("location"),
  currentWork: validatedInput("currentWork"),
  skills: validatedInput("skills"),
  opportunityInterests: z.array(z.enum(["full-time", "contract", "cofounding", "advising", "volunteering", "collaboration"])).min(1).max(6),
  workPreferences: z.array(z.enum(["in-person", "hybrid", "remote", "fort-worth-first"])).max(4),
  githubUrl: validatedInput("githubUrl"),
  linkedinUrl: optionalValidatedInput("linkedinUrl"),
  xUrl: optionalValidatedInput("xUrl"),
  instagramUrl: optionalValidatedInput("instagramUrl"),
  portfolioUrl: optionalValidatedInput("portfolioUrl"),
  whatDoYouWantToBuild: validatedInput("whatDoYouWantToBuild"),
  vision25Years: validatedInput("vision25Years"),
  anythingElse: optionalValidatedInput("anythingElse"),
  consent: z.literal(true),
  website: optionalText(200),
  turnstileToken: z.string().min(1).max(2048),
});

export function splitSkills(value: string) {
  return [...new Set(value.split(",").map((skill) => skill.trim()).filter(Boolean))].slice(0, 40);
}

export type TalentSubmission = z.infer<typeof talentSubmissionSchema>;
