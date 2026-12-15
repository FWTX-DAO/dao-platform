export const TALENT_INPUT_RULES = {
  fullName: { label: "Full name", required: true, minLength: 2, maxLength: 120 },
  email: { label: "Email address", required: true, minLength: 3, maxLength: 254 },
  phone: { label: "Phone number", required: false, minLength: 7, maxLength: 40 },
  location: { label: "Location", required: true, minLength: 2, maxLength: 160 },
  currentWork: { label: "Current work", required: true, minLength: 2, maxLength: 600 },
  skills: { label: "Skills", required: true, minLength: 2, maxLength: 1000 },
  githubUrl: { label: "GitHub", required: true, minLength: 1, maxLength: 500 },
  linkedinUrl: { label: "LinkedIn", required: false, minLength: 1, maxLength: 500 },
  xUrl: { label: "X", required: false, minLength: 1, maxLength: 500 },
  instagramUrl: { label: "Instagram", required: false, minLength: 1, maxLength: 500 },
  portfolioUrl: { label: "Portfolio", required: false, minLength: 1, maxLength: 500 },
  whatDoYouWantToBuild: { label: "What you want to build", required: true, minLength: 10, maxLength: 2000 },
  vision25Years: { label: "Your 25-year vision", required: true, minLength: 10, maxLength: 2000 },
  anythingElse: { label: "Anything else", required: false, minLength: 1, maxLength: 2000 },
} as const;

export type TalentInputName = keyof typeof TALENT_INPUT_RULES;

const SOCIAL_PROFILE_RULES = {
  githubUrl: { hosts: ["github.com"], profilePath: true },
  linkedinUrl: { hosts: ["linkedin.com"], profilePath: true },
  xUrl: { hosts: ["x.com", "twitter.com"], profilePath: true },
  instagramUrl: { hosts: ["instagram.com"], profilePath: true },
  portfolioUrl: { hosts: null, profilePath: false },
} as const satisfies Record<string, { hosts: readonly string[] | null; profilePath: boolean }>;

export const SOCIAL_PROFILE_NAMES = Object.keys(SOCIAL_PROFILE_RULES) as Array<keyof typeof SOCIAL_PROFILE_RULES>;

function isValidEmail(value: string) {
  const parts = value.split("@");
  if (parts.length !== 2) return false;

  const [local, domain] = parts;
  if (!local || !domain || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }
  if (!/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;
  return labels.every((label) => (
    label.length > 0
    && label.length <= 63
    && /^[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i.test(label)
  ));
}

function isValidPhone(value: string) {
  const compact = value.trim();
  if (!/^\+?[0-9().\-\s]+(?:\s*(?:x|ext\.?|extension)\s*\d{1,6})?$/i.test(compact)) return false;

  const mainNumber = compact.replace(/\s*(?:x|ext\.?|extension)\s*\d{1,6}$/i, "");
  const digitCount = mainNumber.replace(/\D/g, "").length;
  return digitCount >= 7 && digitCount <= 15;
}

function socialProfileError(name: keyof typeof SOCIAL_PROFILE_RULES, value: string) {
  const rule = SOCIAL_PROFILE_RULES[name];
  const label = TALENT_INPUT_RULES[name].label;

  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    const validProtocol = url.protocol === "https:" || url.protocol === "http:";
    const validHost = rule.hosts === null || (rule.hosts as readonly string[]).includes(hostname);
    const hasProfilePath = !rule.profilePath || url.pathname.split("/").some(Boolean);
    const hasCredentials = Boolean(url.username || url.password);

    if (validProtocol && validHost && hasProfilePath && !hasCredentials) return null;
  } catch {
    // Return the platform-specific message below.
  }

  return name === "portfolioUrl"
    ? "Enter a valid portfolio URL beginning with http:// or https://."
    : `Enter a valid ${label} profile URL.`;
}

export function validateTalentInput(name: TalentInputName, rawValue: string) {
  const rule = TALENT_INPUT_RULES[name];
  const value = rawValue.trim();

  if (!value) return rule.required ? `${rule.label} is required.` : null;
  if (value.length > rule.maxLength) return `${rule.label} must be ${rule.maxLength} characters or fewer.`;

  if (name === "email" && !isValidEmail(value)) return "Enter a valid email address.";
  if (name === "phone" && !isValidPhone(value)) return "Enter a valid phone number with 7 to 15 digits.";
  if (name in SOCIAL_PROFILE_RULES) {
    return socialProfileError(name as keyof typeof SOCIAL_PROFILE_RULES, value);
  }
  if (value.length < rule.minLength) return `${rule.label} is too short.`;

  return null;
}

export function questionnaireItemForInput(name: TalentInputName) {
  return SOCIAL_PROFILE_NAMES.includes(name as keyof typeof SOCIAL_PROFILE_RULES) ? "githubUrl" : name;
}
