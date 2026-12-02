/* -------------------------------------------------------------------------- */
/* Learning Management Core Domain Types (M2)                                  */
/* -------------------------------------------------------------------------- */

export type ContentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type ContentBlockType =
  | "MARKDOWN"
  | "IMAGE"
  | "VIDEO"
  | "CALLOUT"
  | "CODE"
  | "SCENARIO";

export type VideoProvider = "YOUTUBE" | "VIMEO" | "EXTERNAL";

export type CalloutVariant = "INFO" | "WARNING" | "TIP" | "NOTE";

export type ImageAspectRatio = "16:9" | "4:3" | "1:1" | "auto";

export type AnnotationType =
  | "BUY_SIGNAL"
  | "SELL_SIGNAL"
  | "SUPPORT"
  | "RESISTANCE"
  | "NOTE";

/* -------------------------------------------------------------------------- */
/* Block Configurations                                                       */
/* -------------------------------------------------------------------------- */

export interface MarkdownBlockConfig {
  leadParagraph?: boolean;
}

export interface ImageBlockConfig {
  url: string;
  altText: string;
  caption?: string;
  aspectRatio?: ImageAspectRatio;
}

export interface VideoBlockConfig {
  provider: VideoProvider;
  embedUrl: string;
  title?: string;
  durationSeconds?: number;
}

export interface CalloutBlockConfig {
  variant: CalloutVariant;
  title?: string;
}

export interface CodeBlockConfig {
  language: string;
  showLineNumbers?: boolean;
  highlightLines?: number[];
}

export interface ScenarioAnnotation {
  candleIndex: number;
  text: string;
  type?: AnnotationType;
}

export interface ScenarioBlockConfig {
  interactive: boolean;
  initialCandlesVisible: number;
  showVolume?: boolean;
  annotations?: ScenarioAnnotation[];
}

export type ContentBlockConfig =
  | MarkdownBlockConfig
  | ImageBlockConfig
  | VideoBlockConfig
  | CalloutBlockConfig
  | CodeBlockConfig
  | ScenarioBlockConfig;

export interface ContentBlockInput {
  id?: string;
  type: ContentBlockType;
  orderIndex: number;
  markdownContent?: string | null;
  config?: ContentBlockConfig | null;
  scenarioId?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Learner Types                                                              */
/* -------------------------------------------------------------------------- */

export interface LearnerCatalogueQuery {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: "orderIndex" | "title" | "createdAt" | "publishedAt";
  order?: "asc" | "desc";
}

export interface LearnerModuleSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  orderIndex: number;
  publishedAt: string | Date;
  lessonCount: number;
  completedLessonCount?: number;
}

export interface LearnerCatalogueResult {
  modules: LearnerModuleSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface LearnerLessonSummary {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  durationMinutes: number | null;
  orderIndex: number;
  isCompleted?: boolean;
}

export interface LearnerModuleDetail {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  orderIndex: number;
  publishedAt: string | Date;
  lessons: LearnerLessonSummary[];
  totalLessons: number;
  completedLessons?: number;
}

export interface LearnerContentBlock {
  id: string;
  type: ContentBlockType;
  orderIndex: number;
  markdownContent: string | null;
  config: ContentBlockConfig | null;
  scenarioId: string | null;
}

export interface LearnerLessonDetail {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  durationMinutes: number | null;
  orderIndex: number;
  module: {
    id: string;
    slug: string;
    title: string;
  };
  contentBlocks: LearnerContentBlock[];
  isCompleted?: boolean;
}

export interface LessonProgressDto {
  lessonId: string;
  lessonTitle: string;
  lessonSlug: string;
  moduleId: string;
  moduleTitle: string;
  moduleSlug: string;
  status: "IN_PROGRESS" | "COMPLETED";
  completedAt: string | Date | null;
  updatedAt: string | Date;
}

export interface ModuleProgressSummary {
  moduleId: string;
  moduleTitle: string;
  moduleSlug: string;
  totalPublishedLessons: number;
  completedLessons: number;
  isCompleted: boolean;
}

export interface LearnerProgressOverview {
  modules: ModuleProgressSummary[];
  totalPublishedLessons: number;
  totalCompletedLessons: number;
  overallCompletionPercentage: number;
}

export interface ResumeLearningDto {
  lesson: {
    id: string;
    slug: string;
    title: string;
    orderIndex: number;
    durationMinutes: number | null;
  };
  module: {
    id: string;
    slug: string;
    title: string;
    orderIndex: number;
  };
  progressStatus: "IN_PROGRESS" | "COMPLETED";
}

export interface ScenarioCandleDto {
  sequenceIndex: number;
  timestamp: string | Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface ScenarioMetadataDto {
  id: string;
  name: string;
  description: string;
  scenarioType: string;
  difficulty: string;
  timeframe: string;
  totalCandles: number;
}

export interface ScenarioInteractionDto {
  interactive: boolean;
  initialCandlesVisible: number;
  showVolume: boolean;
}

export interface ScenarioAnnotationDto {
  candleIndex: number;
  text: string;
  type: AnnotationType;
}

export interface LearnerScenarioDeliveryDto {
  metadata: ScenarioMetadataDto;
  interaction: ScenarioInteractionDto;
  instructions?: string;
  annotations: ScenarioAnnotationDto[];
  candles: ScenarioCandleDto[];
}

/* -------------------------------------------------------------------------- */
/* Admin Types                                                                */
/* -------------------------------------------------------------------------- */

export interface CreateModuleInput {
  title: string;
  slug?: string;
  description?: string;
  orderIndex?: number;
}

export interface UpdateModuleInput {
  title?: string;
  slug?: string;
  description?: string | null;
  orderIndex?: number;
}

export interface PublishModuleInput {
  initialLessonIds?: string[];
}

export interface ModuleListQuery {
  page?: number;
  limit?: number;
  status?: ContentStatus;
  search?: string;
  sortBy?: "orderIndex" | "title" | "createdAt" | "publishedAt";
  order?: "asc" | "desc";
}

export interface AdminModuleListItem {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  status: ContentStatus;
  orderIndex: number;
  publishedAt: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  createdById: string;
  updatedById: string;
  lessonCount: number;
}

export interface AdminModuleListResult {
  modules: AdminModuleListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminModuleDetailLesson {
  id: string;
  title: string;
  slug: string;
  status: ContentStatus;
  orderIndex: number;
  durationMinutes: number | null;
  summary: string | null;
  publishedAt: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface AdminModuleDetail {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  status: ContentStatus;
  orderIndex: number;
  publishedAt: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  createdBy: {
    id: string;
    email: string;
    profile: { username: string; fullName: string | null } | null;
  };
  updatedBy: {
    id: string;
    email: string;
    profile: { username: string; fullName: string | null } | null;
  };
  lessons: AdminModuleDetailLesson[];
}

export interface CreateLessonInput {
  title: string;
  slug?: string;
  summary?: string;
  durationMinutes?: number;
  orderIndex?: number;
}

export interface UpdateLessonInput {
  title?: string;
  slug?: string;
  summary?: string | null;
  durationMinutes?: number | null;
  orderIndex?: number;
}

export interface LessonListQuery {
  page?: number;
  limit?: number;
  status?: ContentStatus;
  search?: string;
  sortBy?: "orderIndex" | "title" | "createdAt" | "publishedAt";
  order?: "asc" | "desc";
}

export interface AdminLessonListItem {
  id: string;
  moduleId: string;
  title: string;
  slug: string;
  summary: string | null;
  durationMinutes: number | null;
  status: ContentStatus;
  orderIndex: number;
  publishedAt: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  createdById: string;
  updatedById: string;
  contentBlockCount: number;
  scenarioCount: number;
}

export interface AdminLessonListResult {
  lessons: AdminLessonListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminContentBlock {
  id: string;
  lessonId: string;
  type: ContentBlockType;
  orderIndex: number;
  markdownContent: string | null;
  config: ContentBlockConfig | null;
  scenarioId: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  scenario?: {
    id: string;
    name: string;
    timeframe: string;
    difficulty: string;
    _count?: { candles: number };
  } | null;
}

export interface AdminLessonDetail {
  id: string;
  moduleId: string;
  title: string;
  slug: string;
  summary: string | null;
  durationMinutes: number | null;
  status: ContentStatus;
  orderIndex: number;
  publishedAt: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  module: {
    id: string;
    title: string;
    slug: string;
    status: ContentStatus;
  };
  createdBy: {
    id: string;
    email: string;
    profile: { username: string; fullName: string | null } | null;
  };
  updatedBy: {
    id: string;
    email: string;
    profile: { username: string; fullName: string | null } | null;
  };
  contentBlocks: AdminContentBlock[];
  scenarios: Array<{
    id: string;
    scenarioId: string;
    displayOrder: number;
    scenario: {
      id: string;
      name: string;
      timeframe: string;
      difficulty: string;
    };
  }>;
}

export interface BatchReplaceBlocksInput {
  blocks: ContentBlockInput[];
}

/* -------------------------------------------------------------------------- */
/* Admin Scenario Management Types (M2)                                       */
/* -------------------------------------------------------------------------- */

export type ScenarioDifficulty = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";

export interface AdminScenarioCandle {
  id: string;
  scenarioId: string;
  sequenceIndex: number;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface AdminScenarioSummary {
  id: string;
  name: string;
  description: string;
  scenarioType: string;
  difficulty: ScenarioDifficulty;
  generationType: "SYSTEM_GENERATED" | "ADMIN_CREATED";
  timeframe: string;
  createdAt: string;
  updatedAt: string;
  candleCount: number;
  referenceCount: number;
}

export interface AdminScenarioDetail extends Omit<AdminScenarioSummary, "candleCount"> {
  references: {
    contentBlocks: number;
    lessonLinks: number;
    questions: number;
  };
  candles: AdminScenarioCandle[];
}

export interface AdminScenarioListResponse {
  scenarios: AdminScenarioSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateScenarioInput {
  name: string;
  description: string;
  scenarioType: string;
  difficulty: ScenarioDifficulty;
  timeframe: string;
}

export type UpdateScenarioInput = Partial<CreateScenarioInput>;

export interface ScenarioCandleInput {
  sequenceIndex?: number;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
