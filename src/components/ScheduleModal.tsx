import { useEffect, useRef, useState } from "react";

import { useTodoist } from "../hooks/useTodoist";
import {
  needsReviewBaseline,
  type ReviewRecommendation,
  syncLearningProgress,
} from "../learning/reviewProgress";
import type { Project, QuizMetadata, Task } from "../types";
import { ScheduleManagementDialog } from "./ScheduleManagementDialog";

interface ScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  quiz: QuizMetadata | null;
  onSuccess?: (dateText: string, dueDate: string) => void;
  onCheckResult?: (message: string) => void;
  recommendation?: ReviewRecommendation;
}

interface TaskCountMap {
  [dateString: string]: number; // YYYY-MM-DD -> count
}

export function ScheduleModal({
  isOpen,
  onClose,
  quiz,
  onSuccess,
  onCheckResult,
  recommendation,
}: ScheduleModalProps) {
  const [taskContent, setTaskContent] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [dueDateString, setDueDateString] = useState("tomorrow");
  const [dueDateText, setDueDateText] = useState("Tomorrow");
  const [priority, setPriority] = useState<number>(4); // 4=P1, 1=P4
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [taskCounts, setTaskCounts] = useState<TaskCountMap>({});
  const [matchingTasks, setMatchingTasks] = useState<Task[] | null>(null);
  const [historyStatus, setHistoryStatus] = useState<
    "checking" | "ready" | "error"
  >("checking");
  const [baselineRequired, setBaselineRequired] = useState(false);
  const [baselineChosen, setBaselineChosen] = useState(false);
  const [customInterval, setCustomInterval] = useState("");
  const [historyRetry, setHistoryRetry] = useState(0);
  const recommendationId = recommendation?.id;
  const recommendationScope = recommendation?.scope;

  useEffect(() => {
    if (!isOpen || !recommendationId || recommendationScope !== "full") return;
    let cancelled = false;
    setHistoryStatus("checking");
    setBaselineChosen(false);
    setCustomInterval("");
    void syncLearningProgress()
      .then((data) => {
        if (cancelled) return;
        const saved = data.reviewSets.find(
          (reviewSet) => reviewSet.id === recommendationId,
        );
        if (!saved) {
          setHistoryStatus("error");
          return;
        }
        setBaselineRequired(needsReviewBaseline(saved, data));
        setHistoryStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setHistoryStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, recommendationId, recommendationScope, historyRetry]);

  const scheduleBlocked =
    recommendation?.scope === "full" &&
    (historyStatus !== "ready" ||
      (baselineRequired &&
        (!baselineChosen ||
          !(new Date(`${dueDateString}T00:00:00`) > new Date()))));

  const {
    getProjects,
    getTasks,
    searchTasks,
    addTask,
    deleteTask,
    getDefaultSettings,
    loading,
    error,
    setError,
  } = useTodoist();

  const [showCalendar, setShowCalendar] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const [showProjectDropdown, setShowProjectDropdown] = useState(false);
  const [projectSearchQuery, setProjectSearchQuery] = useState("");
  const [showPriorityDropdown, setShowPriorityDropdown] = useState(false);
  const [showProjectSelectDropdown, setShowProjectSelectDropdown] =
    useState(false);
  const [showInfoDropdown, setShowInfoDropdown] = useState(false);

  const calRef = useRef<HTMLDivElement>(null);
  const priRef = useRef<HTMLDivElement>(null);
  const projRef = useRef<HTMLDivElement>(null);
  const hashProjRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const infoRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleTab);
    return () => {
      document.removeEventListener("keydown", handleTab);
      previousFocus?.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (calRef.current && !calRef.current.contains(e.target as Node)) {
        setShowCalendar(false);
      }
      if (priRef.current && !priRef.current.contains(e.target as Node)) {
        setShowPriorityDropdown(false);
      }
      if (projRef.current && !projRef.current.contains(e.target as Node)) {
        setShowProjectSelectDropdown(false);
      }
      if (
        hashProjRef.current &&
        !hashProjRef.current.contains(e.target as Node)
      ) {
        setShowProjectDropdown(false);
      }
      if (infoRef.current && !infoRef.current.contains(e.target as Node)) {
        setShowInfoDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen && quiz) {
      const prefix = quiz.is_question
        ? "Review Questions"
        : quiz.is_worksheet
          ? "Review Worksheet"
          : "Review Quiz";
      setTaskContent(`${prefix}: ${quiz.title}`);
      setTaskDescription("");
      setShowCalendar(false);
      setCurrentMonth(new Date());
      setShowPriorityDropdown(false);
      setShowProjectDropdown(false);
      setShowProjectSelectDropdown(false);
      setShowInfoDropdown(false);
      setMatchingTasks(null);
    }
  }, [isOpen, quiz]);

  useEffect(() => {
    if (isOpen && quiz) {
      void getDefaultSettings().then(
        ({ defaultDate, defaultPriority, defaultProject }) => {
          let exactDate = defaultDate;
          const d = new Date();
          if (defaultDate === "tomorrow") {
            d.setDate(d.getDate() + 1);
            exactDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          } else if (
            defaultDate === "in 7 days" ||
            defaultDate === "next week"
          ) {
            d.setDate(d.getDate() + 7);
            exactDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          } else if (
            defaultDate === "in 14 days" ||
            defaultDate === "in 2 weeks"
          ) {
            d.setDate(d.getDate() + 14);
            exactDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          } else if (defaultDate === "today") {
            exactDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          }

          if (recommendation) exactDate = recommendation.dueDate;
          setDueDateString(exactDate);
          setPriority(defaultPriority);
          if (defaultProject) {
            setSelectedProjectId(defaultProject);
          }

          if (recommendation) {
            setDueDateText(
              new Date(`${recommendation.dueDate}T00:00:00`).toLocaleDateString(
                undefined,
                { month: "short", day: "numeric" },
              ),
            );
          } else if (defaultDate === "today") setDueDateText("Today");
          else if (defaultDate === "tomorrow") setDueDateText("Tomorrow");
          else if (defaultDate === "in 7 days" || defaultDate === "next week")
            setDueDateText("Next Week");
          else if (defaultDate === "in 30 days" || defaultDate === "next month")
            setDueDateText("Next Month");
          else setDueDateText(defaultDate);

          setTimeout(() => {
            if (inputRef.current) {
              inputRef.current.focus();
            }
          }, 50);
        },
      );
    }
  }, [isOpen, quiz, getDefaultSettings, recommendation]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !matchingTasks) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, matchingTasks, onClose]);

  const [isScheduling, setIsScheduling] = useState(false);
  const [isCheckingSchedule, setIsCheckingSchedule] = useState(false);

  const handleCheckSchedule = async () => {
    if (!quiz || isCheckingSchedule) return;
    setIsCheckingSchedule(true);
    setError("");
    try {
      const prefix = quiz.is_question
        ? "Review Questions"
        : quiz.is_worksheet
          ? "Review Worksheet"
          : "Review Quiz";
      const expectedContent = `${prefix}: ${quiz.title}`;

      // Use Todoist's targeted filter first. If its search parser omits an
      // exact title, fall back to the paginated active-task list so a
      // schedule check stays accurate without always loading every task.
      let foundTasks = (await searchTasks(quiz.title)).filter(
        (t) => t.content === expectedContent,
      );
      if (foundTasks.length === 0) {
        foundTasks = (await getTasks()).filter(
          (t) => t.content === expectedContent,
        );
      }
      if (foundTasks.length > 0) {
        setMatchingTasks(foundTasks);
      } else {
        const msg = "Not currently scheduled.";
        onCheckResult?.(msg);
      }
    } catch (err) {
      console.warn("Failed to check schedule:", err);
      const msg = "Failed to check Todoist tasks.";
      setError(msg);
      onCheckResult?.(msg);
    } finally {
      setIsCheckingSchedule(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setError("");

      getProjects()
        .then((projs) => {
          setProjects(projs);
          if (projs.length > 0) {
            setSelectedProjectId((prev) => prev || projs[0].id);
          }
        })
        .catch(console.warn);

      getTasks()
        .then((tasks) => {
          const counts: TaskCountMap = {};
          tasks.forEach((t) => {
            if (t.due && t.due.date) {
              counts[t.due.date] = (counts[t.due.date] || 0) + 1;
            }
          });
          setTaskCounts(counts);
        })
        .catch(console.warn);
    }
  }, [isOpen, getProjects, getTasks, setError]);

  const handleSchedule = async () => {
    if (!quiz || isScheduling || scheduleBlocked || error) return;
    setIsScheduling(true);
    setError("");

    try {
      const extension = quiz.is_question
        ? ".question.md"
        : quiz.is_worksheet
          ? ".worksheet.md"
          : ".md";
      const relativePath = quiz.topic
        ? `${quiz.topic}/${quiz.title}${extension}`
        : `${quiz.title}${extension}`;
      const deepLink = recommendation
        ? `test-yourself://review?set=${encodeURIComponent(recommendation.id)}`
        : `test-yourself://open?quiz=${encodeURIComponent(relativePath)}`;
      const linkLabel = recommendation ? "Open Review" : "Open Quiz";
      const finalDescription = taskDescription.trim()
        ? `${taskDescription}\n\n[${linkLabel}](${deepLink})`
        : `[${linkLabel}](${deepLink})`;

      await addTask({
        content: taskContent,
        description: finalDescription,
        dueString: dueDateString,
        priority: priority,
        projectId: selectedProjectId || undefined,
      });
      const parts = dueDateString.split("-");
      if (parts.length === 3) {
        const [y, m, d] = parts;
        const dateObj = new Date(parseInt(y), parseInt(m) - 1, parseInt(d));
        if (!isNaN(dateObj.getTime())) {
          const month = dateObj.toLocaleString("en-US", { month: "long" });
          const dayNum = dateObj.getDate();
          const getOrdinal = (n: number) => {
            const s = ["th", "st", "nd", "rd"];
            const v = n % 100;
            return n + (s[(v - 20) % 10] || s[v] || s[0]);
          };
          onSuccess?.(`${month} ${getOrdinal(dayNum)}`, dueDateString);
        } else {
          onSuccess?.(dueDateString, dueDateString);
        }
      } else {
        onSuccess?.(dueDateString, dueDateString);
      }
      onClose();
    } catch (err: unknown) {
      console.warn(err);
      const msg =
        err instanceof Error ? err.message : "Failed to schedule task.";
      setError(msg);
      onCheckResult?.(msg);
    } finally {
      setIsScheduling(false);
    }
  };

  const getDaysInMonth = (year: number, month: number) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (year: number, month: number) => {
    return new Date(year, month, 1).getDay();
  };

  const handleDateSelect = (year: number, month: number, day: number) => {
    const d = new Date(year, month, day);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const dateStr = `${yyyy}-${mm}-${dd}`;

    setDueDateString(dateStr);

    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    if (d.toDateString() === today.toDateString()) {
      setDueDateText("Today");
    } else if (d.toDateString() === tomorrow.toDateString()) {
      setDueDateText("Tomorrow");
    } else {
      setDueDateText(
        d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      );
    }

    setShowCalendar(false);
  };

  const chooseBaseline = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    if (
      !Number.isSafeInteger(days) ||
      days < 1 ||
      isNaN(date.getTime()) ||
      date.getFullYear() > 9999
    ) {
      setBaselineChosen(false);
      return;
    }
    handleDateSelect(date.getFullYear(), date.getMonth(), date.getDate());
    setBaselineChosen(true);
  };

  const renderCalendar = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);

    const days = [];
    for (let i = 0; i < firstDay; i++) {
      days.push(<div key={`empty-${i}`} className="cal-day empty"></div>);
    }

    const todayDate = new Date();
    const todayStr = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, "0")}-${String(todayDate.getDate()).padStart(2, "0")}`;

    for (let day = 1; day <= daysInMonth; day++) {
      const yyyy = year;
      const mm = String(month + 1).padStart(2, "0");
      const dd = String(day).padStart(2, "0");
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const count = taskCounts[dateStr] || 0;

      const isSelected = dueDateString === dateStr;
      const isToday = todayStr === dateStr;

      days.push(
        <button
          key={day}
          type="button"
          aria-label={`${currentMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })} ${day}${count > 0 ? `, ${count} scheduled task${count === 1 ? "" : "s"}` : ""}`}
          className={`cal-day ${isSelected ? "selected" : ""} ${isToday && !isSelected ? "is-today" : ""}`}
          onClick={() => handleDateSelect(year, month, day)}
        >
          <span className="cal-date-num">{day}</span>
          {count > 0 && <span className="cal-task-count">{count}</span>}
        </button>,
      );
    }

    return (
      <div className="calendar-popover">
        <div className="cal-header">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setCurrentMonth(new Date(year, month - 1, 1))}
          >
            &lt;
          </button>
          <span>
            {currentMonth.toLocaleDateString(undefined, {
              month: "long",
              year: "numeric",
            })}
          </span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setCurrentMonth(new Date(year, month + 1, 1))}
          >
            &gt;
          </button>
        </div>
        <div className="cal-grid">
          <div className="cal-dow">Su</div>
          <div className="cal-dow">Mo</div>
          <div className="cal-dow">Tu</div>
          <div className="cal-dow">We</div>
          <div className="cal-dow">Th</div>
          <div className="cal-dow">Fr</div>
          <div className="cal-dow">Sa</div>
          {days}
        </div>
      </div>
    );
  };

  const getPriorityColor = (p: number) => {
    switch (p) {
      case 4:
        return "#d1453b"; // P1
      case 3:
        return "#eb8909"; // P2
      case 2:
        return "#246fe0"; // P3
      default:
        return "currentColor"; // P4
    }
  };

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    let text = e.target.value;

    // Autoclose logic on type
    setShowCalendar(false);
    setShowPriorityDropdown(false);
    setShowProjectSelectDropdown(false);

    // Project hashtag parsing
    const hashtagMatch = text.match(/#(\S*)$/);
    if (hashtagMatch) {
      setShowProjectDropdown(true);
      setProjectSearchQuery(hashtagMatch[1].toLowerCase());
    } else {
      setShowProjectDropdown(false);
    }

    // Date parsing
    const tomRegex = /(^|\s)(tom|tomorrow)(\s|$)/i;
    if (tomRegex.test(text)) {
      text = text.replace(tomRegex, "$1$3");
      setDueDateText("Tomorrow");
      const d = new Date();
      d.setDate(d.getDate() + 1);
      setDueDateString(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
      );
    }

    const todRegex = /(^|\s)(tod|today)(\s|$)/i;
    if (todRegex.test(text)) {
      text = text.replace(todRegex, "$1$3");
      setDueDateText("Today");
      const d = new Date();
      setDueDateString(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
      );
    }

    const shorthandRegex = /(^|\s)(\d+d|\d+w|\d+m)(\s|$)/i;
    const shorthandMatch = text.match(shorthandRegex);
    if (shorthandMatch) {
      text = text.replace(shorthandRegex, "$1$3");
      const matchText = shorthandMatch[2].toLowerCase();
      const num = parseInt(matchText.replace(/\D/g, ""));
      const unit = matchText.includes("d")
        ? "d"
        : matchText.includes("w")
          ? "w"
          : "m";

      const d = new Date();
      let label = "";

      if (unit === "d") {
        d.setDate(d.getDate() + num);
        label = `In ${num} Day${num === 1 ? "" : "s"}`;
      } else if (unit === "w") {
        d.setDate(d.getDate() + num * 7);
        label = `In ${num} Week${num === 1 ? "" : "s"}`;
      } else if (unit === "m") {
        d.setDate(d.getDate() + num * 30);
        label = `In ${num} Month${num === 1 ? "" : "s"}`;
      }

      setDueDateText(label);
      setDueDateString(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
      );
    }

    // Priority parsing (p1, p2, p3, p4)
    const pRegex = /(^|\s)p([1-4])(\s|$)/i;
    const pMatch = text.match(pRegex);
    if (pMatch) {
      text = text.replace(pRegex, "$1$3");
      const pLevel = parseInt(pMatch[2]);
      const apiPriority = 5 - pLevel; // p1->4, p2->3, p3->2, p4->1
      setPriority(apiPriority);
    }

    // Clean up double spaces
    text = text.replace(/\s{2,}/g, " ");
    if (text.startsWith(" ")) text = text.substring(1);

    setTaskContent(text);
  };

  const handleProjectSelect = (p: Project) => {
    setSelectedProjectId(p.id);
    setShowProjectDropdown(false);
    setTaskContent((prev) => prev.replace(/#\S*$/, "").trim() + " ");
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isScheduling) {
        void handleSchedule();
      }
    }
  };

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(projectSearchQuery),
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (matchingTasks) return;
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "Enter" && !e.shiftKey) {
        const activeElem = document.activeElement;
        const isDropdownButton =
          activeElem?.tagName === "BUTTON" ||
          activeElem?.tagName === "INPUT" ||
          activeElem?.classList.contains("project-dropdown-item") ||
          activeElem?.classList.contains("segment-btn") ||
          activeElem?.classList.contains("action-pill");
        if (!isDropdownButton && !isScheduling) {
          e.preventDefault();
          void handleSchedule();
        }
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  });

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
      inputRef.current.style.height = `${inputRef.current.scrollHeight}px`;
    }
  }, []);

  if (!isOpen || !quiz) return null;

  if (matchingTasks) {
    return (
      <ScheduleManagementDialog
        tasks={matchingTasks}
        projects={projects}
        onClose={() => {
          setError("");
          setMatchingTasks(null);
        }}
        onDeleteTask={deleteTask}
        onTasksChange={setMatchingTasks}
        onResult={(message) => onCheckResult?.(message)}
        onAllDeleted={onClose}
      />
    );
  }

  return (
    <div className="modal-overlay">
      <div
        className="modal-content quick-add-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Schedule Task"
      >
        {error && (
          <div className="error-message" role="alert" aria-live="assertive">
            {error}
          </div>
        )}

        {recommendation && (
          <div className="review-schedule-context">
            Recommended {recommendation.dueDate} for{" "}
            {recommendation.scope === "incorrect"
              ? `${recommendation.questionIds.length} incorrect questions`
              : `all ${recommendation.questionIds.length} questions`}
            {recommendation.scope === "full"
              ? ". Changing the date also updates this quiz's learning interval."
              : ". The full-review recovery interval stays separate."}
          </div>
        )}

        {recommendation?.scope === "full" && historyStatus === "checking" && (
          <p role="status">Checking learning history…</p>
        )}
        {recommendation?.scope === "full" && historyStatus === "error" && (
          <div role="alert">
            Unable to check learning history. Retry before scheduling.
            <button
              type="button"
              className="button-secondary"
              onClick={() => setHistoryRetry((value) => value + 1)}
            >
              Retry history check
            </button>
          </div>
        )}
        {recommendation?.scope === "full" &&
          historyStatus === "ready" &&
          baselineRequired && (
            <fieldset className="review-baseline" disabled={isScheduling}>
              <legend>Set your starting review interval</legend>
              <p>
                How many days until your next full review? Future successful
                reviews advance from this interval.
              </p>
              <div className="review-baseline-options">
                {[1, 3, 7, 14, 30].map((days) => (
                  <button
                    type="button"
                    className="action-pill"
                    key={days}
                    onClick={() => {
                      setCustomInterval("");
                      chooseBaseline(days);
                    }}
                  >
                    {days} {days === 1 ? "day" : "days"}
                  </button>
                ))}
                <label>
                  Custom days
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={customInterval}
                    onChange={(event) => {
                      setCustomInterval(event.target.value);
                      chooseBaseline(Number(event.target.value));
                    }}
                  />
                </label>
              </div>
              <p>
                Your selected date sets the starting interval when you add the
                task.
              </p>
            </fieldset>
          )}

        <div
          className="quick-add-input-wrapper"
          style={{ position: "relative" }}
          ref={hashProjRef}
        >
          <textarea
            ref={inputRef}
            className="quick-add-input"
            value={taskContent}
            onChange={handleContentChange}
            onKeyDown={handleInputKeyDown}
            placeholder="Task name"
            aria-label="Task name"
            rows={1}
            style={{ resize: "none", overflow: "hidden" }}
          />
          <textarea
            className="quick-add-input quick-add-desc"
            value={taskDescription}
            onChange={(e) => setTaskDescription(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Description"
            aria-label="Task description"
            rows={1}
            style={{
              fontSize: "13px",
              color: "var(--text-secondary)",
              resize: "none",
            }}
          />
          {showProjectDropdown && filteredProjects.length > 0 && (
            <div className="project-dropdown">
              {filteredProjects.map((p) => (
                <button
                  key={p.id}
                  className="project-dropdown-item"
                  onClick={() => handleProjectSelect(p)}
                >
                  <span
                    style={{
                      color: "var(--text-secondary)",
                      marginRight: "8px",
                    }}
                  >
                    #
                  </span>
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="quick-add-actions">
          <div className="quick-add-action-group">
            <div style={{ position: "relative" }} ref={calRef}>
              <button
                className="action-pill date-pill"
                onClick={() => setShowCalendar(!showCalendar)}
                aria-label="Select due date"
                aria-expanded={showCalendar}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>
                {dueDateText}
              </button>
              {showCalendar && renderCalendar()}
            </div>

            <div style={{ position: "relative" }} ref={priRef}>
              <button
                className="action-pill"
                onClick={() => setShowPriorityDropdown(!showPriorityDropdown)}
                aria-label="Select priority"
                aria-expanded={showPriorityDropdown}
              >
                <svg
                  className="action-icon flag-icon"
                  style={{ color: getPriorityColor(priority) }}
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill={priority > 1 ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
                  <line x1="4" y1="22" x2="4" y2="15"></line>
                </svg>
                <span style={{ marginLeft: "16px" }}>
                  Priority {5 - priority}
                </span>
              </button>
              {showPriorityDropdown && (
                <div className="project-dropdown" style={{ minWidth: "120px" }}>
                  {[4, 3, 2, 1].map((p) => (
                    <button
                      key={p}
                      className="project-dropdown-item"
                      onClick={() => {
                        setPriority(p);
                        setShowPriorityDropdown(false);
                      }}
                    >
                      <svg
                        style={{
                          color: getPriorityColor(p),
                          marginRight: "8px",
                        }}
                        xmlns="http://www.w3.org/2000/svg"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill={p > 1 ? "currentColor" : "none"}
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
                        <line x1="4" y1="22" x2="4" y2="15"></line>
                      </svg>
                      Priority {5 - p}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div style={{ position: "relative" }} ref={projRef}>
              <button
                className="action-pill"
                onClick={() =>
                  setShowProjectSelectDropdown(!showProjectSelectDropdown)
                }
                disabled={loading || projects.length === 0}
                aria-label="Select project"
                aria-expanded={showProjectSelectDropdown}
              >
                <svg
                  className="action-icon"
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                </svg>
                <span style={{ marginLeft: "16px" }}>
                  {projects.find((p) => p.id === selectedProjectId)?.name ||
                    "Inbox"}
                </span>
              </button>
              {showProjectSelectDropdown && (
                <div className="project-dropdown">
                  {projects.map((p) => (
                    <button
                      key={p.id}
                      className="project-dropdown-item"
                      onClick={() => {
                        setSelectedProjectId(p.id);
                        setShowProjectSelectDropdown(false);
                      }}
                    >
                      <span
                        style={{
                          color: "var(--text-secondary)",
                          marginRight: "8px",
                        }}
                      >
                        #
                      </span>
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div style={{ position: "relative" }} ref={infoRef}>
              <button
                className="action-pill"
                onClick={() => setShowInfoDropdown(!showInfoDropdown)}
                title="Typing Shortcuts"
                style={{ padding: "0 8px" }}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="12" y1="16" x2="12" y2="12"></line>
                  <line x1="12" y1="8" x2="12.01" y2="8"></line>
                </svg>
              </button>
              {showInfoDropdown && (
                <div
                  className="project-dropdown"
                  style={{
                    minWidth: "220px",
                    padding: "12px",
                    fontSize: "13px",
                    color: "var(--text-secondary)",
                    whiteSpace: "normal",
                    lineHeight: "1.5",
                    left: "0",
                    zIndex: 100,
                  }}
                >
                  <div
                    style={{
                      marginBottom: "10px",
                      fontWeight: "bold",
                      color: "var(--text-primary)",
                    }}
                  >
                    Typing Shortcuts
                  </div>
                  <div style={{ marginBottom: "6px" }}>
                    <b>today / tod</b>: Schedule for today
                  </div>
                  <div style={{ marginBottom: "6px" }}>
                    <b>tomorrow / tom</b>: Schedule for tomorrow
                  </div>
                  <div style={{ marginBottom: "6px" }}>
                    <b>Xd</b>: Schedule in X days (e.g., 7d, 14d)
                  </div>
                  <div style={{ marginBottom: "6px" }}>
                    <b>Xw</b>: Schedule in X weeks (e.g., 1w, 2w)
                  </div>
                  <div style={{ marginBottom: "6px" }}>
                    <b>Xm</b>: Schedule in X months (e.g., 1m, 2m)
                  </div>
                  <div style={{ marginBottom: "6px" }}>
                    <b>p1-p4</b>: Set priority (e.g., p1)
                  </div>
                  <div>
                    <b>#project</b>: Assign to project (e.g., #Inbox)
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className="quick-add-footer"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <button
                className="button-secondary"
                onClick={() => void handleCheckSchedule()}
                disabled={isCheckingSchedule}
                title="Check if scheduled"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  padding: "0.4rem 0.75rem",
                  fontSize: "0.85rem",
                }}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                {isCheckingSchedule ? "Checking..." : "Check"}
              </button>
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button className="button-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                className="button-primary"
                onClick={() => void handleSchedule()}
                disabled={isScheduling || !!error || !!scheduleBlocked}
              >
                {isScheduling ? "Adding..." : "Add Task"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
