"use client";

import * as React from "react";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSkip,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire";
import { TurnstileWidget } from "@/components/turnstile-widget";
import {
  SOCIAL_PROFILE_NAMES,
  TALENT_INPUT_RULES,
  type TalentInputName,
  questionnaireItemForInput,
  validateTalentInput,
} from "@/lib/talent-validation";

const items = [
  {
    name: "fullName",
    required: true,
    title: "What should we call you?",
    description: "Use the name you want collaborators to know you by.",
    input: { label: "Full name", placeholder: "Your full name", autoComplete: "name" },
  },
  {
    name: "email",
    required: true,
    title: "What’s the best email to reach you?",
    description: "We’ll only use it for relevant talent-network follow-up.",
    input: { label: "Email address", placeholder: "you@example.com", autoComplete: "email", type: "email" },
  },
  {
    name: "phone",
    required: false,
    title: "Would you like to share a phone number?",
    description: "Optional. We’ll only use it for direct talent-network follow-up.",
    input: { label: "Phone number", placeholder: "(817) 555-0123", autoComplete: "tel", type: "tel" },
  },
  {
    name: "location",
    required: true,
    title: "Where are you based?",
    description: "City and state is perfect. You don’t need to share a street address.",
    input: { label: "Location", placeholder: "Fort Worth, Texas", autoComplete: "address-level2" },
  },
  {
    name: "currentWork",
    required: true,
    title: "What does your work look like today?",
    description: "Share your role, organization, craft, or the work you’re moving toward.",
    input: { label: "Current work", placeholder: "Product designer at…, independent builder, student…" },
  },
  {
    name: "skills",
    required: true,
    title: "What skills do you bring to the table?",
    description: "Separate skills with commas. Include technical, creative, operational, and community strengths.",
    input: { label: "Skills", placeholder: "Community organizing, data analysis, fundraising…" },
  },
  {
    name: "opportunityInterests",
    required: true,
    multiple: true,
    title: "What kinds of opportunities are you open to?",
    description: "Choose every option that fits right now.",
    choices: [
      { value: "full-time", label: "Full-time role", description: "Join a team for the long haul." },
      { value: "contract", label: "Contract or consulting", description: "Contribute specialized work." },
      { value: "cofounding", label: "Cofounding", description: "Build a venture from the ground up." },
      { value: "advising", label: "Advising or mentoring", description: "Share experience and perspective." },
      { value: "volunteering", label: "Civic volunteering", description: "Give time to a public-interest effort." },
      { value: "collaboration", label: "Project collaboration", description: "Make something with good people." },
    ],
  },
  {
    name: "workPreferences",
    required: false,
    multiple: true,
    title: "How do you prefer to work?",
    description: "Choose any that apply, or skip if you’re flexible.",
    choices: [
      { value: "in-person", label: "In person" },
      { value: "hybrid", label: "Hybrid" },
      { value: "remote", label: "Remote" },
      { value: "fort-worth-first", label: "Fort Worth–first projects" },
    ],
  },
  {
    name: "githubUrl",
    required: true,
    title: "Where can we find you online?",
    description: "GitHub is required. Add any other profiles you want collaborators to see.",
    socialProfiles: true,
  },
  {
    name: "whatDoYouWantToBuild",
    required: true,
    title: "What do you want to build?",
    description: "A company, a neighborhood institution, a creative practice, better infrastructure—tell us what pulls you forward.",
    input: { label: "What you want to build", placeholder: "I want to build…" },
  },
  {
    name: "vision25Years",
    required: true,
    title: "Where do you see yourself in 25 years?",
    description: "Think beyond your next job. What impact, life, or legacy would make you proud?",
    input: { label: "Your 25-year vision", placeholder: "Twenty-five years from now…" },
  },
  {
    name: "anythingElse",
    required: false,
    title: "What else should we know?",
    description: "Share context, a surprising strength, a cause you care about, or a question for us.",
    input: { label: "Anything else", placeholder: "One more thing…" },
  },
  {
    name: "consent",
    required: true,
    title: "Ready to join the network?",
    description: "Your contact details stay private. Fort Worth DAO Civic Lab may use this information to connect you with relevant people and opportunities. You can ask us to remove it at any time.",
    choices: [
      { value: "yes", label: "Yes, save my profile", description: "I consent to this information being stored and used as described." },
    ],
  },
] as const;

type SubmitState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "success" }
  | { status: "error"; message: string };

type SocialPlatform = "github" | "linkedin" | "x" | "instagram" | "portfolio";

function SocialIcon({ platform }: { platform: SocialPlatform }) {
  const commonProps = {
    "aria-hidden": true,
    className: "social-icon",
    fill: "none",
    focusable: false,
    viewBox: "0 0 24 24",
  } as const;

  if (platform === "github") {
    return (
      <svg {...commonProps}>
        <path d="M12 2.4a9.6 9.6 0 0 0-3 18.7c.48.09.66-.21.66-.46v-1.87c-2.69.58-3.26-1.14-3.26-1.14-.44-1.12-1.08-1.42-1.08-1.42-.88-.6.07-.59.07-.59.97.07 1.49 1 1.49 1 .87 1.48 2.27 1.05 2.83.8.09-.62.34-1.05.61-1.29-2.14-.24-4.4-1.07-4.4-4.75 0-1.05.38-1.91 1-2.58-.1-.24-.43-1.22.09-2.54 0 0 .81-.26 2.64.98A9.2 9.2 0 0 1 12 6.92a9.2 9.2 0 0 1 2.4.32c1.84-1.24 2.65-.98 2.65-.98.52 1.32.19 2.3.09 2.54.62.67 1 1.53 1 2.58 0 3.69-2.26 4.5-4.41 4.74.35.3.65.88.65 1.78v2.73c0 .25.18.55.67.46A9.6 9.6 0 0 0 12 2.4Z" fill="currentColor" />
      </svg>
    );
  }

  if (platform === "linkedin") {
    return (
      <svg {...commonProps}>
        <path d="M6.5 8.2V18M6.5 5.2v.1M10.5 18v-5.5a3.5 3.5 0 0 1 7 0V18M10.5 9.2V18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.2" />
      </svg>
    );
  }

  if (platform === "x") {
    return (
      <svg {...commonProps}>
        <path d="m5 4 14 16M19 4 5 20" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
      </svg>
    );
  }

  if (platform === "instagram") {
    return (
      <svg {...commonProps}>
        <rect height="16" rx="4" stroke="currentColor" strokeWidth="1.8" width="16" x="4" y="4" />
        <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17.4" cy="6.7" fill="currentColor" r="1" />
      </svg>
    );
  }

  return (
    <svg {...commonProps}>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.8 12h16.4M12 3.5c2.2 2.3 3.3 5.1 3.3 8.5S14.2 18.2 12 20.5M12 3.5C9.8 5.8 8.7 8.6 8.7 12s1.1 6.2 3.3 8.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
    </svg>
  );
}

const optionalSocialProfiles = [
  { name: "linkedinUrl", platform: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/username" },
  { name: "xUrl", platform: "x", label: "X", placeholder: "https://x.com/username" },
  { name: "instagramUrl", platform: "instagram", label: "Instagram", placeholder: "https://instagram.com/username" },
  { name: "portfolioUrl", platform: "portfolio", label: "Portfolio", placeholder: "https://your-site.com" },
] as const;

function isTalentInputName(value: string): value is TalentInputName {
  return value in TALENT_INPUT_RULES;
}

function findInput(form: HTMLFormElement, name: TalentInputName) {
  const namedInput = form.elements.namedItem(name);
  if (namedInput instanceof HTMLInputElement) return namedInput;
  return form.querySelector<HTMLInputElement>(`[data-validation-name="${name}"]`);
}

function validationNamesForItem(itemName: string): TalentInputName[] {
  if (itemName === "githubUrl") return [...SOCIAL_PROFILE_NAMES];
  return isTalentInputName(itemName) ? [itemName] : [];
}

function findItemValidationError(form: HTMLFormElement, itemName: string) {
  for (const name of validationNamesForItem(itemName)) {
    const input = findInput(form, name);
    if (!input) continue;

    input.removeAttribute("aria-invalid");
    const message = validateTalentInput(name, input.value);
    if (message) return { field: name, input, item: questionnaireItemForInput(name), message };
  }

  return null;
}

const validatedItemOrder = items.flatMap((item) => validationNamesForItem(item.name));

function findFirstValidationError(form: HTMLFormElement) {
  for (const name of validatedItemOrder) {
    const input = findInput(form, name);
    if (!input) continue;
    const message = validateTalentInput(name, input.value);
    if (message) return { field: name, input, item: questionnaireItemForInput(name), message };
  }
  return null;
}

type ValidationError = { field: TalentInputName; message: string };

function SocialProfilesFields({
  error,
  onEdit,
}: {
  error?: ValidationError;
  onEdit: React.FormEventHandler<HTMLInputElement>;
}) {
  return (
    <div className="social-fields">
      <div className="social-field">
        <label className="social-field-label" htmlFor="github-url">
          <SocialIcon platform="github" />
          <span>GitHub</span>
          <span className="social-field-status">required</span>
        </label>
        <QuestionnaireInput
          id="github-url"
          aria-label="GitHub profile URL"
          aria-describedby="githubUrl-error"
          aria-invalid={error?.field === "githubUrl" || undefined}
          autoCapitalize="none"
          autoComplete="url"
          className="social-profile-input"
          data-validation-name="githubUrl"
          inputMode="url"
          maxLength={TALENT_INPUT_RULES.githubUrl.maxLength}
          onChange={onEdit}
          placeholder="https://github.com/username"
          required
          spellCheck={false}
          type="url"
        />
      </div>
      {optionalSocialProfiles.map((profile) => (
        <div className="social-field" key={profile.name}>
          <label className="social-field-label" htmlFor={profile.name}>
            <SocialIcon platform={profile.platform} />
            <span>{profile.label}</span>
            <span className="social-field-status">optional</span>
          </label>
          <input
            id={profile.name}
            aria-label={`${profile.label} profile URL`}
            aria-describedby="githubUrl-error"
            aria-invalid={error?.field === profile.name || undefined}
            autoCapitalize="none"
            autoComplete="url"
            className="social-profile-input"
            data-validation-name={profile.name}
            inputMode="url"
            maxLength={TALENT_INPUT_RULES[profile.name].maxLength}
            name={profile.name}
            onInput={onEdit}
            placeholder={profile.placeholder}
            spellCheck={false}
            type="url"
          />
        </div>
      ))}
    </div>
  );
}

function getProfileConfigName(fullName: string) {
  const slug = fullName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

  return `${slug || "new-profile"}.conf`;
}

export function TalentQuestionnaire() {
  const formRef = React.useRef<HTMLFormElement>(null);
  const [activeItem, setActiveItem] = React.useState("fullName");
  const [fullName, setFullName] = React.useState("");
  const [submitState, setSubmitState] = React.useState<SubmitState>({ status: "idle" });
  const [validationErrors, setValidationErrors] = React.useState<Partial<Record<string, ValidationError>>>({});
  const [turnstileToken, setTurnstileToken] = React.useState("");
  const [turnstileResetVersion, setTurnstileResetVersion] = React.useState(0);

  function showValidationError(issue: NonNullable<ReturnType<typeof findFirstValidationError>>) {
    issue.input.setAttribute("aria-invalid", "true");
    setValidationErrors((current) => ({
      ...current,
      [issue.item]: { field: issue.field, message: issue.message },
    }));
    setActiveItem(issue.item);
    requestAnimationFrame(() => issue.input.focus());
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;

    const validationIssue = findFirstValidationError(form);
    if (validationIssue) {
      showValidationError(validationIssue);
      return;
    }

    setSubmitState({ status: "submitting" });

    const formData = new FormData(form);
    const payload = {
      fullName: formData.get("fullName"),
      email: formData.get("email"),
      phone: formData.get("phone"),
      location: formData.get("location"),
      currentWork: formData.get("currentWork"),
      skills: formData.get("skills"),
      opportunityInterests: formData.getAll("opportunityInterests"),
      workPreferences: formData.getAll("workPreferences"),
      githubUrl: formData.get("githubUrl"),
      linkedinUrl: formData.get("linkedinUrl"),
      xUrl: formData.get("xUrl"),
      instagramUrl: formData.get("instagramUrl"),
      portfolioUrl: formData.get("portfolioUrl"),
      whatDoYouWantToBuild: formData.get("whatDoYouWantToBuild"),
      vision25Years: formData.get("vision25Years"),
      anythingElse: formData.get("anythingElse"),
      consent: formData.get("consent") === "yes",
      website: formData.get("website"),
      turnstileToken: formData.get("cf-turnstile-response"),
    };

    try {
      const response = await fetch("/api/talent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { field?: string; message?: string };

      if (!response.ok) {
        if (response.status === 400 && result.field && isTalentInputName(result.field)) {
          const input = findInput(form, result.field);
          if (input) {
            showValidationError({
              field: result.field,
              input,
              item: questionnaireItemForInput(result.field),
              message: result.message ?? "Please review this answer.",
            });
            setSubmitState({ status: "idle" });
            return;
          }
        }
        throw new Error(result.message ?? "We couldn’t save your profile. Please try again.");
      }

      setSubmitState({ status: "success" });
    } catch (error) {
      setTurnstileResetVersion((version) => version + 1);
      setSubmitState({
        status: "error",
        message: error instanceof Error ? error.message : "Something went wrong. Please try again.",
      });
    }
  }

  function handleNext(event: React.MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    if (!form) return;

    const validationIssue = findItemValidationError(form, activeItem);
    if (!validationIssue) {
      setValidationErrors((current) => {
        if (!current[activeItem]) return current;
        const next = { ...current };
        delete next[activeItem];
        return next;
      });
      return;
    }

    event.preventDefault();
    showValidationError(validationIssue);
  }

  function handleKeyDownCapture(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.altKey || event.shiftKey) return;
    if (!(event.target instanceof HTMLInputElement) || event.target.type === "checkbox" || event.target.type === "radio") return;

    const form = event.currentTarget;
    const validationIssue = findItemValidationError(form, activeItem);
    event.preventDefault();
    event.stopPropagation();

    if (validationIssue) {
      showValidationError(validationIssue);
      return;
    }

    form.querySelector<HTMLButtonElement>('[data-slot="questionnaire-next"]:not([hidden])')?.click();
  }

  function handleSkip() {
    const form = formRef.current;
    if (!form) return;

    for (const name of validationNamesForItem(activeItem)) {
      const input = findInput(form, name);
      if (input) input.value = "";
    }
    setValidationErrors((current) => {
      if (!current[activeItem]) return current;
      const next = { ...current };
      delete next[activeItem];
      return next;
    });
  }

  function handleInputEdit(name: TalentInputName, event: React.FormEvent<HTMLInputElement>) {
    const itemName = questionnaireItemForInput(name);
    const input = event.currentTarget;
    const value = input.value;
    setValidationErrors((current) => {
      if (!current[itemName]) return current;
      const message = validateTalentInput(name, value);
      if (message) {
        input.setAttribute("aria-invalid", "true");
        return { ...current, [itemName]: { field: name, message } };
      }

      input.removeAttribute("aria-invalid");
      const next = { ...current };
      delete next[itemName];
      return next;
    });
    if (name === "fullName") setFullName(value);
  }

  const terminalBar = (
    <div className="terminal-bar" aria-hidden="true">
      <span className="terminal-logo" />
      <span className="shell-location">
        <span className="shell-user">talent@fort-worth</span>
        <span>:</span>
        <span className="shell-path">~/.config/talent.d/{getProfileConfigName(fullName)}</span>
        <span className="shell-prompt">$</span>
      </span>
      <span className="tty-label">TTY 01</span>
    </div>
  );

  if (submitState.status === "success") {
    return (
      <>
        {terminalBar}
        <div className="completion-card" role="status">
          <span className="completion-icon" aria-hidden="true">[ OK ]</span>
          <p className="eyebrow">WRITE COMPLETE // PROFILE SAVED</p>
          <h2>You’re in the network.<span className="terminal-cursor" aria-hidden="true">_</span></h2>
          <p>
            Your answers are saved. We’ll be in touch when a relevant person,
            project, or opportunity comes into view.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      {terminalBar}
      <Questionnaire
        ref={formRef}
        items={items}
        defaultItem="fullName"
        item={activeItem}
        onItemChange={setActiveItem}
        shortcuts="letters"
        onSubmit={handleSubmit}
        onKeyDownCapture={handleKeyDownCapture}
        aria-label="Fort Worth talent questionnaire"
      >
        <div className="progress-row">
          <span>INPUT SEQUENCE</span>
          <QuestionnaireProgress />
        </div>

        {items.map((item) => {
          const validationError = validationErrors[item.name];
          const inputRule = "input" in item && isTalentInputName(item.name)
            ? TALENT_INPUT_RULES[item.name]
            : null;

          return (
            <QuestionnaireItem
              key={item.name}
              name={item.name}
              required={item.required}
              multiple={"multiple" in item && item.multiple}
              invalid={Boolean(validationError)}
            >
              <QuestionnaireTitle>{item.title}</QuestionnaireTitle>
              <QuestionnaireDescription>{item.description}</QuestionnaireDescription>
              <QuestionnaireChoices className={item.name === "githubUrl" ? "social-profile-choices" : undefined}>
                {"choices" in item
                  ? item.choices.map((choice) => (
                      <QuestionnaireChoice key={choice.value} value={choice.value}>
                        <span className="choice-title">{choice.label}</span>
                        {"description" in choice ? (
                          <QuestionnaireChoiceDescription>{choice.description}</QuestionnaireChoiceDescription>
                        ) : null}
                      </QuestionnaireChoice>
                    ))
                  : null}
                {"input" in item && inputRule ? (
                  <QuestionnaireInput
                    id={`${item.name}-input`}
                    aria-label={item.input.label}
                    aria-describedby={`${item.name}-error`}
                    aria-invalid={validationError?.field === item.name || undefined}
                    autoComplete={"autoComplete" in item.input ? item.input.autoComplete : "off"}
                    data-validation-name={item.name}
                    maxLength={inputRule.maxLength}
                    minLength={inputRule.required ? inputRule.minLength : undefined}
                    onChange={(event) => handleInputEdit(item.name, event)}
                    placeholder={item.input.placeholder}
                    required={inputRule.required}
                    spellCheck={item.name === "email" ? false : undefined}
                    type={"type" in item.input ? item.input.type : "text"}
                  />
                ) : null}
                {"socialProfiles" in item ? (
                  <SocialProfilesFields
                    error={validationError}
                    onEdit={(event) => {
                      const name = event.currentTarget.dataset.validationName;
                      if (name && isTalentInputName(name)) handleInputEdit(name, event);
                    }}
                  />
                ) : null}
              </QuestionnaireChoices>
              <QuestionnaireError id={`${item.name}-error`}>
                {validationError?.message}
              </QuestionnaireError>
            </QuestionnaireItem>
          );
        })}

        <input className="honeypot" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />

        {activeItem === "consent" ? (
          <>
            <TurnstileWidget onToken={setTurnstileToken} resetVersion={turnstileResetVersion} />
            <input type="hidden" name="cf-turnstile-response" value={turnstileToken} />
            <p className="turnstile-status" aria-live="polite">
              {turnstileToken ? "Human verification complete." : "Complete the human verification before saving."}
            </p>
          </>
        ) : null}

        {submitState.status === "error" ? (
          <p className="submit-error" role="alert">{submitState.message}</p>
        ) : null}

        <QuestionnaireActions>
          <QuestionnairePrevious>[ BACK ]</QuestionnairePrevious>
          <QuestionnaireSkip onClick={handleSkip}>[ SKIP ]</QuestionnaireSkip>
          <QuestionnaireNext onClick={handleNext}>[ CONTINUE ]</QuestionnaireNext>
          <QuestionnaireSubmit disabled={submitState.status === "submitting" || !turnstileToken}>
            {submitState.status === "submitting" ? "[ WRITING… ]" : "[ SAVE PROFILE ]"}
          </QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
      <p className="keyboard-note">KEYBOARD INPUT ENABLED // TAB TO NAVIGATE</p>
    </>
  );
}
