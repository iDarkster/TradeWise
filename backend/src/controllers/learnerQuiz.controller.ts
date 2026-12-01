import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/errorHandler.js";
import * as learnerQuizService from "../services/learnerQuiz.service.js";
import { sendSuccess } from "../utils/response.js";
import type { AnswerSubmissionItem } from "../validators/assessment.validator.js";

export const getLessonQuiz = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.user.id;
  const { lessonId } = req.validatedParams as { lessonId: string };
  const result = await learnerQuizService.getLessonQuizSummary(lessonId, userId);
  sendSuccess(res, result);
});

export const startOrResumeAttempt = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.auth!.user.id;
    const { quizId } = req.validatedParams as { quizId: string };
    const attempt = await learnerQuizService.startOrResumeAttempt(userId, quizId);
    sendSuccess(res, { attempt });
  },
);

export const getAttempt = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.user.id;
  const { attemptId } = req.validatedParams as { attemptId: string };
  const attempt = await learnerQuizService.getAttemptState(userId, attemptId);
  sendSuccess(res, { attempt });
});

export const saveAnswers = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.user.id;
  const { attemptId } = req.validatedParams as { attemptId: string };
  const { answers } = req.validatedBody as { answers: AnswerSubmissionItem[] };
  const attempt = await learnerQuizService.saveAttemptAnswers(
    userId,
    attemptId,
    answers,
  );
  sendSuccess(res, { attempt });
});

export const submitAttempt = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.user.id;
  const { attemptId } = req.validatedParams as { attemptId: string };
  const result = await learnerQuizService.submitAttempt(userId, attemptId);
  sendSuccess(res, { result });
});

export const abandonAttempt = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.user.id;
  const { attemptId } = req.validatedParams as { attemptId: string };
  const attempt = await learnerQuizService.abandonAttempt(userId, attemptId);
  sendSuccess(res, { attempt });
});

export const getAttemptResults = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.auth!.user.id;
    const { attemptId } = req.validatedParams as { attemptId: string };
    const result = await learnerQuizService.getAttemptResults(userId, attemptId);
    sendSuccess(res, { result });
  },
);

export const getQuizHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.user.id;
  const { quizId } = req.validatedParams as { quizId: string };
  const history = await learnerQuizService.getQuizAttemptHistory(userId, quizId);
  sendSuccess(res, history);
});

export const getXpSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.user.id;
  const summary = await learnerQuizService.getLearnerXpSummary(userId);
  sendSuccess(res, summary);
});

export const getAttemptQuestionScenario = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.auth!.user.id;
    const { attemptId, questionId } = req.validatedParams as {
      attemptId: string;
      questionId: string;
    };
    const scenario = await learnerQuizService.getAttemptQuestionScenarioData(
      userId,
      attemptId,
      questionId,
    );
    sendSuccess(res, { scenario });
  },
);
