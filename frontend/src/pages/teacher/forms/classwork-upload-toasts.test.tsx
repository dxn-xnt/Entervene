// @vitest-environment jsdom
import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TeacherClasswork } from "@/types/classwork";

const toastErrorMock = vi.fn();
const toastSuccessMock = vi.fn();

vi.mock("@/components/retroui/Toast", () => ({
  useToast: () => ({
    error: toastErrorMock,
    success: toastSuccessMock,
  }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    apiFetch: vi.fn(),
    apiUpload: vi.fn(),
  };
});

import * as api from "@/lib/api";
import EditClassworkModal from "./edit-classwork";

const baseClasswork: TeacherClasswork = {
  classwork_id: 58,
  title: "Published Activity",
  description: "Record your experiment",
  instructions: "Upload a short MP4 demonstration.",
  classwork_type: "ACTIVITY",
  classwork_category: "PERFORMANCE_TASK",
  total_points: 100,
  subject_id: 7,
  subject_name: "Science 7",
  is_published: true,
  is_archived: false,
  show_scores: true,
  auto_ai_feedback_enabled: false,
  has_submissions: false,
  has_graded_submissions: false,
  attachments: [],
  reference_links: [],
  linked_lessons: [],
  rubric_levels: [
    { level_name: "Excellent", points: 100, description: "Complete", display_order: 0 },
  ],
  assignments: [
    {
      classwork_assignment_id: 90,
      class_id: 1,
      title: "Section A",
      due_date: null,
      lock_date: null,
      allow_late_submissions: false,
      max_attempts: 1,
      is_published: true,
    },
  ],
} as unknown as TeacherClasswork;

beforeEach(() => {
  toastErrorMock.mockReset();
  toastSuccessMock.mockReset();
  vi.mocked(api.apiFetch).mockImplementation(async (path: string) => {
    if (path.includes("/teacher/classes")) {
      return new Response(
        JSON.stringify([
          {
            subject_load_id: 1,
            class_id: 1,
            section_name: "Section A",
            grade_level: "Grade 7",
            subject_id: 7,
            subject_name: "Science 7",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (path.includes("/lessons")) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify(baseClasswork), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderEditModal(onSuccess = vi.fn(), onClose = vi.fn()) {
  return render(
    <StrictMode>
      <EditClassworkModal
        isOpen
        classwork={baseClasswork}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </StrictMode>,
  );
}

describe("EditClassworkModal video upload toast notifications", () => {
  it("selecting a valid 49.74 MiB MP4 in StrictMode triggers zero error toasts", async () => {
    renderEditModal();
    const input = await waitFor(() => {
      const el = document.querySelector('input[type="file"]');
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    });

    const video = new File(["\x00\x00\x00\x18ftypmp42"], "demo-49mb.mp4", {
      type: "video/mp4",
    });
    Object.defineProperty(video, "size", { value: Math.round(49.74 * 1024 * 1024) });

    fireEvent.change(input, { target: { files: [video] } });

    expect(await screen.findByText("demo-49mb.mp4")).toBeTruthy();
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("selecting an invalid file in StrictMode triggers exactly one non-empty error toast", async () => {
    renderEditModal();
    const input = await waitFor(() => {
      const el = document.querySelector('input[type="file"]');
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    });

    const badFile = new File(["binary"], "clip.avi", { type: "video/x-msvideo" });
    fireEvent.change(input, { target: { files: [badFile] } });

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledTimes(1));
    const arg = toastErrorMock.mock.calls[0][0] as { title: string };
    expect(arg.title.trim().length).toBeGreaterThan(0);
    expect(arg.title).toContain("not supported");
  });

  it("shows one meaningful error toast on backend failure and retains selected file for retry", async () => {
    vi.mocked(api.apiUpload).mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "The attachment could not be saved. Please try again." }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderEditModal();
    const input = await waitFor(() => {
      const el = document.querySelector('input[type="file"]');
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    });

    const video = new File(["\x00\x00\x00\x18ftypmp42"], "retry-video.mp4", {
      type: "video/mp4",
    });
    fireEvent.change(input, { target: { files: [video] } });
    expect(await screen.findByText("retry-video.mp4")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledTimes(1));
    const arg = toastErrorMock.mock.calls[0][0] as { title: string };
    expect(arg.title).toContain("The attachment could not be saved. Please try again.");
    // Selected file remains queued for retry.
    expect(screen.getByText("retry-video.mp4")).toBeTruthy();
  });

  it("falls back to a meaningful error toast when backend error body is empty or malformed", async () => {
    vi.mocked(api.apiUpload).mockResolvedValueOnce(
      new Response("not-json", { status: 502 }),
    );

    renderEditModal();
    const input = await waitFor(() => {
      const el = document.querySelector('input[type="file"]');
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    });

    const video = new File(["\x00\x00\x00\x18ftypmp42"], "malformed-err.mp4", {
      type: "video/mp4",
    });
    fireEvent.change(input, { target: { files: [video] } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledTimes(1));
    const arg = toastErrorMock.mock.calls[0][0] as { title: string };
    expect(arg.title).toContain("Unable to upload malformed-err.mp4.");
  });

  it("reports a single success toast on successful upload and zero error toasts", async () => {
    vi.mocked(api.apiUpload).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          classwork_attachment_id: 501,
          file_name: "ok-video.mp4",
          file_type: "video/mp4",
          file_size: 2048,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    renderEditModal();
    const input = await waitFor(() => {
      const el = document.querySelector('input[type="file"]');
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    });

    const video = new File(["\x00\x00\x00\x18ftypmp42"], "ok-video.mp4", {
      type: "video/mp4",
    });
    fireEvent.change(input, { target: { files: [video] } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(toastSuccessMock).toHaveBeenCalledTimes(1));
    expect(toastSuccessMock).toHaveBeenCalledWith({ title: "Classwork updated successfully." });
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("cancelling an upload shows an inline warning notice without firing an error toast", async () => {
    vi.mocked(api.apiUpload).mockImplementationOnce(
      (_path, _body, opts) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = typeof opts === "function" ? undefined : opts?.signal;
          signal?.addEventListener("abort", () => {
            reject(new DOMException("Upload cancelled.", "AbortError"));
          });
        }),
    );

    renderEditModal();
    const input = await waitFor(() => {
      const el = document.querySelector('input[type="file"]');
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    });

    const video = new File(["\x00\x00\x00\x18ftypmp42"], "cancel-video.mp4", {
      type: "video/mp4",
    });
    fireEvent.change(input, { target: { files: [video] } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    const cancelBtn = await screen.findByRole("button", { name: /cancel upload/i });
    fireEvent.click(cancelBtn);

    expect(await screen.findByText(/Upload cancelled\./i)).toBeTruthy();
    expect(toastErrorMock).not.toHaveBeenCalled();
    expect(screen.getByText("cancel-video.mp4")).toBeTruthy();
  });
});
