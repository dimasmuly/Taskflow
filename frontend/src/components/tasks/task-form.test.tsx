import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskForm } from "./task-form";

function renderForm(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TaskForm submitLabel="Create task" onSubmit={onSubmit} onCancel={() => {}} />
    </QueryClientProvider>,
  );
  return onSubmit;
}

describe("TaskForm", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: [{ id: "u-bob", name: "Bob Member", email: "bob@taskflow.dev", role: "member" }],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("does not submit without a title", async () => {
    const onSubmit = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    expect(screen.getByText("Title is required")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits a trimmed task with the chosen assignee", async () => {
    const onSubmit = renderForm();
    await userEvent.type(screen.getByLabelText("Title"), "  Ship the release  ");
    await userEvent.selectOptions(screen.getByLabelText("Priority"), "urgent");
    await waitFor(() => expect(screen.getByRole("option", { name: "Bob Member" })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText("Assignee"), "u-bob");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: "Ship the release",
      description: "",
      priority: "urgent",
      dueDate: null,
      assigneeId: "u-bob",
      status: "todo",
    });
  });

  it("shows the API's validation messages", async () => {
    const { ApiError } = await import("@/lib/api");
    renderForm(vi.fn().mockRejectedValue(new ApiError(400, "x", ["dueDate must be YYYY-MM-DD"])));
    await userEvent.type(screen.getByLabelText("Title"), "Anything");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("dueDate must be YYYY-MM-DD");
  });
});
