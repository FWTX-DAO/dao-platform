import { text, timestamp } from "drizzle-orm/pg-core";
import { members } from "../schema";

export const id = () => text("id").primaryKey();
export const instant = (name: string) =>
  timestamp(name, { withTimezone: true });
export const createdAt = () => instant("created_at").notNull().defaultNow();
export const member = (name = "member_id") =>
  text(name).references(() => members.id);
