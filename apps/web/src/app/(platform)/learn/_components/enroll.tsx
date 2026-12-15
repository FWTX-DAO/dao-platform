"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@components/ui/button";
import { usePlatformClient } from "@shared/hooks/usePlatformClient";
export function Enroll({
  course,
  lesson,
}: {
  course: string;
  lesson?: string;
}) {
  const client = usePlatformClient();
  const router = useRouter();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function enroll() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      await client.learn.enroll({ course });
      if (lesson) router.push(`/learn/${course}/${lesson}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not enroll");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <div>
      <Button onClick={enroll} disabled={pending}>
        {pending ? "Enrolling…" : "Enroll in course"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
