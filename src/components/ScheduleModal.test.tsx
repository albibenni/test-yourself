/* eslint-disable @typescript-eslint/no-unsafe-assignment */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vite-plus/test";

import * as useTodoistModule from "../hooks/useTodoist";
import {
  type LearningData,
  type ReviewRecommendation,
  syncLearningProgress,
} from "../learning/reviewProgress";
import { ScheduleModal } from "./ScheduleModal";

vi.mock("../hooks/useTodoist", () => ({
  useTodoist: vi.fn(),
}));

vi.mock("../learning/reviewProgress", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../learning/reviewProgress")>()),
  syncLearningProgress: vi.fn(),
}));

describe("ScheduleModal", () => {
  let mockGetProjects: Mock;
  let mockGetTasks: Mock;
  let mockSearchTasks: Mock;
  let mockAddTask: Mock;
  let mockDeleteTask: Mock;
  let mockGetDefaultSettings: Mock;
  let mockOnCheckResult: Mock;

  const mockQuiz = {
    title: "React Basics",
    path: "/path/react.md",
    topic: "Frontend",
    last_modified: 1234567890,
    questions: [],
  };

  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    quiz: mockQuiz,
    onSuccess: vi.fn(),
    onCheckResult: vi.fn(),
  };

  const firstReview: ReviewRecommendation = {
    id: "first-review",
    quizPath: mockQuiz.path,
    contentKind: "quiz",
    scope: "full",
    questionIds: ["1", "2"],
    dueDate: "2026-10-18",
    intervalDays: 3,
    createdAt: "2026-10-15T10:00:00.000Z",
    baselineRequired: true,
  };
  const firstReviewData: LearningData = {
    version: 1,
    records: [],
    reviewSets: [firstReview],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(syncLearningProgress).mockResolvedValue(firstReviewData);

    mockGetProjects = vi.fn().mockResolvedValue([{ id: "p1", name: "Inbox" }]);
    mockGetTasks = vi.fn().mockResolvedValue([]);
    mockSearchTasks = vi.fn().mockResolvedValue([]);
    mockAddTask = vi.fn().mockResolvedValue({ id: "t1" });
    mockDeleteTask = vi.fn().mockResolvedValue(undefined);
    mockOnCheckResult = vi.fn();
    defaultProps.onCheckResult = mockOnCheckResult;
    mockGetDefaultSettings = vi.fn().mockResolvedValue({
      defaultDate: "tomorrow",
      defaultPriority: 4,
      defaultProject: "p1",
    });

    vi.mocked(useTodoistModule.useTodoist).mockReturnValue({
      getProjects: mockGetProjects,
      getTasks: mockGetTasks,
      searchTasks: mockSearchTasks,
      addTask: mockAddTask,
      deleteTask: mockDeleteTask,
      getDefaultSettings: mockGetDefaultSettings,
      loading: false,
      error: "",
      setError: vi.fn(),
    });
  });

  it("renders correctly with quiz details and fetches defaults", async () => {
    render(<ScheduleModal {...defaultProps} />);

    await waitFor(() => {
      expect(mockGetProjects).toHaveBeenCalled();
      expect(mockGetTasks).toHaveBeenCalled();
      expect(mockGetDefaultSettings).toHaveBeenCalled();
    });

    expect(
      screen.getByDisplayValue("Review Quiz: React Basics"),
    ).toBeInTheDocument();
  });

  it("parses smart text for priority and date", async () => {
    render(<ScheduleModal {...defaultProps} />);

    await waitFor(() => {
      expect(mockGetDefaultSettings).toHaveBeenCalled();
    });

    const input = screen.getByPlaceholderText("Task name");

    fireEvent.change(input, {
      target: { value: "Review Quiz: React Basics p1 tod " },
    });

    // "tod" and "p1" should be removed from the value due to parsing
    expect(
      screen.getByDisplayValue("Review Quiz: React Basics"),
    ).toBeInTheDocument();

    // Check if UI reflects Priority 1 and Today (since priority 1 is API 4 and default is 4, but let's check text)
    expect(screen.getByText("Priority 1")).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
  });

  it("submits the task with correct payload", async () => {
    render(<ScheduleModal {...defaultProps} />);

    await waitFor(() => {
      expect(mockGetDefaultSettings).toHaveBeenCalled();
    });

    const addBtn = screen.getByRole("button", { name: "Add Task" });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(mockAddTask).toHaveBeenCalledWith({
        content: "Review Quiz: React Basics",
        description:
          "[Open Quiz](test-yourself://open?quiz=Frontend%2FReact%20Basics.md)",
        dueString: expect.any(String), // e.g. "2026-07-22"
        priority: 4,
        projectId: "p1",
      });
      expect(defaultProps.onClose).toHaveBeenCalled();
      expect(defaultProps.onSuccess).toHaveBeenCalled();
    });
  });

  it("schedules a question with its .question.md deep link", async () => {
    render(
      <ScheduleModal
        {...defaultProps}
        quiz={{
          ...mockQuiz,
          title: "SPIFFE-SPIRE and mTLS",
          topic: "Computer Science/Security/Authentication",
          is_question: true,
        }}
      />,
    );

    await waitFor(() => expect(mockGetDefaultSettings).toHaveBeenCalled());
    expect(
      screen.getByDisplayValue("Review Questions: SPIFFE-SPIRE and mTLS"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add Task" }));

    await waitFor(() => {
      expect(mockAddTask).toHaveBeenCalledWith(
        expect.objectContaining({
          content: "Review Questions: SPIFFE-SPIRE and mTLS",
          description:
            "[Open Quiz](test-yourself://open?quiz=Computer%20Science%2FSecurity%2FAuthentication%2FSPIFFE-SPIRE%20and%20mTLS.question.md)",
        }),
      );
    });
  });

  it("prefills but leaves editable a recommended review-set schedule", async () => {
    const onSuccess = vi.fn();
    render(
      <ScheduleModal
        {...defaultProps}
        onSuccess={onSuccess}
        recommendation={{
          id: "review-123",
          quizPath: mockQuiz.path,
          contentKind: "quiz",
          scope: "incorrect",
          questionIds: ["2", "4"],
          dueDate: "2026-10-16",
          intervalDays: 1,
          createdAt: "2026-10-15T10:00:00.000Z",
        }}
      />,
    );

    await waitFor(() => expect(mockGetDefaultSettings).toHaveBeenCalled());
    expect(screen.getByText(/2 incorrect questions/i)).toBeInTheDocument();
    expect(syncLearningProgress).not.toHaveBeenCalled();
    expect(
      screen.queryByText("Set your starting review interval"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add Task" }));

    await waitFor(() => {
      expect(mockAddTask).toHaveBeenCalledWith(
        expect.objectContaining({
          dueString: "2026-10-16",
          description: "[Open Review](test-yourself://review?set=review-123)",
        }),
      );
      expect(onSuccess).toHaveBeenCalledWith("October 16th", "2026-10-16");
    });
  });

  it("offers all baseline choices and schedules seven days from today", async () => {
    render(<ScheduleModal {...defaultProps} recommendation={firstReview} />);
    await screen.findByText("Set your starting review interval");
    const add = screen.getByRole("button", { name: "Add Task" });
    expect(add).toBeDisabled();
    for (const label of ["1 day", "3 days", "7 days", "14 days", "30 days"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    // Keyboard submission must obey the same baseline requirement as the button.
    fireEvent.keyDown(screen.getByLabelText("Task name"), { key: "Enter" });
    expect(mockAddTask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    fireEvent.click(add);
    const due = new Date();
    due.setDate(due.getDate() + 7);
    const expectedDate = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
    await waitFor(() =>
      expect(mockAddTask).toHaveBeenCalledWith(
        expect.objectContaining({ dueString: expectedDate }),
      ),
    );
  });

  it("validates custom intervals and does not save a cancelled choice", async () => {
    const { rerender } = render(
      <ScheduleModal {...defaultProps} recommendation={firstReview} />,
    );
    await screen.findByText("Set your starting review interval");
    const custom = screen.getByRole("spinbutton", { name: "Custom days" });
    for (const value of ["0", "-1", "2.5", ""]) {
      fireEvent.change(custom, { target: { value } });
      expect(screen.getByRole("button", { name: "Add Task" })).toBeDisabled();
    }
    fireEvent.change(custom, { target: { value: "45" } });
    expect(screen.getByRole("button", { name: "Add Task" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mockAddTask).not.toHaveBeenCalled();
    expect(defaultProps.onSuccess).not.toHaveBeenCalled();
    rerender(
      <ScheduleModal
        {...defaultProps}
        isOpen={false}
        recommendation={firstReview}
      />,
    );
    rerender(<ScheduleModal {...defaultProps} recommendation={firstReview} />);
    await screen.findByText("Set your starting review interval");
    expect(screen.getByRole("button", { name: "Add Task" })).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Custom days" }), {
      target: { value: "45" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Task" }));
    await waitFor(() => expect(mockAddTask).toHaveBeenCalledTimes(1));
  });

  it("requires a successful history check and allows retry", async () => {
    vi.mocked(syncLearningProgress).mockRejectedValueOnce(new Error("Offline"));
    render(<ScheduleModal {...defaultProps} recommendation={firstReview} />);
    await screen.findByText(/Unable to check learning history/);
    expect(
      screen.queryByText("Set your starting review interval"),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByLabelText("Task name"), { key: "Enter" });
    expect(mockAddTask).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Retry history check" }),
    );
    await screen.findByText("Set your starting review interval");
  });

  it("does not offer a baseline for established history without Todoist tasks", async () => {
    vi.mocked(syncLearningProgress).mockResolvedValueOnce({
      ...firstReviewData,
      reviewSets: [{ ...firstReview, baselineRequired: false }],
    });
    render(<ScheduleModal {...defaultProps} recommendation={firstReview} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add Task" })).toBeEnabled(),
    );
    expect(
      screen.queryByText("Set your starting review interval"),
    ).not.toBeInTheDocument();
  });

  it("does not reset the date when typing '1w' and then hitting Enter", async () => {
    // To properly simulate the bug where useTodoist might return a new instance of getDefaultSettings on re-render
    // we could dynamically return a new mock, but the main goal is to test the '1w' parsing and submit.
    render(<ScheduleModal {...defaultProps} />);

    await waitFor(() => {
      expect(mockGetDefaultSettings).toHaveBeenCalled();
    });

    const input = screen.getByPlaceholderText("Task name");

    fireEvent.change(input, {
      target: { value: "Review Quiz: React Basics 1w " },
    });

    // "1w" should be removed from the value due to parsing
    expect(
      screen.getByDisplayValue("Review Quiz: React Basics"),
    ).toBeInTheDocument();

    // Check if UI reflects In 1 Week
    expect(screen.getByText("In 1 Week")).toBeInTheDocument();

    // Simulate Enter press
    fireEvent.keyDown(input, { key: "Enter", code: "Enter", charCode: 13 });

    await waitFor(() => {
      expect(mockAddTask).toHaveBeenCalled();
    });

    const addTaskCall = mockAddTask.mock.calls[0][0] as { dueString?: string };

    // Calculate expected date (7 days from now)
    const d = new Date();
    d.setDate(d.getDate() + 7);
    const expectedDateString = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    expect(addTaskCall.dueString).toBe(expectedDateString);
  });

  describe("Check Schedule Button", () => {
    it("opens an unselected management dialog when matching schedules exist", async () => {
      mockSearchTasks.mockResolvedValue([
        {
          id: "t1",
          content: "Review Quiz: React Basics",
          due: { date: "2026-08-20" },
          project_id: "p1",
        },
      ]);
      render(<ScheduleModal {...defaultProps} />);

      fireEvent.click(await screen.findByRole("button", { name: "Check" }));

      expect(
        await screen.findByRole("dialog", { name: "Manage schedules" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("checkbox", {
          name: "Select schedule due 2026-08-20",
        }),
      ).not.toBeChecked();
      expect(screen.getByText("Inbox")).toBeInTheDocument();
      expect(mockOnCheckResult).not.toHaveBeenCalled();
    });

    it("falls back to all active tasks when the Todoist search filter finds no exact match", async () => {
      mockGetTasks.mockResolvedValue([]);
      render(<ScheduleModal {...defaultProps} />);

      await waitFor(() => {
        expect(mockGetDefaultSettings).toHaveBeenCalled();
      });

      const checkBtn = screen.getByRole("button", { name: "Check" });
      fireEvent.click(checkBtn);

      await waitFor(() => {
        expect(mockSearchTasks).toHaveBeenCalledWith("React Basics");
        expect(mockGetTasks).toHaveBeenCalledTimes(2);
      });

      expect(mockOnCheckResult).toHaveBeenCalledWith(
        "Not currently scheduled.",
      );
    });

    it("shows exact task-title matches from the Todoist filter in the manager", async () => {
      mockSearchTasks.mockResolvedValue([
        {
          id: "t1",
          content: "Review Quiz: React Basics",
          due: { date: "2026-08-20" },
        },
        {
          id: "t2",
          content: "Review Quiz: React Basics",
          due: { date: "2026-08-25" },
        },
        {
          id: "t3",
          content: "Review Quiz: React Basics - Advanced",
          due: { date: "2026-09-01" },
        },
      ]);
      render(<ScheduleModal {...defaultProps} />);

      await waitFor(() => {
        expect(mockGetDefaultSettings).toHaveBeenCalled();
      });

      const checkBtn = screen.getByRole("button", { name: "Check" });
      fireEvent.click(checkBtn);

      await waitFor(() => {
        expect(mockSearchTasks).toHaveBeenCalledWith("React Basics");
      });

      expect(
        await screen.findByRole("dialog", { name: "Manage schedules" }),
      ).toBeInTheDocument();
      expect(screen.getByText("2026-08-20")).toBeInTheDocument();
      expect(screen.getByText("2026-08-25")).toBeInTheDocument();
      expect(mockGetTasks).toHaveBeenCalledTimes(1);
    });

    it("uses the all-tasks fallback when the Todoist filter misses an exact title", async () => {
      mockSearchTasks.mockResolvedValue([]);
      mockGetTasks.mockResolvedValue([
        {
          id: "t1",
          content: "Review Quiz: React Basics",
          due: { date: "2026-08-20" },
        },
      ]);
      render(<ScheduleModal {...defaultProps} />);

      const checkBtn = await screen.findByRole("button", { name: "Check" });
      fireEvent.click(checkBtn);

      await waitFor(() => {
        expect(mockGetTasks).toHaveBeenCalledTimes(2);
      });
      expect(
        screen.getByRole("dialog", { name: "Manage schedules" }),
      ).toBeInTheDocument();
    });
  });
});
