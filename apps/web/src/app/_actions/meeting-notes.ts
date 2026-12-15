"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";

export async function getMeetingNotes() {
  return runPlatformAction((client) =>
    client.content.meetingNotes.getMeetingNotes({}),
  );
}

export async function getMeetingNoteById(id: string) {
  return runPlatformAction((client) =>
    client.content.meetingNotes.getMeetingNoteById({ id }),
  );
}

export async function createMeetingNote(data: {
  title: string;
  date: string;
  attendees?: string;
  agenda?: string;
  notes?: string;
  actionItems?: string;
  tags?: string;
}) {
  return runPlatformMutation((client) =>
    client.content.meetingNotes.createMeetingNote({ data }),
  );
}

export async function updateMeetingNote(
  id: string,
  data: {
    title?: string;
    date?: string;
    attendees?: string;
    agenda?: string;
    notes?: string;
    actionItems?: string;
    tags?: string;
  },
) {
  return runPlatformMutation((client) =>
    client.content.meetingNotes.updateMeetingNote({ id, data }),
  );
}

export async function deleteMeetingNote(id: string) {
  return runPlatformMutation((client) =>
    client.content.meetingNotes.deleteMeetingNote({ id }),
  );
}
