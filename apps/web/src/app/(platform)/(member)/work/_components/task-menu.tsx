"use client";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  MoreHorizontal,
  Pencil,
} from "lucide-react";
import type { Task, TaskCommand } from "@dao/contract/work";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@components/ui/dropdown-menu";
import { cn } from "@utils/cn";
import { commandNames } from "./presentation";

const item =
  "cursor-pointer gap-2 text-dao-charcoal data-highlighted:bg-gray-100";

export function TaskMenu({
  task,
  commands,
  editable,
  reorder,
  onEdit,
  onReorder,
  onCommand,
  className,
}: {
  task: Task;
  commands: TaskCommand[];
  editable: boolean;
  reorder?: { up: boolean; down: boolean };
  onEdit: () => void;
  onReorder: (direction: "up" | "down") => void;
  onCommand: (command: TaskCommand) => void;
  className?: string;
}) {
  const canReorder = editable && reorder && (reorder.up || reorder.down);
  if (!editable && !commands.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={"Actions for " + task.title}
        className={cn(
          "relative grid size-7 shrink-0 place-items-center rounded-md text-gray-500 transition-[color,background-color,opacity] duration-150 after:absolute after:-inset-1.5 hover:bg-gray-100 hover:text-dao-charcoal focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-violet-600 data-[state=open]:bg-gray-100 data-[state=open]:text-dao-charcoal data-[state=open]:opacity-100",
          className,
        )}
      >
        <MoreHorizontal size={16} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-48 border-gray-200 bg-white text-dao-charcoal shadow-lg"
      >
        {editable && (
          <DropdownMenuItem className={item} onSelect={onEdit}>
            <Pencil size={14} className="text-gray-500" />
            Edit task
          </DropdownMenuItem>
        )}
        {canReorder && (
          <>
            <DropdownMenuItem
              className={item}
              disabled={!reorder.up}
              onSelect={() => onReorder("up")}
            >
              <ArrowUp size={14} className="text-gray-500" />
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem
              className={item}
              disabled={!reorder.down}
              onSelect={() => onReorder("down")}
            >
              <ArrowDown size={14} className="text-gray-500" />
              Move down
            </DropdownMenuItem>
          </>
        )}
        {!!commands.length && (
          <>
            {editable && <DropdownMenuSeparator className="bg-gray-100" />}
            <DropdownMenuLabel className="text-xs font-normal text-gray-500">
              Workflow
            </DropdownMenuLabel>
            {commands.map((c) => (
              <DropdownMenuItem
                key={c}
                className={item}
                onSelect={() => onCommand(c)}
              >
                <ArrowRight size={14} className="text-gray-500" />
                {commandNames[c]}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
