"use client";

import { DatePicker } from "@/components/retroui/DatePicker";
import {
  DEADLINE_FUTURE_ERROR,
  getMinFutureDeadlineInput,
  validateFutureDeadline,
} from "@/lib/deadline-validation";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  FileText,
  Plus,
  Trash2,
  Video,
  X,
} from "lucide-react";
import Field from "@/components/admin/classes/fields/Field";
import { Button } from "@/components/teacher/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/retroui/Tooltip";
import { Text } from "@/components/retroui/Text";
import { Dialog } from "@/components/retroui/Dialog";
import { Card } from "@/components/retroui/Card";
import { Select } from "@/components/retroui/Select";
import { Input } from "@/components/retroui/Input";
import { FormMessage } from "@/components/retroui/FormMessage";
import { Alert } from "@/components/retroui/Alert";
import { Badge } from "@/components/retroui/Badge";
import { useToast } from "@/components/retroui/Toast";
import { ClassworkSettingRow } from "@/components/classwork-setting-row";
import { VideoFilePreview } from "@/components/video-file-preview";
import {
  apiFetch,
  apiUpload,
  formatUploadErrorResponse,
  isUploadCancelledError,
} from "@/lib/api";
import {
  emptyClassworkDraft,
  formatFileSize,
  isVideoFile,
  isReadingType,
  validateAttachmentSelection,
} from "@/lib/classwork-utils";
import type {
  ClassworkKind,
  CreateDraft,
  TeacherClassLoad,
  TeacherLesson,
} from "@/types/classwork";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { ActivityRubricEditor } from "@/components/activity-rubric-editor";
import {
  activityRubricMaximum,
  defaultActivityRubric,
  scaleRubricLevels,
  validateActivityRubric,
} from "@/lib/classwork-utils";
import type { ActivityRubricLevel } from "@/types/classwork";
import type {
  TeacherInterventionDetail,
  RemediationFocus,
  OriginalExamination,
  RemediationClassworkTarget,
  RemediationResource,
  InterventionRecipientScopes,
  ResourceRecipientScope,
} from "@/lib/teacher-interventions-api";
import { categoryFromFocus } from "@/lib/remediation-authoring";
import { RemediationTeacherGuidanceBanner } from "./remediation-teacher-guidance-banner";
import { InterventionResourceRecipientSelector } from "./intervention-resource-recipient-selector";
import { ReferenceLinkEditor } from "@/components/classwork-reference-links";
import {
  validateReferenceLinks,
  type ReferenceLinkDraft,
} from "@/lib/classwork-reference-links";

export interface InterventionResourceContext {
  interventionId: number;
  studentId: string;
  studentName: string;
  classId: number;
  className: string;
  subjectId: number;
  subjectName: string;
  academicPeriodId: number;
  recipientScopes?: InterventionRecipientScopes | null;
}

interface CreateClassworkModalProps {
  draftOnly?: boolean;
  nested?: boolean;
  selectedType: ClassworkKind;
  subjects: Array<{ id: number; name: string }>;
  loads: TeacherClassLoad[];
  initialSubjectId?: string;
  initialClassId?: number;
  initialLessonId?: number;
  initialTitle?: string;
  initialInstructions?: string;
  interventionResourceContext?: InterventionResourceContext | null;
  remediationDraft?: boolean;
  remediationTarget?: TeacherInterventionDetail | null;
  remediationFocus?: RemediationFocus | null;
  remediationGradeTreatment?:
    | "PRACTICE_ONLY"
    | "WRITTEN_WORK"
    | "PERFORMANCE_TASK"
    | "EXAMINATION"
    | null;
  remediationOriginalExam?: OriginalExamination | null;
  remediationOriginalTargets?: RemediationClassworkTarget[];
  initialTargetAssignmentId?: number | null;
  remediationReferences?: RemediationResource[];
  onClose: () => void;
  onSuccess: (created?: unknown) => void;
  onBack: () => void;
}

export default function CreateClassworkModal({
  draftOnly = false,
  nested = false,
  selectedType,
  subjects,
  loads,
  initialSubjectId,
  initialClassId,
  initialLessonId,
  initialTitle,
  initialInstructions,
  interventionResourceContext = null,
  remediationDraft = false,
  remediationTarget,
  remediationFocus = null,
  remediationGradeTreatment = null,
  remediationOriginalExam = null,
  remediationOriginalTargets = [],
  initialTargetAssignmentId = null,
  remediationReferences = [],
  onClose,
  onSuccess,
  onBack,
}: CreateClassworkModalProps) {
  const [createStep, setCreateStep] = useState<"details" | "assign">("details");
  const [selectedTargetId, setSelectedTargetId] = useState<number | null>(
    () => {
      if (
        initialTargetAssignmentId &&
        remediationOriginalTargets.some(
          (t) => t.assignment_id === initialTargetAssignmentId,
        )
      ) {
        return initialTargetAssignmentId;
      }
      return null;
    },
  );

  const selectedOriginalTarget = useMemo(() => {
    return (
      remediationOriginalTargets.find(
        (t) => t.assignment_id === selectedTargetId,
      ) ?? null
    );
  }, [remediationOriginalTargets, selectedTargetId]);

  const [draft, setDraft] = useState<CreateDraft>(() => {
    const preferredId =
      initialSubjectId &&
      subjects.some((s) => String(s.id) === String(initialSubjectId))
        ? String(initialSubjectId)
        : subjects[0]
          ? String(subjects[0].id)
          : "";
    const targetPoints = remediationOriginalExam
      ? String(remediationOriginalExam.total_points)
      : (remediationGradeTreatment === "WRITTEN_WORK" ||
            remediationGradeTreatment === "PERFORMANCE_TASK") &&
          selectedOriginalTarget
        ? String(selectedOriginalTarget.max_points)
        : emptyClassworkDraft.total_points;
    return {
      ...emptyClassworkDraft,
      title: initialTitle || "",
      instructions: initialInstructions || "",
      is_published:
        remediationDraft || draftOnly
          ? false
          : emptyClassworkDraft.is_published,
      classwork_category: remediationDraft
        ? remediationGradeTreatment === "PRACTICE_ONLY"
          ? ""
          : remediationGradeTreatment === "EXAMINATION"
            ? "QUARTERLY_ASSESSMENT"
            : remediationGradeTreatment || ""
        : categoryFromFocus(null),
      exam_subtype: remediationOriginalExam?.subtype ?? "",
      total_points: targetPoints,
      subject_id: preferredId,
    };
  });
  const isInterventionResourceMode = Boolean(
    interventionResourceContext && isReadingType(selectedType),
  );
  const isRemediationActivityCreation = Boolean(
    (remediationDraft || remediationTarget) && !isReadingType(selectedType),
  );
  const [recipientScope, setRecipientScope] =
    useState<ResourceRecipientScope>("THIS_STUDENT");
  const isSubjectLocked =
    Boolean(initialSubjectId) ||
    Boolean(remediationTarget) ||
    isInterventionResourceMode;
  const isLessonLocked = Boolean(initialLessonId);

  useEffect(() => {
    setRecipientScope("THIS_STUDENT");
  }, [interventionResourceContext?.interventionId]);

  useEffect(() => {
    if (
      initialSubjectId &&
      subjects.some(
        (subject) => String(subject.id) === String(initialSubjectId),
      )
    ) {
      setDraft((current) =>
        current.subject_id === String(initialSubjectId)
          ? current
          : { ...current, subject_id: String(initialSubjectId) },
      );
    }
  }, [initialSubjectId, subjects]);
  useEffect(() => {
    if (draftOnly) {
      setDraft((current) => ({ ...current, is_published: false }));
    }
  }, [draftOnly]);
  const [materials, setMaterials] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [referenceLinks, setReferenceLinks] = useState<ReferenceLinkDraft[]>(
    [],
  );
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>(() => {
    if (remediationTarget) return [remediationTarget.class_id];
    if (initialClassId) return [initialClassId];
    return [];
  });
  const [remediationRequestId] = useState(() => crypto.randomUUID());
  const [availableLessons, setAvailableLessons] = useState<TeacherLesson[]>([]);
  const toast = useToast();
  const [selectedLessonIds, setSelectedLessonIds] = useState<number[]>(() =>
    initialLessonId ? [initialLessonId] : [],
  );

  useEffect(() => {
    if (initialLessonId) {
      setSelectedLessonIds([initialLessonId]);
    }
  }, [initialLessonId]);

  useEffect(() => {
    if (initialClassId) {
      setSelectedClassIds([initialClassId]);
    }
  }, [initialClassId]);
  const [isLessonLoading, setIsLessonLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [validationError, setValidationError] = useState("");
  const inheritedOriginalRubric = useMemo(() => {
    if (
      !remediationDraft ||
      (remediationGradeTreatment !== "WRITTEN_WORK" &&
        remediationGradeTreatment !== "PERFORMANCE_TASK")
    ) {
      return null;
    }
    if (!selectedOriginalTarget?.rubric_levels?.length) {
      return null;
    }
    return selectedOriginalTarget.rubric_levels.map((level, index) => ({
      level_name: level.level_name,
      description: level.description,
      points: level.points,
      display_order: level.display_order ?? index,
    }));
  }, [remediationDraft, remediationGradeTreatment, selectedOriginalTarget]);

  const [rubricLevels, setRubricLevels] = useState<ActivityRubricLevel[]>(
    () => {
      const defaultLevels = defaultActivityRubric.map((level) => ({
        ...level,
      }));
      if (
        remediationDraft &&
        (remediationGradeTreatment === "WRITTEN_WORK" ||
          remediationGradeTreatment === "PERFORMANCE_TASK") &&
        remediationOriginalTargets.length
      ) {
        const target = remediationOriginalTargets.find(
          (t) => t.assignment_id === initialTargetAssignmentId,
        );
        if (target?.rubric_levels?.length) {
          return target.rubric_levels.map((level, index) => ({
            level_name: level.level_name,
            description: level.description,
            points: level.points,
            display_order: level.display_order ?? index,
          }));
        }
        return target
          ? scaleRubricLevels(defaultLevels, target.max_points)
          : defaultLevels;
      }
      return defaultLevels;
    },
  );

  useEffect(() => {
    if (
      !remediationDraft ||
      (remediationGradeTreatment !== "WRITTEN_WORK" &&
        remediationGradeTreatment !== "PERFORMANCE_TASK") ||
      !selectedOriginalTarget
    ) {
      return;
    }
    if (selectedOriginalTarget.rubric_levels?.length) {
      const cloned = selectedOriginalTarget.rubric_levels.map(
        (level, index) => ({
          level_name: level.level_name,
          description: level.description,
          points: level.points,
          display_order: level.display_order ?? index,
        }),
      );
      setRubricLevels(cloned);
      setDraft((cur) => ({
        ...cur,
        total_points: String(activityRubricMaximum(cloned)),
      }));
      return;
    }
    setDraft((cur) => ({
      ...cur,
      total_points: String(selectedOriginalTarget.max_points),
    }));
    if (selectedType === "ACTIVITY" || selectedType === "ASSIGNMENT") {
      const freshDefaults = defaultActivityRubric.map((level) => ({
        ...level,
      }));
      setRubricLevels(
        scaleRubricLevels(freshDefaults, selectedOriginalTarget.max_points),
      );
    }
  }, [
    remediationDraft,
    remediationGradeTreatment,
    selectedOriginalTarget,
    selectedType,
  ]);

  const [uploadNotice, setUploadNotice] = useState("");
  const uploadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
    };
  }, []);

  const setFormError = (msg: string) => {
    const trimmed = msg.trim();
    if (!trimmed) return;
    toast.error({ title: trimmed });
  };

  const selectedSubjectLoads = useMemo(() => {
    const filtered = loads.filter(
      (load) =>
        draft.subject_id && load.subject_id === Number(draft.subject_id),
    );
    const seen = new Set<number>();
    const unique: TeacherClassLoad[] = [];
    for (const load of filtered) {
      if (!seen.has(load.class_id)) {
        seen.add(load.class_id);
        unique.push(load);
      }
    }
    return unique.sort((a, b) => a.section_name.localeCompare(b.section_name));
  }, [draft.subject_id, loads]);

  const addMaterials = (files: FileList | null) => {
    if (!files) return;
    const selectedFiles = Array.from(files);
    const existing = new Set(
      materials.map((file) => `${file.name}-${file.size}`),
    );
    const next = [
      ...materials,
      ...selectedFiles.filter(
        (file) => !existing.has(`${file.name}-${file.size}`),
      ),
    ];
    const invalid = validateAttachmentSelection(next);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setUploadNotice("");
    setMaterials(next);
  };

  const removeMaterial = (index: number) => {
    setMaterials((current) =>
      current.filter((_, itemIndex) => itemIndex !== index),
    );
  };

  const toggleClass = (classId: number) => {
    if (remediationTarget) return;
    if (
      validationError ===
      "Select at least one section to assign this classwork."
    ) {
      setValidationError("");
    }
    setSelectedClassIds((current) =>
      current.includes(classId)
        ? current.filter((id) => id !== classId)
        : [...current, classId],
    );
  };

  const validateDetails = () => {
    if (!isRemediationActivityCreation) {
      const linksError = validateReferenceLinks(referenceLinks);
      if (linksError) return linksError;
    }
    if (!draft.subject_id) return "Choose a subject.";
    if (isInterventionResourceMode && selectedLessonIds.length === 0) {
      return "Choose a lesson for this reading.";
    }
    if (!draft.title.trim()) return "Topic title is required.";
    if (
      remediationDraft &&
      (draft.classwork_category === "QUARTERLY_ASSESSMENT" ||
        draft.classwork_category === "EXAMS") &&
      !draft.exam_subtype
    )
      return "Choose an Examination sub-type explicitly.";
    if (
      remediationGradeTreatment === "EXAMINATION" &&
      (!remediationOriginalExam ||
        draft.exam_subtype !== remediationOriginalExam.subtype ||
        Number(draft.total_points) !== remediationOriginalExam.total_points)
    )
      return "Remedial Examination must match the original subtype and maximum points.";
    if (
      remediationDraft &&
      (remediationGradeTreatment === "WRITTEN_WORK" ||
        remediationGradeTreatment === "PERFORMANCE_TASK")
    ) {
      if (!selectedOriginalTarget)
        return "Select the original classwork to link this remediation activity.";
      const targetMaxPoints = selectedOriginalTarget.max_points;
      const hasRubric =
        selectedType === "ACTIVITY" || selectedType === "ASSIGNMENT";
      const totalPoints = hasRubric
        ? activityRubricMaximum(rubricLevels)
        : Number(draft.total_points);
      if (Math.abs(totalPoints - targetMaxPoints) > 0.001) {
        return `Remedial classwork points (${totalPoints}) must equal the original classwork maximum points (${targetMaxPoints}).`;
      }
    }
    if (!isReadingType(selectedType)) {
      const hasRubric =
        selectedType === "ACTIVITY" || selectedType === "ASSIGNMENT";
      if (hasRubric) {
        const rubricError = validateActivityRubric(rubricLevels);
        if (rubricError) return rubricError;
      }
      const points = Number(draft.total_points);
      if (
        !hasRubric &&
        draft.total_points &&
        (!Number.isFinite(points) || points <= 0)
      ) {
        return "Total points must be greater than zero.";
      }
    }
    return "";
  };

  const goToAssignStep = () => {
    const validationError = validateDetails();
    if (validationError) {
      setValidationError(validationError);
      toast.error({ title: validationError });
      return;
    }
    setValidationError("");
    setSelectedClassIds((current) => {
      const validIds = new Set(
        selectedSubjectLoads.map((load) => load.class_id),
      );
      return current.filter((id) => validIds.has(id));
    });
    setCreateStep("assign");
  };

  useEffect(() => {
    if (!draft.subject_id) {
      setAvailableLessons([]);
      setSelectedLessonIds([]);
      return;
    }

    let isActive = true;
    setIsLessonLoading(true);

    const loadSubjectLessons = async () => {
      try {
        const subjectIdNum = Number(draft.subject_id);
        const relatedLoads = isInterventionResourceMode && interventionResourceContext
          ? [
              {
                class_id: interventionResourceContext.classId,
                academic_period_id:
                  interventionResourceContext.academicPeriodId,
              },
            ]
          : loads.filter((load) => load.subject_id === subjectIdNum);

        const fetchPromises: Promise<TeacherLesson[]>[] = [
          ...(!isInterventionResourceMode
            ? [apiFetch("/api/v1/lessons/my-lessons")
            .then(async (res) =>
              res.ok ? ((await res.json()) as TeacherLesson[]) : [],
            )
            .then((list) =>
              list.filter(
                (l) => Number(l.subject_id) === subjectIdNum && !l.is_archived,
              ),
            )
            .catch(() => [])]
            : []),
          ...relatedLoads.map(async (load) => {
            try {
              const periodQuery = load.academic_period_id
                ? `?academic_period_id=${load.academic_period_id}`
                : "";
              const res = await apiFetch(
                `/api/v1/lessons/my-class/${load.class_id}/subject/${draft.subject_id}${periodQuery}`,
              );
              return res.ok ? ((await res.json()) as TeacherLesson[]) : [];
            } catch {
              return [];
            }
          }),
        ];

        const results = await Promise.all(fetchPromises);
        if (!isActive) return;

        const uniqueLessons = new Map<number, TeacherLesson>();
        results.flat().forEach((lesson) => {
          if (lesson && !lesson.is_archived) {
            uniqueLessons.set(lesson.lesson_id, lesson);
          }
        });

        const lessons = [...uniqueLessons.values()].sort(
          (a, b) =>
            (a.order_index ?? 0) - (b.order_index ?? 0) ||
            a.title.localeCompare(b.title),
        );

        setAvailableLessons(lessons);
        setSelectedLessonIds((current) => {
          if (remediationFocus && !isInterventionResourceMode) {
            return remediationFocus.lesson_ids.filter((id) =>
              uniqueLessons.has(id),
            );
          }
          const filtered = current.filter((id) => uniqueLessons.has(id));
          if (filtered.length > 0) return filtered;
          if (initialLessonId && uniqueLessons.has(initialLessonId)) {
            return [initialLessonId];
          }
          return filtered;
        });
      } catch (err) {
        if (!isActive) return;
        setAvailableLessons([]);
        setSelectedLessonIds([]);
        setFormError(
          err instanceof Error
            ? err.message
            : "Unable to load lessons for this subject.",
        );
      } finally {
        if (isActive) {
          setIsLessonLoading(false);
        }
      }
    };

    void loadSubjectLessons();
    return () => {
      isActive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draft.subject_id,
    initialLessonId,
    interventionResourceContext,
    isInterventionResourceMode,
    loads,
    remediationFocus,
  ]);

  const handleCreateClasswork = async () => {
    const validationError = validateDetails();
    if (validationError) {
      setValidationError(validationError);
      toast.error({ title: validationError });
      setCreateStep("details");
      return;
    }
    if (!isInterventionResourceMode && selectedClassIds.length === 0) {
      const msg = "Select at least one section to assign this classwork.";
      setValidationError(msg);
      toast.error({ title: msg });
      return;
    }
    if (selectedLessonIds.length === 0) {
      const msg = "Select the lesson where this classwork should appear.";
      setValidationError(msg);
      toast.error({ title: msg });
      return;
    }
    if (!isReadingType(selectedType)) {
      const deadlineError = validateFutureDeadline(draft.due_date);
      if (deadlineError) {
        setValidationError(deadlineError);
        setCreateStep("assign");
        return;
      }
    }
    setValidationError("");

    setIsCreating(true);
    try {
      const isReading = isReadingType(selectedType);
      const totalPoints =
        selectedType === "ACTIVITY" || selectedType === "ASSIGNMENT"
          ? activityRubricMaximum(rubricLevels)
          : !isReading && draft.total_points
            ? Number(draft.total_points)
            : null;
      const formData = new FormData();
      formData.append("title", draft.title.trim());
      formData.append("description", draft.description.trim());
      formData.append("instructions", draft.instructions.trim());
      formData.append("classwork_type", selectedType);
      if (draft.classwork_category) {
        formData.append("classwork_category", draft.classwork_category);
      }
      if (draft.exam_subtype) {
        formData.append("exam_subtype", draft.exam_subtype);
      }
      if (totalPoints !== null) {
        formData.append("total_points", String(totalPoints));
      }
      if (selectedType === "ACTIVITY" || selectedType === "ASSIGNMENT") {
        formData.append("rubric_payload", JSON.stringify(rubricLevels));
      }
      formData.append("subject_id", String(draft.subject_id));
      formData.append(
        "is_published",
        String(draftOnly ? false : draft.is_published),
      );
      formData.append("show_scores", String(draft.show_scores));
      const autoAiSupported =
        !remediationDraft &&
        !remediationTarget &&
        (selectedType === "ASSIGNMENT" || selectedType === "ACTIVITY");
      formData.append(
        "auto_ai_feedback_enabled",
        String(autoAiSupported && draft.auto_ai_feedback_enabled),
      );
      const effectiveClassIds =
        isInterventionResourceMode && interventionResourceContext
          ? recipientScope === "ALL_SUBJECT_STUDENTS" &&
            interventionResourceContext.recipientScopes?.all_subject_students
              .class_ids.length
            ? interventionResourceContext.recipientScopes.all_subject_students
                .class_ids
            : [interventionResourceContext.classId]
          : selectedClassIds;
      formData.append("class_ids", JSON.stringify(effectiveClassIds));
      if (isInterventionResourceMode && interventionResourceContext) {
        formData.append(
          "intervention_id",
          String(interventionResourceContext.interventionId),
        );
        formData.append("recipient_scope", recipientScope);
      } else if (remediationTarget) {
        formData.append(
          "intervention_id",
          String(remediationTarget.intervention_id),
        );
        formData.append("remediation_request_id", remediationRequestId);
        if (selectedType !== "READING") {
          formData.append("max_attempts", "3");
        }
        if (
          remediationOriginalExam &&
          remediationGradeTreatment === "EXAMINATION"
        ) {
          formData.append(
            "original_exam_assignment_id",
            String(remediationOriginalExam.assignment_id),
          );
        } else if (
          selectedOriginalTarget &&
          (remediationGradeTreatment === "WRITTEN_WORK" ||
            remediationGradeTreatment === "PERFORMANCE_TASK")
        ) {
          formData.append(
            "original_classwork_assignment_id",
            String(selectedOriginalTarget.assignment_id),
          );
        }
      }
      formData.append("lesson_ids", JSON.stringify(selectedLessonIds));
      formData.append(
        "reference_links",
        JSON.stringify(
          isRemediationActivityCreation
            ? []
            : referenceLinks.map((link) => ({
                url: link.url.trim(),
                title: link.title.trim() || null,
              })),
        ),
      );
      if (draft.due_date) {
        formData.append("due_date", new Date(draft.due_date).toISOString());
      }
      formData.append(
        "allow_late_submissions",
        String(draft.allow_late_submissions),
      );
      if (draft.lock_date) {
        formData.append("lock_date", new Date(draft.lock_date).toISOString());
      }
      const selectedLoad = loads.find(
        (l) =>
          l.subject_id === Number(draft.subject_id) &&
          selectedClassIds.includes(l.class_id),
      );
      const academicPeriodId =
        (isInterventionResourceMode
          ? interventionResourceContext?.academicPeriodId
          : undefined) ??
        remediationTarget?.academic_period_id ??
        selectedLoad?.academic_period_id;
      if (academicPeriodId) {
        formData.append(
          "academic_period_id",
          String(academicPeriodId),
        );
      }

      if (!isRemediationActivityCreation) {
        materials.forEach((material) => formData.append("files", material));
      }

      setUploadNotice("");
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      if (materials.length) setUploadProgress(0);
      const createResponse = await apiUpload(
        "/api/v1/classwork-assignments/with-assignments",
        formData,
        {
          onProgress: materials.length ? setUploadProgress : undefined,
          signal: controller.signal,
        },
      );

      if (!createResponse.ok) {
        throw new Error(
          await formatUploadErrorResponse(createResponse, "Unable to create classwork."),
        );
      }
      const createdData = await createResponse.json();

      toast.success({ title: "Classwork created successfully." });
      onSuccess(createdData);
    } catch (err) {
      if (isUploadCancelledError(err)) {
        setUploadNotice(
          "Upload cancelled. Your classwork details and selected files were kept. If the server already finished creating the classwork, check your classwork list before retrying.",
        );
      } else {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message
            : "Unable to create classwork.";
        setFormError(message);
      }
    } finally {
      uploadAbortRef.current = null;
      setUploadProgress(null);
      setIsCreating(false);
    }
  };

  const createStepTitle =
    selectedType === "READING"
      ? "Create Reading"
      : selectedType === "ASSIGNMENT"
        ? "Create Assignment"
        : "Create Activity";

  const createStepNumber = createStep === "details" ? 1 : 2;
  const createStepTotal = 2;

  return (
    <>
      <Dialog.Content
        size="lg"
        className={nested ? "z-[1001]!" : undefined}
        overlay={
          nested ? { forceRender: true, className: "z-[1000]!" } : undefined
        }
      >
        <Dialog.Header position="fixed" asChild>
          <div className="flex items-center justify-between w-full">
            <div className="flex flex-row w-full justify-between items-center">
              <Text as="h5" className="font-sans text-xl font-bold">
                {createStepTitle}
              </Text>
              <p className="text-base font-semibold">
                Step {createStepNumber} of {createStepTotal}
              </p>
            </div>
            {/* <button
              type="button"
              onClick={onClose}
              disabled={isCreating}
              className="cursor-pointer text-white hover:text-gray-200"
            >
              <X size={18} />
            </button> */}
          </div>
        </Dialog.Header>

        <section className="flex flex-col gap-4 p-5 pr-3">
          {createStep === "details" && (
            <div className="grid gap-3">
              {remediationDraft && remediationTarget && (
                <RemediationTeacherGuidanceBanner
                  remediationTarget={remediationTarget}
                  remediationFocus={remediationFocus}
                  remediationGradeTreatment={remediationGradeTreatment}
                  remediationOriginalExam={remediationOriginalExam}
                  selectedOriginalTarget={selectedOriginalTarget}
                  remediationOriginalTargets={remediationOriginalTargets}
                  selectedTargetId={selectedTargetId}
                  onSelectTargetId={(nextId) => {
                    setSelectedTargetId(nextId);
                    const target = remediationOriginalTargets.find(
                      (t) => t.assignment_id === nextId,
                    );
                    if (target) {
                      if (target.rubric_levels?.length) {
                        const cloned = target.rubric_levels.map(
                          (level, index) => ({
                            level_name: level.level_name,
                            description: level.description,
                            points: level.points,
                            display_order: level.display_order ?? index,
                          }),
                        );
                        setRubricLevels(cloned);
                        setDraft((cur) => ({
                          ...cur,
                          total_points: String(activityRubricMaximum(cloned)),
                        }));
                      } else {
                        setDraft((cur) => ({
                          ...cur,
                          total_points: String(target.max_points),
                        }));
                        if (
                          selectedType === "ACTIVITY" ||
                          selectedType === "ASSIGNMENT"
                        ) {
                          const freshDefaults = defaultActivityRubric.map(
                            (level) => ({ ...level }),
                          );
                          setRubricLevels(
                            scaleRubricLevels(freshDefaults, target.max_points),
                          );
                        }
                      }
                    }
                    setValidationError("");
                  }}
                  disabled={isCreating}
                  remediationReferences={remediationReferences}
                  className="mb-1"
                />
              )}

              <Field label="Subject">
                <Select
                  value={draft.subject_id}
                  onValueChange={(val) => {
                    if (isSubjectLocked) return;
                    setDraft((current) => ({
                      ...current,
                      subject_id: val,
                    }));
                    setSelectedClassIds([]);
                    setSelectedLessonIds([]);
                    setValidationError("");
                  }}
                  disabled={isCreating || isSubjectLocked}
                >
                  <Select.Trigger className="w-full bg-white border-2 border-black rounded shadow-md">
                    <Select.Value placeholder="Choose subject" />
                  </Select.Trigger>
                  <Select.Content className="border-2 border-black rounded bg-white">
                    <Select.Group>
                      {subjects.map((subject) => (
                        <Select.Item
                          key={subject.id}
                          value={String(subject.id)}
                        >
                          {subject.name}
                        </Select.Item>
                      ))}
                    </Select.Group>
                  </Select.Content>
                </Select>
              </Field>

              <Field label="Lesson" isRequired={isInterventionResourceMode}>
                <Select
                  value={
                    selectedLessonIds[0] ? String(selectedLessonIds[0]) : ""
                  }
                  onValueChange={(val) => {
                    if (isLessonLocked) return;
                    setSelectedLessonIds(val ? [Number(val)] : []);
                    setValidationError("");
                  }}
                  disabled={
                    isCreating ||
                    !draft.subject_id ||
                    isLessonLoading ||
                    availableLessons.length === 0 ||
                    isLessonLocked
                  }
                >
                  <Select.Trigger className="w-full bg-white border-2 border-black rounded shadow-md">
                    <Select.Value
                      className="text-muted-foreground"
                      placeholder={
                        !draft.subject_id
                          ? "Select a subject first"
                          : isLessonLoading
                            ? "Loading lessons..."
                            : availableLessons.length === 0
                              ? "No lessons found for this subject"
                              : "Choose lesson"
                      }
                    />
                  </Select.Trigger>
                  <Select.Content className="border-2 border-black rounded bg-white">
                    <Select.Group>
                      {availableLessons.map((lesson) => (
                        <Select.Item
                          key={lesson.lesson_id}
                          value={String(lesson.lesson_id)}
                        >
                          {lesson.title}
                          {!lesson.is_published ? " (Draft)" : ""}
                        </Select.Item>
                      ))}
                    </Select.Group>
                  </Select.Content>
                </Select>
              </Field>

              {(() => {
                const selectedLesson = availableLessons.find(
                  (l) => l.lesson_id === selectedLessonIds[0],
                );
                if (selectedLesson) {
                  return (
                    <Field label="Learning Competency">
                      <div className="w-full rounded border-2 border-black bg-muted/40 px-3 py-2 text-sm text-foreground">
                        {selectedLesson.competency_statement ||
                        selectedLesson.competency_code ? (
                          <>
                            {selectedLesson.competency_code
                              ? `[${selectedLesson.competency_code}] `
                              : ""}
                            {selectedLesson.competency_statement}
                          </>
                        ) : (
                          <span className="text-muted-foreground">
                            No learning competency is linked to this lesson.
                          </span>
                        )}
                      </div>
                    </Field>
                  );
                }
                return null;
              })()}

              <Field label="Topic Title" isRequired={true}>
                <Input
                  value={draft.title}
                  onChange={(event) => {
                    setDraft((current) => ({
                      ...current,
                      title: event.target.value,
                    }));
                    if (event.target.value.trim()) setValidationError("");
                  }}
                  aria-invalid={validationError === "Topic title is required."}
                  aria-describedby={
                    validationError === "Topic title is required."
                      ? "classwork-topic-title-error"
                      : undefined
                  }
                  disabled={isCreating}
                  placeholder="Introduction to Programming Reading Materials"
                  className={`w-full bg-white border-2 rounded shadow-md ${validationError === "Topic title is required." ? "border-destructive focus:border-destructive" : "border-black"}`}
                />
                {validationError === "Topic title is required." && (
                  <FormMessage id="classwork-topic-title-error">
                    {validationError}
                  </FormMessage>
                )}
              </Field>

              <Field label="Instructions">
                {remediationDraft && (
                  <p className="text-xs text-muted-foreground -mt-1 mb-1">
                    Student Instructions (Visible to student): Specify what the
                    student needs to read, answer, or submit for this remedial
                    task.
                  </p>
                )}
                <textarea
                  value={draft.instructions}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      instructions: event.target.value,
                    }))
                  }
                  disabled={isCreating}
                  placeholder="What students need to read, answer, or submit"
                  className="px-4 py-2 w-full rounded! border-2 border-black bg-white font-sans text-base font-normal shadow-md transition focus:outline-hidden focus:shadow-xs min-h-20"
                />
              </Field>

              {!isReadingType(selectedType) && (
                <div
                  className={`grid gap-4 ${draft.classwork_category === "QUARTERLY_ASSESSMENT" || draft.classwork_category === "EXAMS" || (selectedType !== "ACTIVITY" && selectedType !== "ASSIGNMENT") ? "sm:grid-cols-2" : ""}`}
                >
                  {remediationDraft &&
                  remediationGradeTreatment === "PRACTICE_ONLY" ? (
                    <p className="rounded border border-green-700 bg-green-50 p-3 text-sm font-semibold">
                      Practice only · No official grading component. Score and
                      completion remain visible in Intervention progress.
                    </p>
                  ) : (
                    <Field label="Grading Component">
                      <Select
                        value={draft.classwork_category}
                        onValueChange={(val) => {
                          if (remediationDraft) return;
                          setDraft((current) => ({
                            ...current,
                            classwork_category: val,
                          }));
                        }}
                        disabled={isCreating || remediationDraft}
                      >
                        <Select.Trigger className="w-full bg-white border-2 border-black rounded shadow-md">
                          <Select.Value placeholder="Select Category" />
                        </Select.Trigger>
                        <Select.Content className="border-2 border-black rounded bg-white">
                          <Select.Group>
                            <Select.Item value="WRITTEN_WORK">
                              Written Works
                            </Select.Item>
                            <Select.Item value="PERFORMANCE_TASK">
                              Performance Task
                            </Select.Item>
                            {(!remediationDraft ||
                              remediationGradeTreatment === "EXAMINATION") && (
                              <Select.Item value="QUARTERLY_ASSESSMENT">
                                Exams
                              </Select.Item>
                            )}
                          </Select.Group>
                        </Select.Content>
                      </Select>
                      {remediationDraft && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {remediationGradeTreatment === "EXAMINATION"
                            ? "Read-only: locked to match the targeted original examination."
                            : "Read-only: locked to match the targeted original classwork's grading component."}
                        </p>
                      )}
                    </Field>
                  )}

                  {(draft.classwork_category === "QUARTERLY_ASSESSMENT" ||
                    draft.classwork_category === "EXAMS") && (
                    <Field label="Exam Sub-type">
                      <Select
                        value={
                          remediationDraft
                            ? draft.exam_subtype
                            : draft.exam_subtype || "SUMMATIVE_1"
                        }
                        onValueChange={(val) =>
                          setDraft((current) => ({
                            ...current,
                            exam_subtype: val,
                          }))
                        }
                        disabled={
                          isCreating ||
                          remediationGradeTreatment === "EXAMINATION"
                        }
                      >
                        <Select.Trigger className="w-full bg-white border-2 border-black rounded shadow-md">
                          <Select.Value placeholder="Select Sub-type" />
                        </Select.Trigger>
                        <Select.Content className="border-2 border-black rounded bg-white">
                          <Select.Group>
                            <Select.Item value="SUMMATIVE_1">
                              Summative 1 (30%)
                            </Select.Item>
                            <Select.Item value="SUMMATIVE_2">
                              Summative 2 (30%)
                            </Select.Item>
                            <Select.Item value="TERM_EXAM">
                              Term Exam (40%)
                            </Select.Item>
                          </Select.Group>
                        </Select.Content>
                      </Select>
                    </Field>
                  )}

                  {selectedType !== "ACTIVITY" &&
                    selectedType !== "ASSIGNMENT" && (
                      <Field label="Total points">
                        <Input
                          type="number"
                          min="1"
                          step="1"
                          inputMode="decimal"
                          value={draft.total_points}
                          onChange={(event) =>
                            setDraft((current) => ({
                              ...current,
                              total_points: event.target.value,
                            }))
                          }
                          disabled={
                            isCreating ||
                            remediationGradeTreatment === "EXAMINATION" ||
                            remediationGradeTreatment === "WRITTEN_WORK" ||
                            remediationGradeTreatment === "PERFORMANCE_TASK"
                          }
                          className="w-full bg-white border-2 border-black rounded shadow-md"
                        />
                      </Field>
                    )}
                </div>
              )}

              {!isRemediationActivityCreation && (
                <>
                  <ReferenceLinkEditor
                    links={referenceLinks}
                    onChange={setReferenceLinks}
                    disabled={isCreating}
                  />

                  <Field as="div" label="Upload Material">
                    {materials.length === 0 ? (
                      <Empty className="shadow-md rounded! hover:shadow-none transition-shadow">
                        <EmptyHeader>
                          <EmptyTitle>No Materials Added</EmptyTitle>
                          <EmptyDescription className="flex flex-col -gap-3 text-center whitespace-nowrap">
                            <span className="font-semibold">Up to 10 files · 200 MB combined</span>
                            <span>Documents: 10 MB · videos: 100 MB</span>
                            <span>(pdf, docx, pptx, jpg, png, mp4, webm & mov)</span>
                          </EmptyDescription>
                        </EmptyHeader>
                        <EmptyContent>
                          <Button
                            asChild
                            size="sm"
                            variant="default"
                            className="cursor-pointer rounded!"
                            disabled={isCreating}
                          >
                            <label>
                              <Plus size={14} className="mr-1" />
                              Add Materials
                              <input
                                type="file"
                                multiple
                                accept=".pdf,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
                                onChange={(event) => {
                                  addMaterials(event.target.files);
                                  event.target.value = "";
                                }}
                                disabled={isCreating}
                                className="hidden"
                              />
                            </label>
                          </Button>
                        </EmptyContent>
                      </Empty>
                    ) : (
                      <div className="w-full flex flex-wrap gap-3">
                        {materials.map((material, index) => {
                          const video = isVideoFile(material);
                          return (
                            <div
                              key={`${material.name}-${material.size}`}
                              className="flex w-full flex-col justify-between gap-2 rounded border-2 border-border bg-card p-2.5 shadow-none sm:w-44"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <Badge variant="outline" size="sm" className="gap-1 px-1.5 py-0 text-[10px] uppercase tracking-wide">
                                  {video ? <Video size={11} aria-hidden="true" /> : <FileText size={11} aria-hidden="true" />}
                                  {video ? "Video" : "File"}
                                </Badge>
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <button
                                        type="button"
                                        onClick={() => removeMaterial(index)}
                                        disabled={isCreating}
                                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-black bg-white text-black hover:bg-destructive hover:text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
                                        aria-label={`Remove ${material.name}`}
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    }
                                  />
                                  <TooltipContent>Remove file</TooltipContent>
                                </Tooltip>
                              </div>
                              <div className="min-w-0 text-left">
                                <p className="truncate text-xs font-semibold" title={material.name}>
                                  {material.name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {formatFileSize(material.size)}
                                </p>
                              </div>
                              {video && (
                                <VideoFilePreview file={material} disabled={isCreating} />
                              )}
                            </div>
                          );
                        })}
                        <label className="flex min-h-[7rem] w-full cursor-pointer items-center justify-center gap-1.5 border-2 border-dashed border-black bg-[#F6E9B2] text-sm font-bold shadow-md hover:bg-[#7ABA78] hover:shadow-none transition-all sm:w-44">
                          <Plus size={18} />
                          <span>Add file</span>
                          <input
                            type="file"
                            multiple
                            accept=".pdf,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
                            onChange={(event) => {
                              addMaterials(event.target.files);
                              event.target.value = "";
                            }}
                            disabled={isCreating}
                            className="hidden"
                          />
                        </label>
                      </div>
                    )}
                  </Field>
                </>
              )}

              {(selectedType === "ACTIVITY" ||
                selectedType === "ASSIGNMENT") && (
                <ActivityRubricEditor
                  levels={rubricLevels}
                  onChange={setRubricLevels}
                  disabled={isCreating}
                  readOnly={Boolean(inheritedOriginalRubric)}
                  readOnlyMessage={
                    selectedOriginalTarget
                      ? `Inherited from "${selectedOriginalTarget.title}". Criteria, performance levels, score ranges, and maximum points stay aligned with the original classwork; the remediation score cap applies separately to the effective adjusted score.`
                      : undefined
                  }
                />
              )}
            </div>
          )}

          {createStep === "assign" && (
            <div className="space-y-4">
              <div
                className={`grid gap-4 ${isReadingType(selectedType) ? "" : "sm:grid-cols-2"}`}
              >
                {!isReadingType(selectedType) && (
                  <Field label="Due Date">
                    <DatePicker
                      includeTime
                      min={getMinFutureDeadlineInput()}
                      value={draft.due_date}
                      onValueChange={(value) => {
                        const nextDeadlineError = validateFutureDeadline(value);
                        if (nextDeadlineError) {
                          setValidationError(nextDeadlineError);
                        } else if (validationError === DEADLINE_FUTURE_ERROR) {
                          setValidationError("");
                        }
                        setDraft((current) => ({
                          ...current,
                          due_date: value,
                        }));
                      }}
                      disabled={isCreating}
                      aria-invalid={validationError === DEADLINE_FUTURE_ERROR}
                      aria-describedby={
                        validationError === DEADLINE_FUTURE_ERROR
                          ? "classwork-due-date-error"
                          : undefined
                      }
                      className="w-full bg-white border-2 border-black rounded shadow-none"
                    />
                    {validationError === DEADLINE_FUTURE_ERROR && (
                      <FormMessage id="classwork-due-date-error">
                        {validationError}
                      </FormMessage>
                    )}
                  </Field>
                )}

                <Field label="Locked Until">
                  <DatePicker
                    includeTime
                    value={draft.lock_date}
                    onValueChange={(value) =>
                      setDraft((current) => ({
                        ...current,
                        lock_date: value,
                      }))
                    }
                    disabled={isCreating || !draft.is_published}
                    className="w-full bg-white border-2 border-black rounded shadow-none disabled:bg-gray-100 disabled:opacity-55"
                  />
                </Field>
              </div>

              <Field label="Publish Status">
                <Select
                  value={draft.is_published ? "published" : "draft"}
                  onValueChange={(val) =>
                    setDraft((current) => ({
                      ...current,
                      is_published: val === "published",
                    }))
                  }
                  disabled={isCreating || draftOnly}
                >
                  <Select.Trigger className="w-full bg-white border-2 border-black rounded shadow-md">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content className="border-2 border-black rounded bg-white">
                    <Select.Group>
                      <Select.Item value="published">Publish now</Select.Item>
                      <Select.Item value="draft">
                        Keep hidden from students
                      </Select.Item>
                    </Select.Group>
                  </Select.Content>
                </Select>
                {draftOnly && (
                  <p className="mt-2 text-xs font-semibold text-muted-foreground">
                    Future-term planning is saved as an unpublished draft.
                  </p>
                )}
              </Field>

              <div className="flex flex-col gap-3">
                {!isReadingType(selectedType) && (
                  <ClassworkSettingRow
                    label="Show scores to students"
                    tooltip="When enabled, students can view their score and teacher-published feedback on their submission view once graded. When disabled, approved feedback and scores remain hidden from students."
                    checked={draft.show_scores}
                    onCheckedChange={(checked) =>
                      setDraft((current) => ({
                        ...current,
                        show_scores: checked,
                      }))
                    }
                    disabled={isCreating}
                  />
                )}

                {!remediationDraft &&
                  !remediationTarget &&
                  (selectedType === "ASSIGNMENT" ||
                    selectedType === "ACTIVITY") && (
                    <ClassworkSettingRow
                      label="Automatic AI Feedback"
                      tooltip="Automatically prepares a feedback draft after grading. When contextual AI is authorized and feedback focus points are selected, AI can use those evaluation points. Otherwise, a score-based template is prepared. Submitted files and links are not read by AI. Teachers must review and approve feedback before students can see it."
                      checked={draft.auto_ai_feedback_enabled}
                      onCheckedChange={(checked) =>
                        setDraft((current) => ({
                          ...current,
                          auto_ai_feedback_enabled: checked,
                        }))
                      }
                      disabled={isCreating}
                    />
                  )}

                {draft.due_date && !isReadingType(selectedType) && (
                  <ClassworkSettingRow
                    label="Allow late submissions"
                    checked={draft.allow_late_submissions}
                    onCheckedChange={(checked) =>
                      setDraft((current) => ({
                        ...current,
                        allow_late_submissions: checked,
                      }))
                    }
                    disabled={isCreating}
                  />
                )}
              </div>

              <div className="mt-4">
                {isInterventionResourceMode && interventionResourceContext ? (
                  <InterventionResourceRecipientSelector
                    value={recipientScope}
                    onChange={setRecipientScope}
                    scopes={interventionResourceContext.recipientScopes}
                    fallbackStudentName={interventionResourceContext.studentName}
                    fallbackClassName={interventionResourceContext.className}
                    fallbackSubjectName={interventionResourceContext.subjectName}
                    disabled={isCreating}
                  />
                ) : (
                  <Field label="Assign to Sections" isRequired>
                  {remediationTarget ? (
                    <Card className="mb-3 rounded border-2 border-black bg-primary p-3 space-y-1">
                      <div className="flex items-start justify-between">
                        <span className="text-base font-bold">
                          Single-Student Remedial Assignment
                        </span>
                        <Badge variant="solid" size="sm">
                          Individual Recipient
                        </Badge>
                      </div>
                      <p className="text-sm text-foreground font-normal mt-2">
                        This activity is exclusively assigned to{" "}
                        <strong>{remediationTarget.student_name}</strong> in
                        section <strong>{remediationTarget.class_name}</strong>.
                        Other students will not receive or see this assignment.
                      </p>
                    </Card>
                  ) : (
                    <div className="mb-2 flex items-center justify-end">
                      {selectedSubjectLoads.length > 0 && (
                        <div className="flex items-center justify-end -mt-8 mb-2">
                          <Button
                            type="button"
                            size="sm"
                            className="shadow-none -mt-1"
                            autoIcon={false}
                            onClick={() => {
                              if (
                                validationError ===
                                "Select at least one section to assign this classwork."
                              ) {
                                setValidationError("");
                              }
                              setSelectedClassIds(
                                selectedSubjectLoads.map(
                                  (load) => load.class_id,
                                ),
                              );
                            }}
                            disabled={isCreating || Boolean(remediationTarget)}
                          >
                            <CheckCheck className="size-4 mr-2" />
                            Select All
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedSubjectLoads.length > 0 ? (
                    <Card className="-mt-1 grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                      {selectedSubjectLoads.map((load) => {
                        const isSelected = selectedClassIds.includes(
                          load.class_id,
                        );
                        return (
                          <button
                            key={load.subject_load_id}
                            type="button"
                            onClick={() => toggleClass(load.class_id)}
                            disabled={isCreating || Boolean(remediationTarget)}
                            className={`group relative flex items-center justify-between gap-3 rounded! border-2 border-black p-3 text-left transition-all shadow-none hover:translate-y-0.5 active:translate-y-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                              isSelected
                                ? "bg-primary text-black"
                                : "bg-white text-black hover:bg-accent"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between">
                                <p className="font-bold text-base truncate">
                                  {load.section_name}
                                </p>
                                <div
                                  className={`flex size-5 shrink-0 items-center justify-center rounded border-2 border-black transition-colors ${
                                    isSelected
                                      ? "bg-black text-white"
                                      : "bg-white text-transparent"
                                  }`}
                                >
                                  <Check className="size-3.5 stroke-[3]" />
                                </div>
                              </div>

                              <div className="mt-1 flex items-center justify-between w-full">
                                <p
                                  className={`text-xs font-medium ${
                                    isSelected
                                      ? "text-foreground"
                                      : "text-muted-foreground"
                                  }`}
                                >
                                  {load.grade_level || "Active Section"}
                                </p>
                                {typeof load.student_count === "number" && (
                                  <p
                                    className={`text-xs font-medium ${
                                      isSelected
                                        ? "text-foreground"
                                        : "text-muted-foreground"
                                    }`}
                                  >
                                    {load.student_count}{" "}
                                    {load.student_count === 1
                                      ? "student"
                                      : "students"}
                                  </p>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </Card>
                  ) : (
                    <Empty className="shadow-md hover:shadow-none transition-shadow">
                      <EmptyHeader>
                        <EmptyTitle>No Sections Found</EmptyTitle>
                        <EmptyDescription className="text-center">
                          No active sections are assigned to this subject.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )}

                  {validationError ===
                    "Select at least one section to assign this classwork." && (
                    <FormMessage>{validationError}</FormMessage>
                  )}
                </Field>
                )}
              </div>
              {uploadNotice && (
                <Alert status="warning">
                  <Alert.Description>{uploadNotice}</Alert.Description>
                </Alert>
              )}
              {uploadProgress !== null && (
                <div className="space-y-2 rounded border-2 border-border bg-card p-3" role="status" aria-live="polite">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                    <span>
                      {uploadProgress >= 100
                        ? "Processing upload on server..."
                        : `Uploading materials... ${uploadProgress}%`}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => uploadAbortRef.current?.abort()}
                    >
                      Cancel upload
                    </Button>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full border border-black bg-white">
                    <div
                      className={`h-full transition-[width] ${uploadProgress >= 100 ? "animate-pulse bg-[#7ABA78]" : "bg-[#7ABA78]"}`}
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <Dialog.Footer position="fixed" variant="default">
          <div className="flex flex-row w-full justify-between">
            <Button type="button" variant="outline" onClick={onClose} className="gap-2">
              <X className="size-4" />
              Close
            </Button>
            <div className="flex flex-row gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (createStep === "details") {
                    onBack();
                  } else {
                    setCreateStep("details");
                  }
                }}
                disabled={isCreating}
                className="gap-2"
              >
                <ArrowLeft className="size-4" />
                {createStep === "details" ? "Back" : "Previous"}
              </Button>

              {createStep === "details" ? (
                <Button
                  type="button"
                  onClick={goToAssignStep}
                  disabled={isCreating}
                  className="gap-2"
                >
                  Next
                  <ArrowRight className="size-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  autoIcon={false}
                  onClick={handleCreateClasswork}
                  disabled={isCreating}
                  className="gap-2"
                >
                  <Plus className="size-4" />
                  {isCreating
                    ? uploadProgress !== null && uploadProgress >= 100
                      ? "Processing..."
                      : "Assigning..."
                    : "Assign"}
                </Button>
              )}
            </div>
          </div>
        </Dialog.Footer>
      </Dialog.Content>
    </>
  );
}
