// @vitest-environment jsdom
import { StrictMode, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassworkAttachment, TeacherClasswork } from "@/types/classwork";

const toastErrorMock = vi.fn();
const toastSuccessMock = vi.fn();

vi.mock("@/components/retroui/Toast", () => ({
  useToast: () => ({ error: toastErrorMock, success: toastSuccessMock }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn(), apiUpload: vi.fn() };
});

import * as api from "@/lib/api";
import EditClassworkModal from "./edit-classwork";

const originalAttachments: ClassworkAttachment[] = [
  {
    classwork_attachment_id: 101,
    file_name: "lesson-video.mp4",
    file_type: "video/mp4",
    file_size: 2048,
  },
  {
    classwork_attachment_id: 102,
    file_name: "worksheet.pdf",
    file_type: "application/pdf",
    file_size: 1024,
  },
];

const baseClasswork: TeacherClasswork = {
  classwork_id: 58,
  title: "Published Activity",
  description: "Record your experiment",
  instructions: "Upload a short demonstration.",
  classwork_type: "ACTIVITY",
  classwork_category: "PERFORMANCE_TASK",
  total_points: 100,
  subject_id: 7,
  subject_name: "Science 7",
  is_published: true,
  is_locked: false,
  is_archived: false,
  show_scores: true,
  attachments: originalAttachments,
  reference_links: [],
  linked_lessons: [],
  rubric_levels: [
    { level_name: "Excellent", points: 100, description: "Complete", display_order: 0 },
  ],
  assignments: [
    {
      classwork_assignment_id: 90,
      classwork_id: 58,
      class_id: 1,
      title: "Section A",
      due_date: null,
      lock_date: null,
      allow_late_submissions: false,
      max_attempts: 1,
      is_published: true,
      show_scores: true,
    },
  ],
};

let persistedAttachments: ClassworkAttachment[];
let nextAttachmentId: number;

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function currentClasswork(): TeacherClasswork {
  return { ...baseClasswork, attachments: persistedAttachments.map((item) => ({ ...item })) };
}

beforeEach(() => {
  toastErrorMock.mockReset();
  toastSuccessMock.mockReset();
  vi.mocked(api.apiFetch).mockClear();
  vi.mocked(api.apiUpload).mockClear();
  persistedAttachments = originalAttachments.map((item) => ({ ...item }));
  nextAttachmentId = 200;

  vi.mocked(api.apiFetch).mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (path.includes("/teacher/classes")) {
      return response([
        {
          subject_load_id: 1,
          class_id: 1,
          section_name: "Section A",
          grade_level: "Grade 7",
          subject_id: 7,
          subject_name: "Science 7",
        },
      ]);
    }
    if (path.includes("/lessons")) return response([]);
    if (method === "DELETE") {
      const id = Number(path.split("/").at(-1));
      persistedAttachments = persistedAttachments.filter(
        (attachment) => attachment.classwork_attachment_id !== id,
      );
      return response({ message: "Attachment deleted" });
    }
    return response(currentClasswork());
  });

  vi.mocked(api.apiUpload).mockImplementation(async (_path, formData) => {
    const file = formData.get("file") as File;
    const attachment: ClassworkAttachment = {
      classwork_attachment_id: nextAttachmentId++,
      file_name: file.name,
      file_type: file.type,
      file_size: file.size,
    };
    persistedAttachments.push(attachment);
    return response(attachment);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderEditor(props: Partial<React.ComponentProps<typeof EditClassworkModal>> = {}) {
  const onClose = props.onClose ?? vi.fn();
  const onSuccess = props.onSuccess ?? vi.fn();
  const result = render(
    <StrictMode>
      <EditClassworkModal
        isOpen
        classwork={baseClasswork}
        onClose={onClose}
        onSuccess={onSuccess}
        {...props}
      />
    </StrictMode>,
  );
  return { ...result, onClose, onSuccess };
}

function mutationCalls() {
  return vi.mocked(api.apiFetch).mock.calls.filter(([, init]) =>
    ["POST", "PUT", "PATCH", "DELETE"].includes(init?.method ?? "GET"),
  );
}

function fileInput() {
  const input = document.querySelector('input[type="file"]');
  expect(input).toBeTruthy();
  return input as HTMLInputElement;
}

describe("EditClassworkModal attachment integrity", () => {
  it("does not mutate classwork when a saved card is clicked or its video preview is opened and closed", async () => {
    renderEditor();
    expect(await screen.findByText("lesson-video.mp4")).toBeTruthy();

    fireEvent.click(screen.getByText("lesson-video.mp4"));
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByText("Preview: lesson-video.mp4")).toBeTruthy();
    expect(mutationCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /close preview/i }));
    expect(screen.getByText("worksheet.pdf")).toBeTruthy();
    expect(screen.getByText("lesson-video.mp4")).toBeTruthy();
    expect(mutationCalls()).toHaveLength(0);
  });

  it("keeps add, preview, remove-pending, cancel, and save controls non-submitting", async () => {
    renderEditor();
    const video = new File(["video"], "pending.mp4", { type: "video/mp4" });
    fireEvent.change(fileInput(), { target: { files: [video] } });
    expect(await screen.findByText("pending.mp4")).toBeTruthy();
    expect(mutationCalls()).toHaveLength(0);

    expect(
      screen.getAllByRole("button", { name: "Preview" }).every(
        (button) => button.getAttribute("type") === "button",
      ),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Cancel" }).getAttribute("type")).toBe("button");
    expect(screen.getByRole("button", { name: /save changes/i }).getAttribute("type")).toBe("button");

    fireEvent.click(screen.getByRole("button", { name: "Remove pending.mp4" }));
    expect(screen.queryByText("pending.mp4")).toBeNull();
    expect(mutationCalls()).toHaveLength(0);
  });

  it("queues a saved attachment removal locally and discards it when the editor is closed", async () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Reopen editor</button>
          <EditClassworkModal
            isOpen={open}
            classwork={baseClasswork}
            onClose={() => setOpen(false)}
            onSuccess={vi.fn()}
          />
        </>
      );
    }

    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove worksheet.pdf" }));
    expect(screen.queryByText("worksheet.pdf")).toBeNull();
    expect(mutationCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Reopen editor" }));
    expect(await screen.findByText("worksheet.pdf")).toBeTruthy();
    expect(screen.getByText("lesson-video.mp4")).toBeTruthy();
    expect(mutationCalls()).toHaveLength(0);
  });

  it("deletes only a selected saved attachment after an explicit save", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Remove worksheet.pdf" }));
    expect(mutationCalls()).toHaveLength(0);

    const save = screen.getByRole("button", { name: /save changes/i });
    fireEvent.click(save);
    fireEvent.click(save);

    await waitFor(() => {
      const deletes = mutationCalls().filter(([, init]) => init?.method === "DELETE");
      expect(deletes).toHaveLength(1);
      expect(deletes[0][0]).toContain("/attachments/102");
    });
    expect(mutationCalls()).toHaveLength(1);
    expect(persistedAttachments.map((item) => item.classwork_attachment_id)).toEqual([101]);
    expect(toastSuccessMock).toHaveBeenCalledTimes(1);
  });

  it("uploads pending video and document files without deleting or duplicating saved materials", async () => {
    renderEditor();
    const files = [
      new File(["video"], "new-video.mp4", { type: "video/mp4" }),
      new File(["pdf"], "new-document.pdf", { type: "application/pdf" }),
    ];
    fireEvent.change(fileInput(), { target: { files } });
    expect(await screen.findByText("new-video.mp4")).toBeTruthy();
    expect(screen.getByText("new-document.pdf")).toBeTruthy();
    expect(mutationCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(vi.mocked(api.apiUpload)).toHaveBeenCalledTimes(2));
    expect(mutationCalls().filter(([, init]) => init?.method === "DELETE")).toHaveLength(0);
    expect(persistedAttachments.map((item) => item.file_name)).toEqual([
      "lesson-video.mp4",
      "worksheet.pdf",
      "new-video.mp4",
      "new-document.pdf",
    ]);
  });

  it("does not delete a queued saved attachment when a pending upload fails", async () => {
    vi.mocked(api.apiUpload).mockResolvedValueOnce(
      response({ detail: "Upload rejected" }, 500),
    );
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Remove worksheet.pdf" }));
    fireEvent.change(fileInput(), {
      target: { files: [new File(["video"], "retry.mp4", { type: "video/mp4" })] },
    });

    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledTimes(1));
    expect(mutationCalls().filter(([, init]) => init?.method === "DELETE")).toHaveLength(0);
    expect(persistedAttachments).toHaveLength(2);
    expect(screen.getByText("retry.mp4")).toBeTruthy();
  });
});
