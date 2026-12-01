import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/errorHandler.js";
import * as adminQuizService from "../services/adminQuiz.service.js";
import { sendSuccess } from "../utils/response.js";
import type {
  CreateQuestionInput,
  CreateQuizInput,
  UpdateQuestionInput,
  UpdateQuizInput,
} from "../validators/assessment.validator.js";

export const listQuizzes = asyncHandler(async (req: Request, res: Response) => {
  const result = await adminQuizService.listQuizzes(
    req.validatedQuery as adminQuizService.QuizListQuery,
  );
  sendSuccess(res, result);
});

export const createQuiz = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const quiz = await adminQuizService.createQuiz(
    adminUserId,
    req.validatedBody as CreateQuizInput,
  );
  sendSuccess(res, { quiz }, 201);
});

export const getQuiz = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  const quiz = await adminQuizService.getQuizDetails(id);
  sendSuccess(res, { quiz });
});

export const updateQuiz = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const { id } = req.validatedParams as { id: string };
  const quiz = await adminQuizService.updateQuiz(
    adminUserId,
    id,
    req.validatedBody as UpdateQuizInput,
  );
  sendSuccess(res, { quiz });
});

export const publishQuiz = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const { id } = req.validatedParams as { id: string };
  const quiz = await adminQuizService.publishQuiz(adminUserId, id);
  sendSuccess(res, { quiz });
});

export const replaceQuiz = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const { id } = req.validatedParams as { id: string };
  const quiz = await adminQuizService.replaceQuiz(adminUserId, id);
  sendSuccess(res, { quiz }, 201);
});

export const archiveQuiz = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const { id } = req.validatedParams as { id: string };
  const quiz = await adminQuizService.archiveQuiz(adminUserId, id);
  sendSuccess(res, { quiz });
});

export const deleteQuiz = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  await adminQuizService.deleteQuiz(id);
  res.status(204).send();
});

export const previewQuiz = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  const quiz = await adminQuizService.previewQuizAsLearner(id);
  sendSuccess(res, { quiz });
});

export const addQuestion = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const { quizId } = req.validatedParams as { quizId: string };
  const question = await adminQuizService.addQuestion(
    adminUserId,
    quizId,
    req.validatedBody as CreateQuestionInput,
  );
  sendSuccess(res, { question }, 201);
});

export const updateQuestion = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const { quizId, questionId } = req.validatedParams as {
    quizId: string;
    questionId: string;
  };
  const question = await adminQuizService.updateQuestion(
    adminUserId,
    quizId,
    questionId,
    req.validatedBody as UpdateQuestionInput,
  );
  sendSuccess(res, { question });
});

export const reorderQuestions = asyncHandler(
  async (req: Request, res: Response) => {
    const adminUserId = req.auth!.user.id;
    const { quizId } = req.validatedParams as { quizId: string };
    const { questionIds } = req.validatedBody as { questionIds: string[] };
    const quiz = await adminQuizService.reorderQuestions(
      adminUserId,
      quizId,
      questionIds,
    );
    sendSuccess(res, { quiz });
  },
);

export const deleteQuestion = asyncHandler(async (req: Request, res: Response) => {
  const adminUserId = req.auth!.user.id;
  const { quizId, questionId } = req.validatedParams as {
    quizId: string;
    questionId: string;
  };
  await adminQuizService.deleteQuestion(adminUserId, quizId, questionId);
  res.status(204).send();
});
