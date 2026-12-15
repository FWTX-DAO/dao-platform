"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePlatformClient } from "@shared/hooks/usePlatformClient";
import { Button } from "@components/ui/button";

function ActionForm({
  action,
  children,
  onSuccess,
}: {
  action: (form: FormData) => Promise<unknown>;
  children: React.ReactNode;
  onSuccess?: string;
}) {
  const router = useRouter(),
    guard = useRef(false);
  const [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  return (
    <form
      className="print:hidden"
      onSubmit={async (e) => {
        e.preventDefault();
        if (guard.current) return;
        guard.current = true;
        setError("");
        setPending(true);
        setMessage("");
        const form = e.currentTarget;
        const data = new FormData(
          form,
          (e.nativeEvent as SubmitEvent).submitter,
        );
        try {
          await action(data);
          form.reset();
          setMessage(onSuccess ?? "Saved");
          router.refresh();
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Could not save changes",
          );
        } finally {
          guard.current = false;
          setPending(false);
        }
      }}
    >
      <fieldset disabled={pending} className="space-y-2">
        {children}
      </fieldset>
      {pending && <p role="status">Saving…</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </form>
  );
}

export function LabControls({ id }: { id: string }) {
  const client = usePlatformClient();
  return (
    <ActionForm
      action={(data) =>
        client.learn.decideLab({
          submissionId: id,
          approve: data.get("decision") === "approve",
          feedback: String(data.get("feedback") ?? ""),
        })
      }
    >
      <label className="block text-sm font-medium">
        Feedback
        <textarea
          className="mt-1 block w-full rounded-md border p-2"
          name="feedback"
          maxLength={4000}
          rows={2}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" name="decision" value="approve">
          Approve evidence
        </Button>
        <Button size="sm" variant="outline" name="decision" value="changes">
          Request changes
        </Button>
      </div>
    </ActionForm>
  );
}
export function Publication({
  course,
  status,
}: {
  course: string;
  status: string;
}) {
  const client = usePlatformClient();
  return (
    <ActionForm
      action={() =>
        client.learn.staff.publication({
          course,
          status: status === "published" ? "retired" : "published",
        })
      }
    >
      <Button variant="outline" size="sm">
        {status === "published" ? "Retire course" : "Publish course"}
      </Button>
    </ActionForm>
  );
}
export function Note({ memberId }: { memberId: string }) {
  const client = usePlatformClient();
  return (
    <ActionForm
      action={(data) =>
        client.learn.staff.note({ memberId, body: String(data.get("body")) })
      }
    >
      <label className="block text-sm font-medium">
        New staff note
        <textarea
          className="mt-1 block w-full rounded-md border p-2"
          name="body"
          rows={3}
          required
          maxLength={4000}
        />
      </label>
      <Button size="sm">Save note</Button>
    </ActionForm>
  );
}
export function Reversal({ stampId }: { stampId: string }) {
  const client = usePlatformClient();
  return (
    <details className="print:hidden">
      <summary className="cursor-pointer text-sm underline">
        Reverse stamp
      </summary>
      <ActionForm
        action={(data) =>
          client.learn.staff.reverseStamp({
            stampId,
            reason: String(data.get("reason")),
          })
        }
      >
        <label className="block text-sm">
          Reason for reversal
          <input
            name="reason"
            className="ml-2 rounded border p-1.5"
            required
            maxLength={1000}
          />
        </label>
        <Button variant="destructive" size="sm">
          Reverse stamp and award
        </Button>
      </ActionForm>
    </details>
  );
}
export function ReportControls({
  memberId,
  admin,
}: {
  memberId: string;
  admin: boolean;
}) {
  const client = usePlatformClient();
  return (
    <div className="flex flex-wrap items-start gap-2 print:hidden">
      <Button size="sm" variant="outline" onClick={() => window.print()}>
        Print report card
      </Button>
      {admin && (
        <ActionForm
          onSuccess="Export downloaded"
          action={async (data) => {
            const format = data.get("format") === "csv" ? "csv" : "json";
            const result = await client.learn.staff.export({
              memberId,
              format,
            });
            const url = URL.createObjectURL(
              new Blob([result.content], {
                type:
                  format === "csv"
                    ? "text/csv;charset=utf-8"
                    : "application/json",
              }),
            );
            const a = document.createElement("a");
            a.href = url;
            a.download = `learner-${memberId}.${format}`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          <div className="flex gap-2">
            <Button size="sm" variant="outline" name="format" value="csv">
              Export CSV
            </Button>
            <Button size="sm" variant="outline" name="format" value="json">
              Export JSON
            </Button>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
