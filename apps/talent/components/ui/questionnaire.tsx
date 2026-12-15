"use client";

import * as React from "react";
import { Questionnaire as QuestionnairePrimitive } from "@shadcn/react/questionnaire";

function cn(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

const buttonVariants = ({
  variant = "default",
  className,
}: {
  variant?: "default" | "outline" | "ghost";
  className?: string;
}) => cn("questionnaire-button", `questionnaire-button-${variant}`, className);

function Questionnaire({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Root>) {
  return <QuestionnairePrimitive.Root data-slot="questionnaire" className={cn("questionnaire-root", className)} {...props} />;
}

function QuestionnaireProgress({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Progress>) {
  return <QuestionnairePrimitive.Progress data-slot="questionnaire-progress" className={cn("questionnaire-progress", className)} {...props} />;
}

function QuestionnaireItem({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Item>) {
  return <QuestionnairePrimitive.Item data-slot="questionnaire-item" className={cn("questionnaire-item", className)} {...props} />;
}

function QuestionnaireTitle({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Title>) {
  return <QuestionnairePrimitive.Title data-slot="questionnaire-title" className={cn("questionnaire-title", className)} {...props} />;
}

function QuestionnaireDescription({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Description>) {
  return <QuestionnairePrimitive.Description data-slot="questionnaire-description" className={cn("questionnaire-description", className)} {...props} />;
}

function QuestionnaireChoices({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Choices>) {
  return <QuestionnairePrimitive.Choices data-slot="questionnaire-choices" className={cn("questionnaire-choices", className)} {...props} />;
}

function QuestionnaireChoice({ children, className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Choice>) {
  return (
    <QuestionnairePrimitive.Choice data-slot="questionnaire-choice" className={cn("questionnaire-choice", className)} {...props}>
      <QuestionnairePrimitive.ChoiceInput data-slot="questionnaire-choice-input" className="questionnaire-choice-input" />
      <span aria-hidden="true" data-slot="questionnaire-choice-indicator" className="questionnaire-choice-indicator">
        <span className="questionnaire-choice-dot" />
        <span className="questionnaire-choice-check">✓</span>
      </span>
      <QuestionnairePrimitive.ChoiceLabel data-slot="questionnaire-choice-label" className="questionnaire-choice-label">
        {children}
      </QuestionnairePrimitive.ChoiceLabel>
      <QuestionnairePrimitive.ChoiceShortcut data-slot="questionnaire-choice-shortcut" className="questionnaire-choice-shortcut" />
    </QuestionnairePrimitive.Choice>
  );
}

function QuestionnaireChoiceDescription({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="questionnaire-choice-description" className={cn("questionnaire-choice-description", className)} {...props} />;
}

function QuestionnaireInput({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Input>) {
  return (
    <div data-slot="questionnaire-input-wrapper" className="questionnaire-input-wrapper">
      <QuestionnairePrimitive.Input data-slot="questionnaire-input" className={cn("questionnaire-input", className)} {...props} />
    </div>
  );
}

function QuestionnaireError({ className, ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Error>) {
  return <QuestionnairePrimitive.Error data-slot="questionnaire-error" className={cn("questionnaire-error", className)} {...props} />;
}

function QuestionnaireActions({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="questionnaire-actions" className={cn("questionnaire-actions", className)} {...props} />;
}

type ActionStyle = { variant?: "default" | "outline" | "ghost" };

function QuestionnairePrevious({ children, className, variant = "outline", ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Previous> & ActionStyle) {
  return <QuestionnairePrimitive.Previous data-slot="questionnaire-previous" className={buttonVariants({ variant, className })} {...props}>{children ?? "Previous"}</QuestionnairePrimitive.Previous>;
}

function QuestionnaireSkip({ children, className, variant = "ghost", ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Skip> & ActionStyle) {
  return <QuestionnairePrimitive.Skip data-slot="questionnaire-skip" className={buttonVariants({ variant, className })} {...props}>{children ?? "Skip"}</QuestionnairePrimitive.Skip>;
}

function QuestionnaireNext({ children, className, variant = "default", ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Next> & ActionStyle) {
  return <QuestionnairePrimitive.Next data-slot="questionnaire-next" className={buttonVariants({ variant, className })} {...props}>{children ?? "Continue"}</QuestionnairePrimitive.Next>;
}

function QuestionnaireSubmit({ children, className, variant = "default", ...props }: React.ComponentProps<typeof QuestionnairePrimitive.Submit> & ActionStyle) {
  return <QuestionnairePrimitive.Submit data-slot="questionnaire-submit" className={buttonVariants({ variant, className })} {...props}>{children ?? "Submit"}</QuestionnairePrimitive.Submit>;
}

export {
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
};
