import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Task } from "@/lib/types";
import { StatusActions, transitionLabel } from "./status-actions";

const task = (overrides: Partial<Task>): Task =>
  ({
    id: "t1",
    status: "in_review",
    permissions: { canEdit: false, canDelete: false, allowedStatuses: [] },
    ...overrides,
  }) as Task;

describe("StatusActions", () => {
  it("offers only the moves the API allows, as action verbs", async () => {
    const onChange = vi.fn();
    render(
      <StatusActions
        task={task({ permissions: { canEdit: true, canDelete: true, allowedStatuses: ["in_progress", "done"] } })}
        pending={false}
        onChange={onChange}
      />,
    );
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Request changes", "Approve & complete"]);
    await userEvent.click(screen.getByRole("button", { name: "Approve & complete" }));
    expect(onChange).toHaveBeenCalledWith("done");
  });

  it("explains when an assignee is waiting for approval", () => {
    render(
      <StatusActions
        task={task({ permissions: { canEdit: false, canDelete: false, allowedStatuses: ["in_progress"] } })}
        pending={false}
        onChange={() => {}}
      />,
    );
    expect(screen.getByText(/Waiting for the creator or a manager to approve/)).toBeInTheDocument();
  });

  it("disables the buttons while a change is saving", () => {
    render(
      <StatusActions
        task={task({ status: "todo", permissions: { canEdit: true, canDelete: true, allowedStatuses: ["in_progress"] } })}
        pending
        onChange={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "Start work" })).toBeDisabled();
  });

  it("labels every workflow move", () => {
    expect(transitionLabel("done", "in_progress")).toBe("Reopen");
    expect(transitionLabel("in_progress", "todo")).toBe("Move back to To do");
    expect(transitionLabel("in_progress", "in_review")).toBe("Send to review");
  });
});
